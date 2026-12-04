"use strict";

const model = LoadBalancerLab;
const get = id => document.getElementById(id);
const diagram = get("diagram");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const colorPreference = matchMedia("(prefers-color-scheme: dark)");
const LB_LABELS = ["LB A", "LB B"];

let state = model.create();
let lastRequests = [];
let autoTimer = null;
let animationFrame = null;
let topology;
let layoutKey = "";

function setText(element, text) {
  if (element.textContent !== String(text)) element.textContent = text;
}

function deviceControls() {
  get("lb-list").innerHTML = LB_LABELS.map((name, index) => `
    <div class="device-row" id="lb-row-${index}">
      <div class="row-head">
        <strong>${name}</strong><span class="chip" id="lb-role-${index}"></span>
        <button class="power" type="button" id="lb-power-${index}" aria-label="${name} 전원"></button>
      </div>
    </div>`).join("");
  get("backend-list").innerHTML = state.backends.map(({ name }, index) => `
    <div class="device-row" id="backend-row-${index}">
      <div class="row-head">
        <strong>${name}</strong><span class="chip" id="backend-health-${index}"></span>
        <button class="power" type="button" id="backend-power-${index}" aria-label="${name} 전원"></button>
      </div>
      <div class="server-summary"><span id="server-share-${index}"></span><span id="server-streak-${index}"></span></div>
      <span class="bar" aria-hidden="true"><i id="bar-${index}"></i></span>
    </div>`).join("");

  LB_LABELS.forEach((_, index) => {
    get("lb-power-" + index).addEventListener("click", () => {
      model.toggleLb(state, index);
      redrawAfterPower();
    });
  });
  state.backends.forEach((_, index) => {
    get("backend-power-" + index).addEventListener("click", () => {
      model.toggleBackend(state, index);
      redrawAfterPower();
    });
  });
}

function redrawAfterPower() {
  stopAnimation();
  lastRequests = [];
  render();
}

function drawTopology() {
  const compact = diagram.parentElement.clientWidth < 470;
  const ha = state.mode === "ha";
  const key = compact + ":" + ha;
  if (key === layoutKey) return;
  layoutKey = key;
  stopAnimation();

  const width = compact ? 348 : 640;
  const height = compact ? 276 : 288;
  const center = width / 2;
  const client = { x: center, y: 34, w: compact ? 110 : 129, h: 47 };
  const makeLb = x => ({ x, y: 124, w: compact ? 119 : 147, h: 49 });
  const lbs = ha ? [makeLb(width * 0.245), makeLb(width * 0.755)] : [makeLb(center)];
  const backends = [1, 3, 5].map(n => ({
    x: width * n / 6,
    y: compact ? 240 : 247,
    w: compact ? 102 : 156,
    h: 52
  }));
  topology = { client, lbs, backends };

  function wire(id, from, to, extra = "") {
    return `<path id="${id}" class="wire ${extra}" d="M ${from.x} ${from.y} L ${to.x} ${to.y}"/>`;
  }

  function node(id, box, label) {
    return `<g id="${id}" class="device" transform="translate(${box.x} ${box.y})">
      <rect x="${-box.w / 2}" y="${-box.h / 2}" width="${box.w}" height="${box.h}" rx="8"/>
      <text class="name" y="-3">${label}</text>
      <text class="state" y="14"></text>
    </g>`;
  }

  diagram.setAttribute("viewBox", `0 0 ${width} ${height}`);
  diagram.innerHTML = `
    <defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle class="grid-dot" cx="1" cy="1" r="0.95"/>
    </pattern></defs>
    <rect width="${width}" height="${height}" fill="url(#grid)"/>
    ${lbs.map((lb, i) => wire("ingress-" + i, client, lb)).join("")}
    ${lbs.flatMap((lb, i) => backends.map((backend, j) => wire(`route-${i}-${j}`, lb, backend))).join("")}
    ${ha ? wire("heartbeat", lbs[0], lbs[1], "heartbeat") : ""}
    ${ha ? `<text class="wire-label" x="${center}" y="112">Heartbeat</text>
        <text class="wire-label vip-note" x="${center}" y="76" id="diagram-vip"></text>` : ""}
    ${node("client-node", client, "Client")}
    ${lbs.map((lb, i) => node("lb-node-" + i, lb, ha ? LB_LABELS[i] : "Load Balancer")).join("")}
    ${backends.map((server, i) => node("backend-node-" + i, server, state.backends[i].name)).join("")}
    <g id="tokens" aria-hidden="true"></g>`;
  setNode("client-node", "standby", "요청 송신");
  diagram.dataset.layout = compact ? "compact" : "wide";
}

