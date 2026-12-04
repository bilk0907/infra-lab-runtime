"use strict";

const lab = window.OpsLab;
const $ = selector => document.querySelector(selector);
let state, draft, events, observation;

function make(tag, text, css) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
}

function options(select, choices) {
  for (const [value, label] of choices) {
    const option = make("option", label);
    option.value = value;
    select.append(option);
  }
}

function tone(node, value) {
  if (value) node.dataset.tone = value;
  else delete node.dataset.tone;
}

function arrow(active) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 16 12");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("link");
  svg.dataset.active = String(active);
  path.setAttribute("d", "M1 6h12m-4-4 4 4-4 4");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", active ? "2.2" : "1.3");
  path.setAttribute("fill", "none");
  svg.append(path);
  return svg;
}

function graph({nodes,edges}) {
  const svgNS = "http://www.w3.org/2000/svg";
  const create = (tag,attrs,text) => {
    const node = document.createElementNS(svgNS,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (text) node.textContent = text;
    return node;
  };
  const chart = create("svg",{viewBox:"0 0 360 300",role:"img","aria-label":"리소스 DAG. 아래 표에서 연결과 상태를 읽을 수 있습니다.",class:"dag"});
  for (const [from,to,kind] of edges) {
    const a=nodes[from],b=nodes[to];
    const x1=a.x,y1=a.y+20,x2=b.x,y2=b.y-23;
    const dx=x2-x1,dy=y2-y1,n=Math.hypot(dx,dy);
    const u=dx/n,v=dy/n;
    chart.append(create("line",{x1,y1,x2,y2,class:kind==="explicit"?"edge explicit":"edge"}));
    chart.append(create("path",{d:"M"+(x2-u*9+v*5)+" "+(y2-v*9-u*5)+" L"+x2+" "+y2+" L"+(x2-u*9-v*5)+" "+(y2-v*9+u*5),class:"edge arrowhead"}));
  }
  for (const [name,node] of Object.entries(nodes)) {
    chart.append(create("rect",{x:node.x-51,y:node.y-20,width:102,height:40,rx:8,class:"vertex", "data-tone":node.tone||"wait"}));
    chart.append(create("text",{x:node.x,y:node.y+5,"text-anchor":"middle"},name));
  }
  return chart;
}

function render() {
  const view = lab.view(state);
  $("#scene").textContent = view.title;
  $("#example").textContent = lab.example(state);
  $("#draft").textContent = lab.fields.some(f => draft[f.key] !== state.config[f.key])
    ? "아직 적용되지 않은 초안이 있습니다." : "초안과 적용 상태가 일치합니다.";
  $("#visual").replaceChildren(...view.lanes.map(lane => {
    const section = make("section", undefined, "lane");
    const nodes = make("div", undefined, "nodes");
    if (lane.layout) section.dataset.layout = lane.layout;
    nodes.style.setProperty("--count", lane.nodes.length);
    lane.nodes.forEach(([title, detail, color, level], i) => {
      const item = make("div", undefined, "node");
      tone(item, color);
      item.append(make("strong", title), make("small", detail));
      if (typeof level === "number") {
        const meter = make("progress", undefined, "meter");
        meter.max = 100;
        meter.value = level;
        meter.setAttribute("aria-label", title + " 사용률");
        item.append(meter);
      }
      if (lane.flow && i < lane.nodes.length - 1) item.append(arrow(lane.active === undefined ? Boolean(color) : lane.active === i));
      nodes.append(item);
    });
    section.append(make("h3", lane.name), nodes);
    return section;
  }));
  if (view.graph) $("#visual").prepend(graph(view.graph));
  const result = $("#result");
  tone(result, observation.tone);
  result.replaceChildren(make("strong", observation.title), make("span", observation.detail));
  $("#data").replaceChildren(...view.rows.map(([key, value]) => {
    const row = make("div", undefined, "row");
    row.append(make("span", key), make("strong", value));
    return row;
  }));
  $("#logs").replaceChildren(...events.slice(-8).reverse().map(entry => {
    const row = make("li", entry.title + " · " + entry.detail);
    row.value = entry.seq;
    return row;
  }));
}

function reset() {
  state = lab.initial($("#preset").value);
  draft = {...state.config};
  for (const field of lab.fields) $("#input-" + field.key).value = draft[field.key];
  events = [];
  observation = {title:"실습 준비",detail:"초안을 편집하고 적용하거나 현재 상태에서 조작을 시작하세요."};
  $("#output").textContent = "조회 명령을 선택해 실행하세요.";
  render();
}

$("#objective").textContent = lab.goal;
$("#scope").textContent = "브라우저 기반 인프라 모의 실습. " + lab.scope;
$("#reference").href = lab.reference;
options($("#preset"), lab.presets);
options($("#command"), lab.commands.map(([cmd]) => [cmd,cmd]));
for (const field of lab.fields) {
  const group = make("div");
  const label = make("label", field.label);
  const select = make("select");
  select.id = "input-" + field.key;
  label.htmlFor = select.id;
  options(select, field.options);
  select.addEventListener("change", () => {
    draft[field.key] = select.value;
    render();
  });
  group.append(label,select);
  $("#inputs").append(group);
}
for (const [key,label,color] of lab.actions) {
  const button = make("button", label);
  button.type = "button";
  button.dataset.action = key;
  tone(button, color);
  button.addEventListener("click", () => {
    const previous = state.config;
    const outcome = lab.step(state,key,draft);
    state = outcome.state;
    for (const field of lab.fields) {
      if (draft[field.key] === previous[field.key]) {
        draft[field.key] = state.config[field.key];
        $("#input-" + field.key).value = draft[field.key];
      }
    }
    observation = outcome;
    events.push({title:outcome.title,detail:outcome.detail,seq:events.length + 1});
    $("#output").textContent = "상태가 변경되었습니다. 조회 명령을 다시 실행하세요.";
    render();
  });
  $("#actions").append(button);
}
$("#preset").addEventListener("change",reset);
$("#reset").addEventListener("click",reset);
$("#probe").addEventListener("click",() => {
  const [cmd, observe] = lab.commands.find(([cmd]) => cmd === $("#command").value);
  $("#output").textContent = "$ " + cmd + "\n[모의 출력]\n" + observe(state);
});
const root = document.documentElement;
function applyTheme(theme) {
  root.dataset.theme = theme;
  $("#theme").textContent = theme === "dark" ? "라이트 모드" : "다크 모드";
  $("#theme").setAttribute("aria-pressed",String(theme === "dark"));
}
applyTheme(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
$("#theme").addEventListener("click",() => applyTheme(root.dataset.theme === "dark" ? "light" : "dark"));
reset();
