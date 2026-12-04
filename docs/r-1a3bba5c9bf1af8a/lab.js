"use strict";

const Lab = (() => {
  const by = id => document.getElementById(id);
  const put = (id,text) => { by(id).textContent = text; };
  function theme() {
    const media = matchMedia("(prefers-color-scheme: dark)");
    let manual = false;
    function apply(dark) {
      by("theme").checked = dark;
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    }
    apply(media.matches);
    by("theme").addEventListener("change", e => { manual = true; apply(e.target.checked); });
    media.addEventListener("change", e => { if (!manual) apply(e.matches); });
  }
  function status(title,body,tone = "") {
    put("stage-title",title);
    put("stage-body",body);
    by("status").dataset.tone = tone;
  }
  function records(id,rows,empty) {
    by(id).replaceChildren(...(rows.length ? rows : [{title:empty}]).map(row => {
      const li = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = row.title;
      li.append(title);
      if (row.body) {
        const body = document.createElement("small");
        body.textContent = row.body;
        li.append(body);
      }
      if (row.tone) li.dataset.tone = row.tone;
      return li;
    }));
  }
  function permissions(id,label,onChange) {
    const target = by(id);
    const heads = ["Owner","Group","Other"];
    const checks = ["r","w","x"];
    target.innerHTML = heads.map((head,g) => `<fieldset><legend>${head}</legend><div class="checks">${checks.map((bit,i) =>
      `<label><input type="checkbox" value="${1 << (8-g*3-i)}" aria-label="${head} ${bit} ${label}">${bit}</label>`).join("")}</div></fieldset>`).join("");
    const boxes = [...target.querySelectorAll("input")];
    target.addEventListener("change",onChange);
    return {
      get:() => boxes.reduce((mask,box) => box.checked ? mask | Number(box.value) : mask,0),
      set:mask => { for (const box of boxes) box.checked = (mask & Number(box.value)) !== 0; }
    };
  }
  function svg(parent,tag,attrs={},text) {
    const item = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
    if (text !== undefined) item.textContent = text;
    parent.append(item);
    return item;
  }
  function box(parent,x,y,width,title,note,tone) {
    svg(parent,"rect",{class:"figbox",x,y,width,height:40,rx:6,"data-tone":tone??""});
    svg(parent,"text",{class:"figtitle",x:x+width/2,y:y+15},title);
    svg(parent,"text",{class:"fignote",x:x+width/2,y:y+30},note);
  }
  function flash(id) {
    const element = by(id);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches && typeof element.animate === "function") {
      element.animate([{opacity:.63},{opacity:1}],{duration:250});
    }
  }
  return {by,put,theme,status,records,permissions,svg,box,flash};
})();