function setNode(id, tone, label) {
  const node = get(id);
  node.dataset.state = tone;
  setText(node.querySelector(".state"), label);
}

function setService() {
  const { lbs, owner, backends, mode, pending, misses } = state;
  const available = backends.filter(server => server.on).length;
  const eligible = backends.filter(server => server.healthy).length;
  const reachable = backends.some(server => server.on && server.healthy);
  const gap = backends.some(server => !server.on && server.healthy);
  let result = ["ok", "서비스 가능", `Health UP 서버 ${eligible}대에 새 요청을 분배합니다.`];
  if (!lbs[owner]) {
    if (mode === "single") result = ["bad", "서비스 중단 · 단일 LB 장애", "서버가 켜져 있어도 Client 요청을 전달할 LB가 없습니다."];
    else if (!lbs[1 - owner]) result = ["bad", "서비스 중단 · 두 LB 모두 OFF", "Heartbeat를 감시하고 VIP를 인수할 장비가 없습니다."];
    else if (pending) result = ["warn", "VIP 전환 대기 · 서비스 중단", "장애를 감지했습니다. 다음 단계에서 Standby가 VIP를 인수합니다."];
    else result = ["bad", "Active LB 응답 없음", `Heartbeat 미수신 ${misses}/${model.HEARTBEAT_LIMIT} · 전환 전에는 요청이 실패합니다.`];
  } else if (available === 0) {
    result = ["bad", "서비스 중단 · 모든 Backend OFF", eligible ? "Health UP으로 남은 서버로 보낸 요청도 모두 실패합니다." : "Health UP으로 판정된 분산 대상이 없습니다."];
  } else if (!reachable) {
    result = ["bad", "서비스 중단 · 요청 가능한 Backend 없음", "켜진 서버가 성공 임계값을 채워 Health UP이 되면 요청을 받을 수 있습니다."];
  } else if (gap) {
    result = ["warn", "일부 요청 실패 가능 · 장애 감지 대기", "전원이 꺼진 서버가 아직 Health UP이므로 분산 대상에 남아 있습니다."];
  }
  get("service").dataset.tone = result[0];
  setText(get("service-title"), result[1]);
  setText(get("service-text"), result[2]);
}

function renderTopology() {
  const ha = state.mode === "ha";
  const { lbs, backends, owner, pending } = state;
  setText(get("topology-note"), ha ? "Client → VIP → Active LB → Backend" : "Client → 단일 LB → Backend");

  for (let i = 0; i < topology.lbs.length; i++) {
    const active = owner === i;
    const label = lbs[i] ? (ha && !active ? "ON · Standby" : ha ? "ON · Active" : "ON")
      : (ha && active ? "OFF · 기존 Active" : "OFF");
    setNode("lb-node-" + i, !lbs[i] ? "bad" : active ? "ok" : pending ? "warn" : "standby", label);
    get("ingress-" + i).dataset.state = active ? (lbs[i] ? "ready" : "bad") : "standby";
    backends.forEach((server, j) => {
      const used = lastRequests.some(route => route.lb === i && route.backend === j);
      let status = "standby";
      if (active && lbs[i]) {
        if (!server.healthy) status = "excluded";
        else if (!server.on) status = "bad";
        else status = used ? "used" : "ready";
      }
      get(`route-${i}-${j}`).dataset.state = status;
    });
  }

  backends.forEach((server, index) => {
    const health = server.healthy ? "UP" : "DOWN";
    const tone = !server.on ? "bad" : server.healthy ? "ok" : "warn";
    setNode("backend-node-" + index, tone, (server.on ? "ON" : "OFF") + " · " + health);
  });

  if (ha) {
    setText(get("diagram-vip"), `VIP → ${LB_LABELS[owner]}`);
    get("heartbeat").dataset.state = lbs[0] && lbs[1] ? "ready" : pending ? "warn" : "bad";
  }
}

