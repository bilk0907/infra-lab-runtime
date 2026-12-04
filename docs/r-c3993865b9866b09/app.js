"use strict";

const model = FirewallLab;
const get = id => document.getElementById(id);
const diagram = get("diagram");
const themePreference = matchMedia("(prefers-color-scheme: dark)");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const entries = new Map();

let ruleList = model.rules();
let nextRuleId = 4;
let activeRun = null;
let event = null;
let checkedRules = new Map();
let stepNumber = 0;
let autoTimer = null;
let markerFrame = null;
let layout = null;
let logEntries = [];
let shownPacket = null;
let selectedTheme = false;

function text(id, value) {
  get(id).textContent = value;
}

function errorFor(group, error, focus = false) {
  const area = get(group + "-error");
  for (const input of get(group + "-form").querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
  area.hidden = !error;
  area.textContent = error?.message ?? "";
  if (error?.field) {
    const input = get(error.field);
    input.setAttribute("aria-invalid", "true");
    if (focus) input.focus();
  }
}

function makePacket() {
  return model.compilePacket({
    direction: get("direction").value, protocol: get("packet-protocol").value,
    source: get("packet-source").value, destination: get("packet-destination").value,
    sourcePort: get("packet-sport").value, destinationPort: get("packet-dport").value
  });
}

function setPacketPorts() {
  const noPorts = get("packet-protocol").value === "ICMP";
  for (const id of ["packet-sport", "packet-dport"]) get(id).disabled = noPorts;
}

function setRulePorts() {
  const hasPorts = ["TCP", "UDP"].includes(get("rule-protocol").value);
  for (const id of ["rule-sport", "rule-dport"]) get(id).disabled = !hasPorts;
}

function packetCard(id, packet) {
  text(id + "-direction", packet ? model.directionName(packet.direction) : "—");
  const protocol = packet?.echo ? "ICMP · Type " + packet.echo.type + " · ID " + packet.echo.id
    : packet?.protocol ?? "입력 확인";
  text(id + "-protocol", protocol);
  text(id + "-source", packet ? model.endpoint(packet.source, packet.sourcePort) : "—");
  text(id + "-dest", packet ? model.endpoint(packet.destination, packet.destinationPort) : "—");
}

function showPacket() {
  packetCard("request", shownPacket);
  packetCard("reply", shownPacket ? model.reverse(shownPacket) : null);
  get("request-card").dataset.active = event?.leg !== "reply";
  get("reply-card").dataset.active = event?.leg === "reply";
  let replyNote = "응답은 예상 값이며, 요청이 허용된 경우에만 생성됩니다.";
  if (event?.leg === "reply") replyNote = "현재 Firewall은 역방향 패킷을 처리하고 있습니다.";
  if (event?.done && event.leg === "reply") {
    replyNote = event.verdict === "ALLOW" ? "응답이 원래 요청자에게 도착했습니다." : "응답은 Firewall에서 차단됐습니다.";
  }
  if (event?.done && event.leg === "request") replyNote = "요청이 차단되어 응답 패킷은 생성되지 않았습니다.";
  text("reply-note", replyNote);
}

function makeElement(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function indexedButton(action, label, rule, value) {
  const button = makeElement("button", "", value);
  button.type = "button";
  button.dataset.action = action;
  button.dataset.rule = rule.id;
  button.setAttribute("aria-label", rule.name + " " + label);
  return button;
}

function showRules() {
  const rows = ruleList.map((rule, i) => {
    const row = makeElement("li", "rule");
    row.dataset.ruleId = rule.id;
    const evaluation = checkedRules.get(rule.id);
    if (evaluation) {
      row.dataset.status = evaluation.kind;
      row.dataset.state = evaluation.verdict?.toLowerCase() ?? "";
    }
    if (event?.ruleId === rule.id) row.setAttribute("aria-current", "step");
    const number = makeElement("span", "rule-num", i + 1);
    const info = makeElement("div", "rule-info");
    const label = makeElement("div", "rule-title");
    const action = makeElement("span", "action", rule.action);
    action.dataset.action = rule.action;
    label.append(action, makeElement("strong", "", rule.name));
    const protocol = rule.protocol === "any" ? "전체" : rule.protocol;
    const source = model.endpoint(rule.source.label, rule.sourcePort?.label ?? null);
    const destination = model.endpoint(rule.destination.label, rule.destinationPort?.label ?? null);
    const hint = model.directionName(rule.direction) + " · " + protocol + " · " + source + " → " + destination;
    info.append(label, makeElement("p", "rule-match", hint));
    if (evaluation) {
      const verdict = evaluation.kind === "match" ? "최초 일치" : evaluation.kind === "skip" ? "비활성" : "불일치";
      info.append(makeElement("p", "evaluation-label", verdict));
    }
    const tools = makeElement("div", "rule-buttons");
    const toggle = makeElement("input");
    toggle.type = "checkbox";
    toggle.checked = rule.enabled;
    toggle.dataset.rule = rule.id;
    toggle.setAttribute("aria-label", rule.name + " 활성");
    const enabled = makeElement("label");
    enabled.append(toggle, document.createTextNode("활성"));
    const up = indexedButton("up", "위로", rule, "↑");
    up.disabled = i === 0;
    const down = indexedButton("down", "아래로", rule, "↓");
    down.disabled = i === ruleList.length - 1;
    const remove = indexedButton("delete", "삭제", rule, "삭제");
    tools.append(enabled, up, down, remove);
    row.append(number, info, tools);
    return row;
  });
  get("rule-list").replaceChildren(...rows);
  if (!rows.length) get("rule-list").append(makeElement("li", "hint", "등록된 규칙이 없어 기본 정책을 적용합니다."));
  const usingDefault = event?.kind === "default";
  get("default-indicator").dataset.active = usingDefault;
  text("default-indicator", usingDefault ? "현재 패킷에 적용" : "일치 규칙이 없을 때 적용");
}

function showTracking() {
  const stateful = get("mode").value === "stateful";
  let note = !stateful ? "Stateless에서는 기존 기록을 조회하거나 새로 등록하지 않습니다."
    : entries.size ? "허용한 요청과 일치하는 역방향 응답을 조회합니다." : "허용된 요청이 없으면 추적 항목이 비어 있습니다.";
  if (activeRun) note += " 실습이 끝난 뒤 테이블을 비울 수 있습니다.";
  text("track-note", note);
  const traces = [...entries.values()].reverse().map(entry => {
    const { request, reply, seenReply } = entry;
    const item = makeElement("li", "", undefined);
    item.append(makeElement("b", "", request.protocol),
      document.createTextNode(model.endpoint(request.source, request.sourcePort) + " → " + model.endpoint(request.destination, request.destinationPort)),
      makeElement("br"),
      document.createTextNode(model.directionName(reply.direction) + " · " + (request.echo ? "Echo ID " + reply.echo.id + " · " : "")
        + (seenReply ? "응답 허용 확인" : "역방향 응답 대기")));
    return item;
  });
  if (!traces.length) traces.push(makeElement("li", "", "추적 항목 0개"));
  get("track-list").replaceChildren(...traces);
  const clear = get("track-clear");
  clear.disabled = activeRun !== null || entries.size === 0;
  clear.title = activeRun ? "실습이 끝난 뒤 연결 추적 기록을 비울 수 있습니다." : "";
}

function showLog() {
  const rows = [...logEntries].reverse().map(({ step, detail }) => {
    const li = makeElement("li");
    li.dataset.tone = detail.verdict?.toLowerCase() ?? "";
    const body = makeElement("div");
    body.append(makeElement("b", "", detail.title), makeElement("br"), makeElement("span", "", detail.message));
    li.append(makeElement("span", "", step + "단계 " + (detail.leg === "reply" ? "응답" : "요청")), body);
    return li;
  });
  get("log").replaceChildren(...rows);
  if (!rows.length) get("log").append(makeElement("li", "hint", "각 단계의 검사 결과가 여기에 표시됩니다."));
}

function drawDiagram() {
  const compact = diagram.parentElement.clientWidth < 500;
  if (layout?.compact === compact) return false;
  const width = compact ? 338 : 620;
  const y = compact ? 62 : 70;
  const left = compact ? 57 : 103;
  const right = width - left;
  const middle = width / 2;
  const half = compact ? 51 : 78;
  const wireY = y + 30;
  layout = { compact, wireY, left, middle, right };
  function device(id, x, name) {
    return `<g id="host-${id}" class="device" transform="translate(${x} ${y})"><rect x="${-half}" y="-24" width="${half * 2}" height="49" rx="7"/><text class="node-name" y="-4">${name}</text><text class="node-detail" y="13" id="map-${id}"></text></g>`;
  }
  const height = compact ? 114 : 130;
  diagram.setAttribute("viewBox", `0 0 ${width} ${height}`);
  diagram.dataset.layout = compact ? "compact" : "wide";
  diagram.innerHTML = `
    <defs><pattern id="map-grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle class="grid-dot" cx="1" cy="1" r="0.9"/></pattern></defs>
    <rect width="${width}" height="${height}" fill="url(#map-grid)"/>
    <text class="zone-label" x="${left}" y="21">외부</text><text class="zone-label" x="${right}" y="21">보호 구역</text>
    <line id="wire-left" class="wire" x1="${left}" y1="${wireY}" x2="${middle}" y2="${wireY}"/>
    <line id="wire-right" class="wire" x1="${middle}" y1="${wireY}" x2="${right}" y2="${wireY}"/>
    ${[left, middle, right].map(x => `<line class="wire" x1="${x}" y1="${y + 23}" x2="${x}" y2="${wireY}"/>`).join("")}
    ${device("client", left, "Client")}
    ${device("firewall", middle, "Firewall")}
    ${device("server", right, "Server")}
    <g id="marker" visibility="hidden" aria-hidden="true"><circle r="6.6"/><path d="M -2.5 -2.5 L 2.5 2.5 M -2.5 2.5 L 2.5 -2.5"/></g>`;
  return true;
}

function stopMotion() {
  if (markerFrame !== null) cancelAnimationFrame(markerFrame);
  markerFrame = null;
}

function placeMarker(animate = false) {
  stopMotion();
  const marker = get("marker");
  marker.setAttribute("visibility", event ? "visible" : "hidden");
  if (!event || !shownPacket) return;
  const direction = event.leg === "request" ? shownPacket.direction : model.reverse(shownPacket).direction;
  const from = direction === "in" ? layout.left : layout.right;
  const to = direction === "in" ? layout.right : layout.left;
  const start = event.kind === "arrive" ? from : layout.middle;
  const end = event.kind === "delivered" ? to : layout.middle;
  const y = layout.wireY;
  marker.dataset.leg = event.verdict === "DROP" ? "blocked" : event.leg;
  const move = x => marker.setAttribute("transform", `translate(${x} ${y})`);
  if (!animate || motionPreference.matches || start === end) {
    move(end);
    return;
  }
  const started = performance.now();
  move(start);
  function frame(now) {
    const ratio = Math.min(1, (now - started) / 490);
    move(start + (end - start) * ratio);
    markerFrame = ratio < 1 ? requestAnimationFrame(frame) : null;
  }
  markerFrame = requestAnimationFrame(frame);
}

function showPath(animate = false) {
  if (shownPacket) {
    const inbound = shownPacket.direction === "in";
    text("map-client", inbound ? shownPacket.source : shownPacket.destination);
    text("map-server", inbound ? shownPacket.destination : shownPacket.source);
    text("route-caption", "요청 " + model.directionName(shownPacket.direction) + " · 응답 " + model.directionName(model.reverse(shownPacket).direction));
  } else {
    text("map-client", "—");
    text("map-server", "—");
    text("route-caption", "IPv4 주소와 포트를 확인하세요.");
  }
  let firewall = "idle";
  if (event) firewall = event.verdict === "DROP" ? "blocked" : event.verdict === "ALLOW" ? "allowed" : "inspect";
  get("host-firewall").dataset.state = firewall;
  text("map-firewall", { idle: "검사 대기", blocked: "DROP", allowed: "ALLOW", inspect: "검사 중" }[firewall]);
  let direction = shownPacket?.direction;
  if (event?.leg === "reply" && shownPacket) direction = model.reverse(shownPacket).direction;
  const inboundWire = direction === "in" ? "left" : "right";
  for (const side of ["left", "right"]) {
    let tone = "idle";
    if (event) {
      if (event.verdict === "DROP") tone = side === inboundWire ? "blocked" : "unreached";
      else if (side === inboundWire || event.kind === "delivered") tone = event.leg;
    }
    get("wire-" + side).dataset.state = tone;
  }
  for (const side of ["client", "server"]) {
    const target = direction === "in" ? "server" : "client";
    get("host-" + side).dataset.state = event?.kind === "delivered" && side === target ? "allowed" : "idle";
  }
  placeMarker(animate);
}

function showStage() {
  text("counter", stepNumber > 0 ? stepNumber + "단계" : "준비");
  const preset = get("preset").value === "SSH";
  text("stage-title", event?.title ?? "패킷 준비");
  text("stage-body", event?.message ?? (preset ? "SSH 패킷을 전송해 최초 일치 규칙과 반환 경로를 확인하세요."
    : "패킷을 전송하거나 다음 단계를 눌러 검사를 시작하세요."));
  get("status").dataset.tone = event?.verdict?.toLowerCase() ?? "idle";
}

function showRun(animate) {
  showRules();
  showTracking();
  showLog();
  showStage();
  showPacket();
  showPath(animate);
}

function setControls() {
  const running = activeRun !== null;
  get("packet-fields").disabled = running;
  get("rule-fields").disabled = running;
  get("send").disabled = running;
  const automatic = autoTimer !== null;
  get("auto").setAttribute("aria-pressed", automatic);
  text("auto", automatic ? "일시정지" : "자동 실행");
}

function pause() {
  clearInterval(autoTimer);
  autoTimer = null;
  setControls();
}

function clearRun() {
  activeRun = null;
  pause();
  checkedRules = new Map();
  logEntries = [];
  event = null;
  stepNumber = 0;
}

function startRun() {
  let packet;
  try {
    packet = makePacket();
  } catch (error) {
    errorFor("packet", error, true);
    return false;
  }
  clearRun();
  shownPacket = packet;
  activeRun = model.simulate(packet, { mode: get("mode").value, fallback: get("fallback").value, ruleList }, entries);
  errorFor("packet", null);
  setControls();
  return true;
}

function next() {
  if (!activeRun && !startRun()) return;
  const result = activeRun.next();
  if (result.done) {
    activeRun = null;
    pause();
    return;
  }
  const detail = result.value;
  if (event?.leg !== detail.leg) checkedRules = new Map();
  event = detail;
  if (event.ruleId) checkedRules.set(event.ruleId, event);
  stepNumber++;
  logEntries.push({ step: stepNumber, detail });
  if (detail.done) {
    activeRun = null;
    pause();
  }
  showRun(true);
}

function auto() {
  if (autoTimer !== null) {
    pause();
    return;
  }
  if (!activeRun && !startRun()) return;
  autoTimer = setInterval(next, 790);
  setControls();
  next();
}

function previewPacket() {
  try {
    shownPacket = makePacket();
    errorFor("packet", null);
  } catch (error) {
    shownPacket = null;
    errorFor("packet", error);
  }
  showRun(false);
}

function updatePacket() {
  clearRun();
  setPacketPorts();
  previewPacket();
}

function resetPolicies() {
  clearRun();
  entries.clear();
  ruleList = model.rules();
  nextRuleId = 4;
  get("rule-form").reset();
  get("editor").open = false;
  errorFor("rule", null);
  setRulePorts();
  previewPacket();
}

function editRule(event) {
  const control = event.target.closest("[data-rule]");
  const index = ruleList.findIndex(rule => rule.id === Number(control?.dataset.rule));
  if (index < 0 || activeRun) return;
  const action = control.dataset.action;
  const rule = ruleList[index];
  if (event.type === "change" && control.type === "checkbox") {
    rule.enabled = control.checked;
  } else if (event.type === "click" && action === "delete") {
    ruleList.splice(index, 1);
  } else if (event.type === "click" && ["up", "down"].includes(action)) {
    const neighbor = index + (action === "up" ? -1 : 1);
    if (!ruleList[neighbor]) return;
    [ruleList[index], ruleList[neighbor]] = [ruleList[neighbor], ruleList[index]];
  } else {
    return;
  }
  clearRun();
  showRun(false);
  const row = get("rule-list").querySelector('[data-rule-id="' + rule.id + '"]');
  const focus = action ? row?.querySelector('button[data-action="' + action + '"]:not(:disabled)') : null;
  (focus ?? row?.querySelector("input") ?? get("editor").querySelector("summary")).focus();
}

function addRule(event) {
  event.preventDefault();
  if (activeRun) return;
  try {
    const value = name => get("rule-" + name).value;
    const rule = model.compileRule({
      id: nextRuleId, name: value("name"), direction: value("direction"), protocol: value("protocol"),
      action: value("action"), source: value("source"), destination: value("destination"),
      sourcePort: value("sport"), destinationPort: value("dport")
    });
    nextRuleId++;
    ruleList.push(rule);
    clearRun();
    errorFor("rule", null);
    get("rule-name").value = "";
    showRun(false);
    const row = get("rule-list").querySelector('[data-rule-id="' + rule.id + '"]');
    row.querySelector("input").focus();
  } catch (error) {
    errorFor("rule", error, true);
  }
}

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  get("theme").checked = dark;
}

get("packet-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!activeRun) auto();
});
get("step").addEventListener("click", () => {
  pause();
  next();
});
get("auto").addEventListener("click", auto);
get("reset-all").addEventListener("click", () => {
  get("packet-form").reset();
  setPacketPorts();
  resetPolicies();
});
get("rule-reset").addEventListener("click", resetPolicies);
get("track-clear").addEventListener("click", () => {
  if (activeRun) return;
  entries.clear();
  showTracking();
});
get("direction").addEventListener("change", () => {
  const source = get("packet-source");
  const destination = get("packet-destination");
  [source.value, destination.value] = [destination.value, source.value];
  updatePacket();
});
get("preset").addEventListener("change", event => {
  const preset = model.PRESETS[event.target.value];
  if (preset) {
    get("packet-protocol").value = preset.protocol;
    // Keep editable TCP/UDP defaults available if the next action leaves ICMP.
    get("packet-sport").value = preset.sourcePort ?? 52000;
    get("packet-dport").value = preset.destinationPort ?? 22;
  }
  updatePacket();
});
for (const id of ["packet-protocol", "packet-sport", "packet-dport", "packet-source", "packet-destination", "mode"]) {
  get(id).addEventListener("change", () => {
    if (["packet-protocol", "packet-sport", "packet-dport"].includes(id)) get("preset").value = "custom";
    updatePacket();
  });
}
get("fallback").addEventListener("change", () => {
  clearRun();
  showRun(false);
});
get("rule-protocol").addEventListener("change", setRulePorts);
get("rule-list").addEventListener("click", editRule);
get("rule-list").addEventListener("change", editRule);
get("rule-form").addEventListener("submit", addRule);
get("theme").addEventListener("change", event => {
  selectedTheme = true;
  setTheme(event.target.checked);
});
themePreference.addEventListener("change", event => {
  if (!selectedTheme) setTheme(event.matches);
});
new ResizeObserver(() => {
  if (drawDiagram()) showPath();
}).observe(diagram.parentElement);

setTheme(themePreference.matches);
drawDiagram();
setPacketPorts();
setRulePorts();
previewPacket();
