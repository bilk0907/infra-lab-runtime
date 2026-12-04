"use strict";

const byId = (id) => document.getElementById(id);
const diagram = byId("diagram");
const links = byId("links");
const devices = byId("devices");
const packet = byId("packet");
const packetArrow = byId("packet-arrow");
const scenario = byId("scenario");
const policyControl = byId("policy");
const powerControls = byId("power");
const runButton = byId("run");
const stepButton = byId("step");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const { names, plan, client, gatewayIn, gatewayOut, commands } = NetworkFlow;
const defaults = Object.fromEntries(Object.keys(names).map((key) => [key, true]));
const power = { ...defaults };
const icons = {
  client: '<rect x="-13" y="-10" width="26" height="17" rx="2"/><path d="M0 7v5m-7 0H7"/>',
  router: '<rect x="-13" y="-9" width="26" height="18" rx="4"/><path d="M-8-3H8M4-7l4 4-4 4M8 3H-8m4-4-4 4 4 4"/>',
  firewall: '<path d="M0-14l11 4V0C10 7 5 11 0 14-5 11-10 7-11 0v-10z M-5 0h10M0-5v10"/>',
  server: '<rect x="-12" y="-13" width="24" height="11" rx="2"/><rect x="-12" y="2" width="24" height="11" rx="2"/><path d="M-6-7h1m-1 14h1m5-14h6M0 7h6"/>',
};
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};
const deviceButtons = {};
for (const [key, name] of Object.entries(names)) {
  const button = document.createElement("button");
  const indicator = document.createElement("strong");
  button.type = "button";
  button.className = "power";
  button.setAttribute("aria-label", name + " 전원");
  button.append(name, indicator);
  button.addEventListener("click", () => {
    power[key] = !power[key];
    resetRun();
  });
  byId("power-buttons").append(button);
  deviceButtons[key] = { button, indicator };
}

let mode, policy, steps, cursor, current, busy, positions, compact;
let generation = 0;
let moving = null;
let outcome = "ready";

function edgeId(a, b) {
  return [a, b].sort().join("-");
}

function pathPairs(path = []) {
  return path.slice(1).map((node, index) => [path[index], node]);
}

function segment(a, b) {
  const start = positions[a];
  const end = positions[b];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const gap = Math.min(74 / Math.abs(dx), 34 / Math.abs(dy));
  return {
    start: { x: start.x + dx * gap, y: start.y + dy * gap },
    end: { x: end.x - dx * gap, y: end.y - dy * gap },
  };
}

function drawGraph() {
  const remote = mode === "remote";
  compact = byId("diagram-wrap").clientWidth < 565;
  positions = compact
    ? {
      client: { x: 85, y: 60 },
      router: { x: 255, y: 60 },
      firewall: { x: 255, y: 212 },
      server: { x: 85, y: 212 },
    }
    : {
      client: { x: 105, y: remote ? 88 : 102 },
      router: { x: 340, y: remote ? 88 : 42 },
      firewall: { x: 575, y: remote ? 88 : 102 },
      server: { x: 810, y: remote ? 88 : 102 },
    };
  diagram.setAttribute("viewBox", compact ? "0 0 340 284" : "0 0 920 175");
  diagram.dataset.compact = String(compact);
  diagram.dataset.mode = mode;
  byId("topology-note").textContent = remote ? "192.168.10.0/24 및 192.168.20.0/24 · Router 경유" : "192.168.10.0/24 · Router 우회";
  diagram.querySelector("title").textContent = remote
    ? "Client → Router → Firewall → Server"
    : "Client → Firewall → Server, Router 우회";

  const graph = remote
    ? [["client", "router", "서브넷 10"], ["router", "firewall", "서브넷 20"], ["firewall", "server", ""]]
    : [["client", "firewall", "서브넷 10"], ["firewall", "server", ""]];
  links.replaceChildren();
  for (const [a, b, caption] of graph) {
    const { start, end } = segment(a, b);
    const line = svg("line", { x1: start.x, y1: start.y, x2: end.x, y2: end.y, class: "link", "data-edge": edgeId(a, b) });
    if (!power[a] || !power[b]) line.classList.add("broken");
    links.append(line);
    if (caption && !compact) {
      const label = svg("text", { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 13, class: "link-label" });
      label.textContent = caption;
      links.append(label);
    }
  }

  const hints = {
    client: client.ip + "/24",
    router: remote ? gatewayIn.ip : "경로 우회",
    firewall: "L2 · " + policy.toUpperCase(),
    server: remote ? "192.168.20.20/24" : "192.168.10.20/24",
  };
  devices.replaceChildren();
  for (const [key, name] of Object.entries(names)) {
    const position = positions[key];
    const node = svg("g", {
      transform: "translate(" + position.x + " " + position.y + ")",
      class: "device", "data-node": key, "data-off": String(!power[key]),
      "data-inactive": String(key === "router" && !remote),
    });
    node.innerHTML = '<rect class="device-box" x="-73" y="-33" width="146" height="66" rx="11"/>' +
      '<g class="icons" transform="translate(-50 0)">' + icons[key] + '</g>' +
      '<text class="device-name" x="12" y="-3"></text><text class="device-address" x="12" y="16"></text>' +
      '<circle class="device-dot" cx="61" cy="-21" r="4"/>';
    node.querySelector(".device-name").textContent = name;
    node.querySelector(".device-address").textContent = power[key] ? hints[key] : "전원 꺼짐";
    if (key === "router" && remote && power.router) {
      node.querySelector(".device-name").setAttribute("y", "-10");
      node.querySelector(".device-address").setAttribute("y", "5");
      const secondAddress = svg("text", { class: "device-address", x: 12, y: 20 });
      secondAddress.textContent = gatewayOut.ip;
      node.append(secondAddress);
    }
    devices.append(node);
  }
  paintProgress();
}

