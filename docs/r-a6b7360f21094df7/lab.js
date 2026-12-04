"use strict";
(() => {
  const lab = window.labModel;
  const byId = id => document.getElementById(id);
  const create = (tag, value) => {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    return element;
  };
  const svg = (tag, attributes, parent, value) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, val] of Object.entries(attributes)) element.setAttribute(key, val);
    if (value !== undefined) element.textContent = value;
    parent.append(element);
    return element;
  };
  document.title = lab.title + " · Interactive Infra Lab";
  document.querySelector("h1").textContent = lab.title;
  byId("goal").textContent = lab.goal;
  byId("scope").textContent = lab.scope;
  for (const [label, url] of lab.refs) {
    const li = create("li");
    const link = create("a", label);
    Object.assign(link, {href:url,target:"_blank",rel:"noopener noreferrer"});
    li.append(link);
    byId("refs").append(li);
  }
  const fields = {};
  for (const [key, label, choices] of lab.fields) {
    const row = create("div");
    const caption = create("label", label);
    caption.htmlFor = "choice-" + key;
    const input = create(Array.isArray(choices) ? "select" : "input");
    input.id = caption.htmlFor;
    if (Array.isArray(choices)) {
      for (const [value, name] of choices) {
        const option = create("option", name);
        option.value = value;
        input.append(option);
      }
    } else {
      input.type = "number";
      input.min = choices.min;
      input.max = choices.max;
      input.step = 1;
      input.required = true;
    }
    fields[key] = input;
    row.append(caption, input);
    byId("settings").append(row);
  }
  const preset = byId("preset");
  lab.scenarios.forEach(([name], index) => {
    const option = create("option", name);
    option.value = index;
    preset.append(option);
  });
  let frames = [], index = 0, timer = null;
  const preference = matchMedia("(prefers-color-scheme: dark)");
  let themeChoice;
  function theme() {
    const dark = themeChoice ?? preference.matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    byId("theme").textContent = dark ? "라이트 모드" : "다크 모드";
  }
  byId("theme").onclick = () => { themeChoice = document.documentElement.dataset.theme !== "dark"; theme(); };
  preference.addEventListener("change", theme);
  function pause() {
    clearInterval(timer);
    timer = null;
  }
  const narrowViewport = matchMedia("(max-width: 430px)");
  narrowViewport.addEventListener("change",render);
  function diagram(frame) {
    const canvas = byId("topology");
    canvas.replaceChildren();
    const narrow = narrowViewport.matches;
    const layout = lab.nodes.map(([key,x,y,title,caption])=>{
      const [px,py]=narrow?lab.narrow[key]:[x,y];
      return [key,px,py,title,caption];
    });
    const height=narrow?Math.max(...layout.map(node=>node[2]))+39:248;
    canvas.setAttribute("viewBox","0 0 "+(narrow?260:480)+" "+height);
    canvas.classList.toggle("narrow",narrow);
    const nodes = Object.fromEntries(layout.map(node => [node[0],node]));
    const active = new Set((frame.move ?? "").split("-"));
    const movingEdge = (frame.move ?? "").split("-").reverse().join("-");
    for (const [from,to,label] of lab.links) {
      const key = from+"-"+to;
      const [,x1,y1] = nodes[from], [,x2,y2] = nodes[to];
      const state = frame.edges?.[key] ?? (key === frame.move || key === movingEdge ? "active" : "");
      svg("line",{x1,y1,x2,y2,class:"edge "+state,"data-link":key},canvas);
      if (label) svg("text",{x:(x1+x2)/2,y:(y1+y2)/2-(narrow?9:8),class:"diagram-label"},canvas,label);
    }
    for (const [key,x,y,title,caption] of layout) {
      const [state,description] = frame.nodes?.[key] ?? [active.has(key) ? "active" : "",caption];
      const width=narrow?116:96;
      svg("rect",{x:x-width/2,y:y-24,width,height:48,rx:9,class:"node "+state,"data-node":key},canvas);
      svg("text",{x,y:y-2,class:"node-title"},canvas,title);
      svg("text",{x,y:y+15,class:"node-sub"},canvas,description);
    }
    const direction = byId("diagram-direction");
    direction.textContent = "";
    if (!frame.move || !frame.token) return;
    const [from,to] = frame.move.split("-");
    direction.textContent=nodes[from][3]+" → "+nodes[to][3]+" · "+frame.token;
    const [,x1,y1] = nodes[from], [,x2,y2] = nodes[to];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ratio = reduced || narrow ? .5 : .70;
    const x=x1+(x2-x1)*ratio, y=y1+(y2-y1)*ratio;
    const marker = svg("g",{transform:"translate("+x+" "+y+")","data-packet":frame.token},canvas);
    const width = Math.max(36,Math.min(118,frame.token.length*8+12));
    svg("rect",{x:-width/2,y:-13,width,height:24,rx:10,class:"packet-pill"},marker);
    svg("text",{x:0,y:3,class:"packet"},marker,frame.token);
    if (!reduced && !narrow) {
      svg("animateTransform",{attributeName:"transform",type:"translate",from:x1+" "+y1,to:(x1+(x2-x1)*.70)+" "+(y1+(y2-y1)*.70),dur:".45s",fill:"freeze"},marker);
    }
  }
  function render() {
    const frame = frames[index];
    const limit = frames.length - 1;
    byId("counter").textContent = frames.length ? index + " / " + limit : "입력 확인";
    byId("next").disabled = !frame || index >= limit;
    byId("prev").disabled = !frame || index === 0;
    byId("play").disabled = !frame || (!timer && index >= limit);
    byId("play").textContent = timer ? "일시정지" : "자동 실행";
    const status = byId("status");
    const facts = byId("facts"), log = byId("log");
    facts.replaceChildren();
    log.replaceChildren();
    byId("count").textContent = String(index);
    diagram(frame ?? {});
    status.className = frame?.tone ?? "";
    status.replaceChildren(create("strong",frame?.title ?? "입력값을 확인하세요."),create("p",frame?.body ?? "설정을 수정하면 처음부터 실습할 수 있습니다."));
    if (!frame) return;
    for (const [name,value] of Object.entries(frame.facts ?? {})) facts.append(create("dt",name),create("dd",String(value)));
    for (const entry of frames.slice(1,index+1)) log.append(create("li",entry.title + " · " + entry.body));
  }
  function load() {
    pause();
    index = 0;
    try {
      const values = {};
      for (const [key, field] of Object.entries(fields)) {
        if (!field.validity.valid) throw new Error(field.labels[0].textContent + " 값은 " + field.min + "–" + field.max + " 사이의 정수로 입력하세요.");
        values[key] = field.type === "number" ? field.valueAsNumber : field.value;
      }
      frames = lab.run(values);
      byId("error").textContent = "";
    } catch (error) {
      frames = [];
      byId("error").textContent = error.message;
    }
    render();
  }
  function choose() {
    const [,defaults] = lab.scenarios[Number(preset.value)];
    for (const [key, field] of Object.entries(fields)) field.value = defaults[key];
    load();
  }
  function advance() {
    index = Math.min(index+1, frames.length-1);
    if (index >= frames.length-1) pause();
    render();
  }
  preset.onchange = choose;
  byId("settings").oninput = load;
  byId("settings").onsubmit = event => event.preventDefault();
  byId("next").onclick = () => { pause(); advance(); };
  byId("prev").onclick = () => { pause(); index = Math.max(0,index-1); render(); };
  byId("play").onclick = () => {
    if (timer) { pause(); render(); return; }
    timer = setInterval(advance, 850);
    advance();
  };
  byId("reset").onclick = () => { preset.value = "0"; byId("trace").open = false; choose(); };
  theme();
  choose();
})();