function renderControls() {
  const ha = state.mode === "ha";
  const { settings, totals } = state;
  for (const [key, value] of Object.entries(settings)) get(key).value = value;
  setText(get("clock"), state.tick + "단계");
  setText(get("rate-value"), settings.requests + "건");
  setText(get("probe-time"), "다음 자동 검사 · " + state.nextProbe + "단계");
  for (const [key, value] of Object.entries(totals)) setText(get("total-" + key), value.toLocaleString("ko-KR"));

  state.lbs.forEach((on, index) => {
    get("lb-row-" + index).hidden = !ha && index === 1;
    const power = get("lb-power-" + index);
    power.setAttribute("aria-pressed", on);
    setText(power, on ? "전원 ON" : "전원 OFF");
    const chip = get("lb-role-" + index);
    const active = index === state.owner;
    chip.dataset.state = active ? (on ? "ok" : "bad") : "standby";
    setText(chip, ha ? (active ? "Active" : "Standby") : "단일 LB");
  });

  const vip = get("vip-state");
  vip.hidden = !ha;
  if (ha) {
    const explanation = state.pending ? "전환 대기" : state.lbs[state.owner] ? "연결 가능" : "응답 없음";
    setText(vip, `VIP 192.0.2.100 → ${LB_LABELS[state.owner]} · ${explanation}`);
  }

  const assigned = state.backends.reduce((total, server) => total + server.assigned, 0);
  state.backends.forEach((server, index) => {
    const power = get("backend-power-" + index);
    power.setAttribute("aria-pressed", server.on);
    setText(power, server.on ? "전원 ON" : "전원 OFF");
    const status = get("backend-health-" + index);
    status.dataset.state = server.on !== server.healthy ? "warn" : server.on ? "ok" : "bad";
    setText(status, "Health " + (server.healthy ? "UP" : "DOWN"));
    const share = assigned ? server.assigned / assigned * 100 : 0;
    get("bar-" + index).style.width = share + "%";
    setText(get("server-share-" + index), `배정 ${server.assigned}건 (${Math.round(share)}%) · 성공 ${server.ok} / 실패 ${server.fail}`);
    const limit = server.healthy ? settings.fall : settings.rise;
    setText(get("server-streak-" + index), server.on === server.healthy ? "" :
      `연속 ${server.healthy ? "실패" : "성공"} ${server.streak}/${limit}`);
  });
}

function renderLog() {
  const list = get("log");
  if (state.events.length === 0) {
    const start = document.createElement("li");
    start.innerHTML = "<time>0단계</time><span>초기 상태 · Backend 3대 Health UP. 다음 단계로 요청을 보낼 수 있습니다.</span>";
    list.replaceChildren(start);
    return;
  }
  const entries = state.events.map(({ tick, kind, message }) => {
    const entry = document.createElement("li");
    entry.dataset.kind = kind;
    const time = document.createElement("time");
    const text = document.createElement("span");
    time.textContent = tick + "단계";
    text.textContent = message;
    entry.append(time, text);
    return entry;
  });
  list.replaceChildren(...entries);
}

function render() {
  drawTopology();
  renderTopology();
  renderControls();
  setService();
  renderLog();
}

function svgElement(name) {
  return document.createElementNS("http://www.w3.org/2000/svg", name);
}