function paintProgress() {
  diagram.dataset.tone = current?.type ?? "idle";
  const activePath = new Set(pathPairs(current?.path).map(([a, b]) => edgeId(a, b)));
  const activeNode = current?.device ?? current?.path?.at(-1);
  for (const link of links.querySelectorAll("[data-edge]")) {
    link.classList.toggle("active", activePath.has(link.dataset.edge));
  }
  for (const node of devices.children) {
    node.classList.toggle("active",
      node.dataset.node === activeNode || node.dataset.node === moving?.to);
  }
  if (current?.type === "error" || current?.type === "success") {
    const { x, y } = positions[current.device];
    packet.setAttribute("transform", "translate(" + (x + 65) + " " + (y + 27) + ")");
    packet.setAttribute("visibility", "visible");
  } else if (moving) {
    const { start, end } = segment(moving.from, moving.to);
    const x = start.x + (end.x - start.x) * moving.fraction;
    const y = start.y + (end.y - start.y) * moving.fraction;
    const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
    packet.setAttribute("transform", "translate(" + x + " " + y + ")");
    packetArrow.setAttribute("transform", "rotate(" + angle + ")");
    packet.setAttribute("visibility", "visible");
  } else {
    packet.setAttribute("visibility", "hidden");
  }
}

function updateControls() {
  scenario.disabled = powerControls.disabled = policyControl.disabled = busy;
  runButton.disabled = busy;
  stepButton.disabled = busy || cursor >= steps.length;
  runButton.textContent = cursor >= steps.length ? "다시 전송" : "패킷 전송";
  for (const [key, { button, indicator }] of Object.entries(deviceButtons)) {
    button.setAttribute("aria-pressed", String(power[key]));
    indicator.textContent = power[key] ? "ON" : "OFF";
  }
  const status = byId("state");
  status.dataset.state = outcome;
  status.textContent = {
    ready: "전송 대기", running: "패킷 진행 중", paused: cursor + " / " + steps.length + "단계 완료",
    success: "통신 성공", error: "통신 실패",
  }[outcome];
}

function showHeader(header) {
  byId("source-ip-label").textContent = header?.arp ? "ARP 송신자 IP" : "출발지 IP";
  byId("target-ip-label").textContent = header?.arp ? "ARP 대상 IP" : "목적지 IP";
  byId("source-ip").textContent = header?.srcIp ?? "—";
  byId("target-ip").textContent = header?.dstIp ?? "—";
  byId("source-mac").textContent = header?.srcMac ?? "—";
  byId("target-mac").textContent = header?.dstMac ?? "—";
}

