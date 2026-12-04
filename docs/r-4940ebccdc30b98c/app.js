"use strict";

const { layers, hosts, units, fields, describe, sequence } = PacketLab;
const byId = (id) => document.getElementById(id);
const message = byId("message");
const scenario = byId("scenario");
const chooseMode = byId("mode");
const diagram = byId("diagram");
const graph = byId("map-graph");
const marker = byId("packet-marker");
const auto = byId("auto");
const previous = byId("prev");
const next = byId("next");
const recover = byId("recover");
const partsPanel = byId("packet-parts");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let mode, steps, index, selected, points, compact;
let timer = null;
let motion = 0;
let lastParts = [];

const stage = () => steps[index];
const info = () => describe(message.value, stage().unit);
const hasFault = () => scenario.value === "fault";

function svg(tag, attributes = {}, text) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function drawMap() {
  compact = diagram.clientWidth < 466;
  const width = compact ? 324 : 610;
  const box = compact ? 98 : 176;
  const gap = compact ? 31 : 32;
  const left = compact ? 14 : 28;
  const right = width - box - left;
  const wireY = compact ? 276 : 291;
  const start = 51;
  const mid = width / 2;
  points = { wire: { x: mid, y: wireY } };
  const output = document.createDocumentFragment();
  diagram.setAttribute("viewBox", "0 0 " + width + " " + (compact ? 306 : 323));
  diagram.dataset.compact = String(compact);

  for (const [side, x] of [["client", left], ["server", right]]) {
    const center = x + box / 2;
    const rail = side === "client" ? x + box - 10 : x + 10;
    const host = hosts[side];
    output.append(svg("text", { x: center, y: 18, class: "host-label" }, host.name));
    output.append(svg("text", { x: center, y: 34, class: "host-ip" }, host.ip));
    output.append(svg("path", { d: "M" + rail + " " + start + "V" + wireY, class: "map-lane" }));
    for (const [i, [number, title, role]] of layers.entries()) {
      const y = start + i * gap;
      const id = side + "-" + number;
      points[id] = { x: rail, y };
      const row = svg("g", { class: "layer", "data-layer": id });
      row.append(svg("title", {}, role), svg("rect", { x, y: y - 12, width: box, height: 24, rx: 5, class: "layer-box" }),
        svg("text", { x: center, y: y + 4, class: "layer-label" }, "L" + number + " " + (compact && number === 2 ? "링크" : title)));
      output.append(row);
    }
  }

  const segments = [
    [0, 2, compact ? "응용" : "응용 계층"],
    [3, 3, compact ? "전송" : "전송 계층"],
    [4, 4, compact ? "인터넷" : "인터넷 계층"],
    [5, 6, compact ? "링크" : "링크 계층"],
  ];
  for (const [first, last, label] of segments) {
    const y = start + first * gap;
    const endY = start + last * gap;
    const bracket = mid - (compact ? 38 : 69);
    output.append(svg("path", { d: "M" + (bracket + 4) + " " + (y - 9) + "h-4V" + (endY + 9) + "h4", class: "group-bracket" }),
      svg("text", { x: mid, y: (y + endY) / 2 + 4, class: "map-label group" }, label));
  }
  output.append(svg("path", { d: "M" + points["client-1"].x + " " + wireY + "H" + points["server-1"].x, "marker-end": "url(#wire-arrow)", class: "layer-wire" }),
    svg("text", { x: mid, y: wireY + 20, class: "map-label" }, "Ethernet 링크"));
  graph.replaceChildren(output);
}

function mapPoint(step) {
  return step.side === "wire" ? points.wire : points[step.side + "-" + step.layer];
}

function placeMarker(x, y) {
  marker.setAttribute("transform", "translate(" + x + " " + y + ")");
}