function pointBetween(from, to, ratio) {
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

function pointOn(points, ratio) {
  if (points.length === 2) return pointBetween(points[0], points[1], ratio);
  const [start, middle, end] = points;
  const first = Math.hypot(middle.x - start.x, middle.y - start.y);
  const second = Math.hypot(end.x - middle.x, end.y - middle.y);
  const distance = ratio * (first + second);
  return distance <= first ? pointBetween(start, middle, distance / first)
    : pointBetween(middle, end, (distance - first) / second);
}

function stopAnimation() {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  get("tokens")?.replaceChildren();
}

function animate(requests, probes) {
  stopAnimation();
  if (motionPreference.matches || (!requests.length && !probes.length)) return;
  const { client, lbs, backends } = topology;
  const layer = get("tokens");
  const makeToken = (points, delay, kind, ok) => {
    const circle = svgElement("circle");
    circle.setAttribute("r", kind === "checking" ? "4.1" : "5");
    circle.setAttribute("class", "token " + kind);
    circle.setAttribute("visibility", "hidden");
    layer.append(circle);
    let endpoint;
    if (!ok) {
      endpoint = svgElement("path");
      const end = points.at(-1);
      endpoint.setAttribute("d", `M ${end.x - 4} ${end.y - 4} l 8 8 m -8 0 l 8 -8`);
      endpoint.setAttribute("class", "fail-cross");
      endpoint.setAttribute("visibility", "hidden");
      layer.append(endpoint);
    }
    return { circle, endpoint, points, delay, kind, ok };
  };
  const packets = requests.map(({ lb, backend, outcome }, i) => {
    let points = backend === null ? [client, lbs[lb]] : [client, lbs[lb], backends[backend]];
    if (outcome !== "ok") {
      const end = points.at(-1);
      const previous = points.at(-2);
      points[points.length - 1] = pointBetween(previous, end, 1 - 28 / Math.hypot(end.x - previous.x, end.y - previous.y));
    }
    return makeToken(points, probes.length * 31 + i * 48, "outgoing", outcome === "ok");
  });

  probes.forEach(({ lb, backend, ok }, i) => {
    const start = lbs[lb];
    const end = backends[backend];
    const destination = ok ? end
      : pointBetween(start, end, 1 - 31 / Math.hypot(end.x - start.x, end.y - start.y));
    packets.push(makeToken([start, destination], i * 24, "checking", ok));
  });

  const started = performance.now();
  function frame(now) {
    let remaining = false;
    for (const token of packets) {
      const elapsed = now - started - token.delay;
      const trip = token.kind === "checking" ? 185 : 345;
      const lifetime = token.ok ? trip * 2 : trip + 270;
      const going = elapsed <= trip;
      const position = !token.ok || going ? elapsed / trip : 2 - elapsed / trip;
      const moving = elapsed >= 0 && elapsed <= lifetime && (going || token.ok);
      const point = pointOn(token.points, Math.max(0, Math.min(1, position)));
      token.circle.setAttribute("cx", point.x);
      token.circle.setAttribute("cy", point.y);
      token.circle.setAttribute("visibility", moving ? "visible" : "hidden");
      token.circle.setAttribute("class", "token " + (token.kind === "checking" || going ? token.kind : "incoming"));
      token.endpoint?.setAttribute("visibility", !going && elapsed < lifetime ? "visible" : "hidden");
      if (elapsed < lifetime) remaining = true;
    }
    if (remaining) animationFrame = requestAnimationFrame(frame);
    else stopAnimation();
  }
  animationFrame = requestAnimationFrame(frame);
}

function step() {
  const { requests, probes } = model.advance(state);
  lastRequests = requests;
  render();
  animate(requests, probes);
}

function toggleAuto() {
  if (autoTimer !== null) {
    stopAuto();
    return;
  }
  get("auto").setAttribute("aria-pressed", "true");
  setText(get("auto"), "일시정지");
  step();
  autoTimer = setInterval(step, 1450);
}

function stopAuto() {
  clearInterval(autoTimer);
  autoTimer = null;
  get("auto").setAttribute("aria-pressed", "false");
  setText(get("auto"), "자동 실행");
}

function restart(mode, keepSettings) {
  stopAuto();
  stopAnimation();
  const nextSettings = keepSettings ? state.settings : undefined;
  state = model.create(mode, nextSettings);
  lastRequests = [];
  render();
}

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  get("theme").checked = dark;
}

deviceControls();
setTheme(colorPreference.matches);
let themeSetByUser = false;
get("theme").addEventListener("change", event => {
  themeSetByUser = true;
  setTheme(event.currentTarget.checked);
});
colorPreference.addEventListener("change", event => {
  if (!themeSetByUser) setTheme(event.matches);
});
get("requests").addEventListener("input", event => {
  model.setSetting(state, "requests", Number(event.currentTarget.value));
  setText(get("rate-value"), state.settings.requests + "건");
});
for (const key of ["interval", "fall", "rise"]) {
  get(key).addEventListener("change", event => {
    model.setSetting(state, key, Number(event.currentTarget.value));
    render();
  });
}
for (const input of document.querySelectorAll('input[name="mode"]')) {
  input.addEventListener("change", event => restart(event.currentTarget.value, true));
}
get("step").addEventListener("click", () => {
  stopAuto();
  step();
});
get("auto").addEventListener("click", toggleAuto);
get("reset").addEventListener("click", () => restart(state.mode, false));
get("probe").addEventListener("click", () => {
  const probes = model.probe(state, "수동");
  render();
  animate([], probes);
});
new ResizeObserver(() => {
  drawTopology();
  renderTopology();
}).observe(diagram.parentElement);
render();