function showPhase(phase) {
  byId("phase").dataset.type = phase?.type ?? "";
  byId("phase-title").textContent = phase?.title ?? "전송할 준비가 됐어요";
  byId("phase-detail").textContent = phase?.detail ??
    "패킷 전송을 누르면 끝까지 재생합니다. 다음 단계로 한 번에 한 단계씩 확인할 수 있습니다.";
  if (!phase || phase.header) showHeader(phase?.header);
  byId("diagnostic-note").textContent = phase?.type === "error" ? phase.detail
    : "시작은 주소와 경로 확인입니다. 실패 지점에 따라 아래 점검 명령어가 바뀝니다.";
  const checklist = byId("commands");
  checklist.replaceChildren();
  for (const [command, description] of commands[phase?.category ?? "route"]) {
    const block = document.createElement("div");
    const term = document.createElement("dt");
    const code = document.createElement("code");
    const definition = document.createElement("dd");
    code.textContent = command;
    term.append(code);
    definition.textContent = description;
    block.append(term, definition);
    checklist.append(block);
  }
}

function resetRun() {
  generation += 1;
  mode = scenario.querySelector("input:checked").value;
  policy = policyControl.value;
  steps = plan({ mode, policy, power });
  current = moving = null;
  cursor = 0;
  busy = false;
  outcome = "ready";
  byId("log").replaceChildren();
  byId("empty-log").hidden = false;
  updateControls();
  showPhase(null);
  drawGraph();
}

function animate(from, to, token) {
  if (reducedMotion.matches) {
    moving = { from, to, fraction: 1 };
    paintProgress();
    return Promise.resolve();
  }
  const duration = 560;
  return new Promise((resolve) => {
    let startTime;
    function tick(time) {
      if (token !== generation) return resolve();
      startTime ??= time;
      const fraction = Math.min((time - startTime) / duration, 1);
      moving = { from, to, fraction };
      paintProgress();
      if (fraction === 1) resolve();
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

async function play(automatic) {
  if (busy) return;
  if (cursor >= steps.length) resetRun();
  const token = generation;
  busy = true;
  outcome = "running";
  updateControls();
  do {
    const phase = steps[cursor];
    current = phase;
    moving = null;
    showPhase(phase);
    paintProgress();
    for (const [from, to] of pathPairs(phase.path)) {
      await animate(from, to, token);
      if (token !== generation) return;
    }
    const item = document.createElement("li");
    const title = document.createElement("strong");
    const detail = document.createElement("span");
    item.dataset.type = phase.type;
    title.textContent = phase.title;
    detail.textContent = phase.header
      ? phase.header.srcIp + " → " + phase.header.dstIp + " · " + phase.header.srcMac + " → " + phase.header.dstMac
      : phase.detail;
    item.append(title, detail);
    byId("log").append(item);
    byId("empty-log").hidden = true;
    item.parentElement.scrollTop = item.parentElement.scrollHeight;
    cursor += 1;
    if (automatic && cursor < steps.length) {
      await new Promise((resolve) => setTimeout(resolve, reducedMotion.matches ? 110 : 360));
      if (token !== generation) return;
    }
  } while (automatic && cursor < steps.length);

  busy = false;
  outcome = cursor < steps.length ? "paused" : current.type;
  updateControls();
}

scenario.addEventListener("change", resetRun);
policyControl.addEventListener("change", resetRun);
runButton.addEventListener("click", () => play(true));
stepButton.addEventListener("click", () => play(false));
byId("reset").addEventListener("click", () => {
  scenario.querySelector('[value="remote"]').checked = true;
  policyControl.value = "allow";
  Object.assign(power, defaults);
  resetRun();
});

const theme = byId("theme");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let manualTheme = null;
function displayTheme() {
  const dark = manualTheme ?? systemTheme.matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
}
theme.addEventListener("click", () => {
  manualTheme = document.documentElement.dataset.theme !== "dark";
  displayTheme();
});
systemTheme.addEventListener("change", displayTheme);

resetRun();
displayTheme();
new ResizeObserver(() => {
  if ((byId("diagram-wrap").clientWidth < 565) !== compact) drawGraph();
}).observe(byId("diagram-wrap"));