function paintMap(from) {
  const current = stage();
  const active = current.side + "-" + current.layer;
  for (const row of graph.querySelectorAll(".layer")) {
    const isCurrent = row.dataset.layer === active;
    row.dataset.active = String(isCurrent);
    row.dataset.error = String(isCurrent && current.result === "error");
  }
  diagram.dataset.result = current.result ?? "working";
  graph.querySelector(".layer-wire").classList.toggle("wire-active",
    current.side === "wire" || from?.side === "wire");

  const to = mapPoint(current);
  const token = ++motion;
  if (!from || reducedMotion.matches) {
    placeMarker(to.x, to.y);
    return;
  }
  const start = mapPoint(from);
  const bend = from.side === "wire" ? { x: to.x, y: start.y } : { x: start.x, y: to.y };
  const crossesWire = from.side === "wire" || current.side === "wire";
  const route = crossesWire ? [start, bend, to] : [start, to];
  const lengths = route.slice(1).map((point, i) => Math.hypot(point.x - route[i].x, point.y - route[i].y));
  const length = lengths.reduce((sum, value) => sum + value, 0);
  if (!length) {
    placeMarker(to.x, to.y);
    return;
  }
  placeMarker(start.x, start.y);
  let started;
  function move(time) {
    if (token !== motion) return;
    started ??= time;
    const progress = Math.min(1, (time - started) / 440);
    let distance = progress * length;
    for (const [i, leg] of lengths.entries()) {
      if (distance <= leg && leg) {
        const a = route[i], b = route[i + 1], part = distance / leg;
        placeMarker(a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part);
        break;
      }
      distance -= leg;
    }
    if (progress < 1) requestAnimationFrame(move);
    else placeMarker(to.x, to.y);
  }
  requestAnimationFrame(move);
}

function detailRows(id, sizes) {
  const { client, server } = hosts;
  switch (id) {
    case "tcp": return [["출발지 포트", client.port], ["목적지 포트", server.port]];
    case "ip": return [["출발지 IPv4", client.ip], ["목적지 IPv4", server.ip], ["Protocol", "6 · TCP"]];
    case "eth": return [["출발지 MAC", client.mac], ["목적지 MAC", server.mac], ["EtherType", "0x0800 · IPv4"]];
    case "pad": return [["추가된 패딩", sizes.pad + " B"]];
    case "fcs": {
      let status = "정상 프레임 가정";
      if (mode === "rx") {
        status = stage().result === "error" ? "검사 실패 · 모의 오류"
          : stage().title === "FCS 검사 통과" ? "검사 통과 · 모의 판정"
            : "검사 대기";
      }
      return [["위치와 크기", "프레임 끝 · 4 B"], ["FCS 상태", status]];
    }
    default: return [["메시지 · UTF-8", message.value || "—"], ["데이터 크기", sizes.data + " B"]];
  }
}

function renderField(id) {
  selected = id;
  for (const button of partsPanel.children) {
    button.setAttribute("aria-pressed", String(button.dataset.part === id));
  }
  byId("field-kind").textContent = fields[id].kind;
  byId("field-title").textContent = fields[id].label;
  byId("field-explanation").textContent = fields[id].explanation;
  byId("field-values").replaceChildren(...detailRows(id, info().sizes).map(([name, value]) => {
    const box = document.createElement("div");
    const title = document.createElement("dt");
    const content = document.createElement("dd");
    title.textContent = name;
    content.textContent = value;
    box.append(title, content);
    return box;
  }));
}

