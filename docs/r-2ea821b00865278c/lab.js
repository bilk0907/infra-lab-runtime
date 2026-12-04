"use strict";

const Lab = (() => {
  const by = id => document.getElementById(id);
  const put = (id, value) => { by(id).textContent = value; };
  const motionOff = matchMedia("(prefers-reduced-motion: reduce)");

  function theme() {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function set(dark) {
      by("theme").checked = dark;
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    }
    let chosen = false;
    set(media.matches);
    by("theme").addEventListener("change", e => { chosen = true; set(e.target.checked); });
    media.addEventListener("change", e => { if (!chosen) set(e.matches); });
  }

  function status(title, body, tone = "") {
    put("stage-title", title);
    put("stage-body", body);
    by("status").dataset.tone = tone;
  }

  function records(id, rows, empty) {
    const list = by(id);
    list.replaceChildren(...(rows.length ? rows : [{ title: empty }]).map(row => {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = row.title;
      item.append(title);
      if (row.body) {
        const detail = document.createElement("small");
        detail.textContent = row.body;
        item.append(detail);
      }
      if (row.tone) item.dataset.tone = row.tone;
      return item;
    }));
  }

  function diagram(points, links, width, height, boxWidth) {
    const svg = by("topology");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = `<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#395875"/></pattern></defs>
      <rect width="${width}" height="${height}" fill="url(#dots)"/>
      ${links.map(([a,b]) => `<path id="wire-${a}-${b}" class="wire" d="M ${points[a].x} ${points[a].y} L ${points[b].x} ${points[b].y}"/>`).join("")}
      ${Object.entries(points).map(([id,p]) => `<g class="node" id="node-${id}" transform="translate(${p.x} ${p.y})"><rect x="${-boxWidth/2}" y="-23" width="${boxWidth}" height="46" rx="7"/><text class="node-name" y="-4" id="name-${id}"></text><text class="node-note" y="13" id="note-${id}"></text></g>`).join("")}
      <g id="marker" class="marker" visibility="hidden" aria-hidden="true"><circle r="6.8"/><path class="cross" d="M -3 -3 L 3 3 M -3 3 L 3 -3"/></g>`;
    for (const [id,p] of Object.entries(points)) put("name-" + id,p.name);
    let frame = null;
    function edge(a,b) {
      return by("wire-" + a + "-" + b) ?? by("wire-" + b + "-" + a);
    }
    function clear() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      by("marker").setAttribute("visibility","hidden");
      for (const [a,b] of links) edge(a,b).dataset.tone = "";
      for (const id of Object.keys(points)) by("node-" + id).dataset.tone = "";
    }
    function show(s) {
      clear();
      if (!s?.at) return;
      const marker = by("marker");
      const end = points[s.at];
      const start = s.from ? points[s.from] : end;
      const tone = s.tone === "fail" ? "fail" : s.leg === "back" ? "back" : "out";
      const wire = s.from && s.from !== s.at ? edge(s.from,s.at) : null;
      if (wire) wire.dataset.tone = tone;
      if (s.tone) by("node-" + s.at).dataset.tone = s.tone;
      marker.dataset.tone = tone;
      marker.setAttribute("visibility","visible");
      function place(ratio) {
        const x = start.x + (end.x - start.x) * ratio;
        const y = start.y + (end.y - start.y) * ratio;
        marker.setAttribute("transform", `translate(${x} ${y})`);
      }
      if (!wire || motionOff.matches || s.tone === "fail") { place(1); return; }
      place(0);
      const startTime = performance.now();
      function move(now) {
        const fraction = Math.min(1,(now-startTime)/490);
        place(fraction);
        frame = fraction < 1 ? requestAnimationFrame(move) : null;
      }
      frame = requestAnimationFrame(move);
    }
    return {clear,show,edge};
  }

  function player({begin,show,clear,lock}) {
    let run = null;
    let timer = null;
    let count = 0;
    const refresh = () => {
      lock(run !== null);
      put("auto",timer === null ? "자동 실행" : "일시정지");
      by("auto").setAttribute("aria-pressed",String(timer !== null));
      by("send").disabled = run !== null;
    };
    function pause() { clearInterval(timer); timer = null; refresh(); }
    function reset() { run = null; count = 0; pause(); clear(); }
    function ensure() {
      if (run) return true;
      const sequence = begin();
      if (!sequence) return false;
      count = 0;
      clear();
      run = sequence;
      refresh();
      return true;
    }
    function next() {
      if (!ensure()) return;
      const result = run.next();
      if (result.done) { run = null; pause(); return; }
      count++;
      if (result.value.done) { run = null; pause(); }
      show(result.value,count);
    }
    function replay() {
      if (timer !== null) { pause(); return; }
      if (!ensure()) return;
      timer = setInterval(next,850); refresh(); next();
    }
    by("step").addEventListener("click",() => { pause(); next(); });
    by("send").addEventListener("click",replay);
    by("auto").addEventListener("click",replay);
    refresh();
    return {reset};
  }
  return {by,put,theme,status,records,diagram,player};
})();