function renderPacket(animateParts) {
  const current = stage();
  const { parts, sizes, total } = info();
  byId("unit").textContent = units[current.unit];
  byId("phase").dataset.result = current.result ?? "";
  byId("phase-title").textContent = current.title;
  byId("phase-detail").textContent = current.detail;
  byId("pdu-flow").replaceChildren(...units.map((unit, i) => {
    const item = document.createElement("li");
    if (i === current.unit) item.setAttribute("aria-current", "step");
    item.textContent = unit;
    return item;
  }));
  partsPanel.dataset.discarded = String(current.result === "error");
  partsPanel.replaceChildren(...parts.map(id => {
    const button = document.createElement("button");
    const count = document.createElement("small");
    button.type = "button";
    button.className = "part";
    button.dataset.part = id;
    button.dataset.active = String((current.active ?? [current.focus]).includes(id));
    if (animateParts && !lastParts.includes(id)) button.classList.add("entered");
    count.textContent = sizes[id] + " B";
    button.append(fields[id].label, count);
    button.addEventListener("click", () => renderField(id));
    return button;
  }));
  lastParts = parts;
  const removed = current.removed?.filter(id => sizes[id] > 0).map(id => fields[id].label);
  const change = removed?.length ? " · 제거: " + removed.join(", ") : "";
  byId("length-note").textContent = "합계 " + total + " B · 블록 폭은 실제 비율과 다릅니다" + change;
  renderField(selected && parts.includes(selected) ? selected : current.focus);
}

function controls() {
  const running = timer !== null;
  const valid = message.value.length > 0;
  auto.textContent = running ? "일시정지" : index === steps.length - 1 ? "다시 자동 실행" : "자동 실행";
  auto.disabled = !valid;
  previous.disabled = index === 0;
  next.disabled = !valid || index >= steps.length - 1;
  recover.hidden = stage().result !== "error";
  recover.disabled = !valid;
  byId("step-count").textContent = (index + 1) + " / " + steps.length + " 단계";
  byId("data-size").textContent = valid ? info().sizes.data + " B · UTF-8" : "데이터를 입력하세요";
}

function render(from = null) {
  paintMap(from);
  renderPacket(Boolean(from));
  controls();
  const log = byId("log");
  log.replaceChildren(...steps.slice(0, index + 1).map(item => {
    const li = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = item.title;
    li.dataset.result = item.result ?? "";
    li.append(title, " · " + units[item.unit]);
    return li;
  }));
  log.scrollTop = log.scrollHeight;
}

function pausePlayback() {
  clearInterval(timer);
  timer = null;
}

function changeIndex(value) {
  const from = stage();
  index = value;
  selected = null;
  if (index >= steps.length - 1) pausePlayback();
  render(from);
}

function resetRun() {
  pausePlayback();
  mode = chooseMode.querySelector("input:checked").value;
  steps = sequence(mode, hasFault());
  index = 0;
  selected = null;
  lastParts = [];
  drawMap();
  render();
}

function startAuto() {
  if (index === steps.length - 1) resetRun();
  timer = setInterval(() => changeIndex(index + 1), reducedMotion.matches ? 500 : 1050);
  controls();
}

message.addEventListener("input", resetRun);
chooseMode.addEventListener("change", resetRun);
scenario.addEventListener("change", resetRun);
auto.addEventListener("click", () => {
  if (timer !== null) {
    pausePlayback();
    controls();
  } else startAuto();
});
for (const [button, offset] of [[previous, -1], [next, 1]]) {
  button.addEventListener("click", () => {
    pausePlayback();
    changeIndex(index + offset);
  });
}
byId("reset").addEventListener("click", () => {
  message.value = message.defaultValue;
  scenario.value = "normal";
  chooseMode.querySelector('[value="tx"]').checked = true;
  resetRun();
});
recover.addEventListener("click", () => {
  scenario.value = "normal";
  resetRun();
  startAuto();
});

const theme = byId("theme");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let manualTheme = null;
function renderTheme() {
  const dark = manualTheme ?? systemTheme.matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
}
theme.addEventListener("click", () => {
  manualTheme = document.documentElement.dataset.theme !== "dark";
  renderTheme();
});
systemTheme.addEventListener("change", renderTheme);

resetRun();
renderTheme();
new ResizeObserver(() => {
  if ((diagram.clientWidth < 466) !== compact) {
    drawMap();
    paintMap();
  }
}).observe(diagram);
