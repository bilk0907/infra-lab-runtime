"use strict";
(() => {
  const model = window.labModel;
  const $ = id => document.getElementById(id);
  function element(tag, value, css) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (css) node.className = css;
    return node;
  }
  function svg(tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
    return node;
  }
  function tile([title, subtitle, tone]) {
    const node = element("div", null, "tile "+(tone||""));
    node.append(element("b",title),element("span",subtitle));
    return node;
  }
  function tree(entries) {
    const list = element("ul",null,"tree");
    entries.forEach(([title, description, tone, children])=>{
      const li = element("li");
      li.append(tile([title,description,tone]));
      if (children?.length) li.append(tree(children));
      list.append(li);
    });
    return list;
  }
  function visualize(block) {
    const [type, data] = block;
    if (type==="topology") {
      const canvas=svg("svg",{viewBox:"0 0 280 "+data.height,class:"lab-topology",role:"img","aria-label":data.caption});
      const byKey=Object.fromEntries(data.nodes.map(node=>[node[0],node]));
      for(const [from,to,style=""] of data.edges){
        const [,x1,y1]=byKey[from], [,x2,y2]=byKey[to];
        canvas.append(svg("line",{x1,y1,x2,y2,class:"topology-line "+style}));
      }
      for(const [key,x,y,title,caption,tone=""] of data.nodes){
        const group=svg("g",{"data-node":key,class:"topology-node "+tone});
        const name=svg("text",{x,y:y-1,class:"topology-name"}), detail=svg("text",{x,y:y+15,class:"topology-detail"});
        name.textContent=title;detail.textContent=caption;
        group.append(svg("rect",{x:x-62,y:y-22,width:124,height:44,rx:8}),name,detail);
        canvas.append(group);
      }
      if(data.packet){
        const [from,to,failed]=data.packet;
        const [,x1,y1]=byKey[from], [,x2,y2]=byKey[to];
        const x=(x1+x2)/2,y=(y1+y2)/2;
        const angle=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
        const packet=svg("g",{class:"topology-packet "+(failed?"blocked":""),transform:"translate("+x+" "+y+") rotate("+angle+")","data-from":from,"data-to":to});
        const symbol=svg("path",{d:failed?"M-5 -5l10 10m0 -10l-10 10":"M-6 0H5M1 -4L5 0 1 4"});
        packet.append(svg("circle",{r:10}),symbol);
        canvas.append(packet);
      }
      const block=element("figure",null,"topology-figure");
      block.append(canvas,element("figcaption",data.caption));
      return block;
    }
    if (type==="tree") return tree(data);
    if (type==="flow") {
      const list=element("ol",null,"flow");
      for (const [i,step] of data.entries()) {
        const li=element("li");
        if(i>0){
          const link=svg("svg",{viewBox:"0 0 24 20",class:"arrow "+(step[2]?"moving":""),"aria-hidden":"true"});
          link.append(svg("path",{d:"M12 1v15m-5-5 5 5 5-5"}),svg("circle",{cx:12,cy:3,r:2.5}));
          li.append(link);
        }
        li.append(tile(step));
        list.append(li);
      }
      return list;
    }
    if (type==="tiles" || type==="timeline") {
      const grid=element("div",null,type==="tiles"?"tiles":"tline");
      grid.append(...data.map(tile));
      return grid;
    }
    if (type==="lanes") {
      const grid=element("div",null,"lanes");
      for (const [label,values] of data) {
        const lane=element("div",null,"lane"), strip=element("div",null,"strip");
        for (const item of values) {
          const [name,tone] = typeof item==="string"?[item]:item;
          strip.append(element("span",name,"chip "+(tone||"")));
        }
        lane.append(element("b",label),strip);
        grid.append(lane);
      }
      return grid;
    }
    if (type==="meters") {
      const grid=element("div",null,"lanes");
      for (const [label,value,max,unit] of data) {
        const row=element("div",null,"meter");
        const meter=svg("svg",{viewBox:"0 0 100 10",preserveAspectRatio:"none","aria-hidden":"true"});
        meter.append(svg("rect",{width:Math.max(0,Math.min(100,100*value/max)),height:10,rx:2}));
        row.append(element("b",label+" · "+value+(unit||"")+" / "+max+(unit||"")),meter);
        grid.append(row);
      }
      return grid;
    }
    if (type==="table") {
      const table=element("table",null,"details-table");
      const head=table.createTHead().insertRow();
      data[0].forEach(name=>{
        const th=element("th",name);
        th.scope="col";
        head.append(th);
      });
      const body=table.createTBody();
      data.slice(1).forEach(row=>{
        const tr=body.insertRow();
        row.forEach(value=>tr.insertCell().textContent=value);
      });
      return table;
    }
    if (type==="chart") {
      const [label,values,ceiling] = data;
      const card=element("div",null,"lane");
      const graph=svg("svg",{class:"mini-chart",viewBox:"0 0 240 53",role:"img","aria-label":label+" 최근 값 "+values.join(", ")});
      graph.append(svg("polyline",{points:values.map((v,i)=>(7+i*226/Math.max(1,values.length-1))+","+(47-40*v/ceiling)).join(" ")}));
      card.append(element("b",label+" · "+values.at(-1)),graph);
      return card;
    }
    return element("p",String(data),"kbd");
  }
  const fields={};
  let state,log;
  document.title=model.title+" · Interactive Infra Lab";
  $("title").textContent=model.title;
  $("goal").textContent=model.goal;
  $("visual-title").textContent=model.visual;
  $("scope").textContent=model.scope;
  $("ref").href=model.ref;
  for (const command of model.commands) {
    const option=element("option",command);
    option.value=command;
    $("command").append(option);
  }
  $("probe").onclick=()=>{
    const command=$("command").value;
    $("output").textContent="$ "+command+"\n"+model.probe(state,command);
  };
  model.presets.forEach((preset,i)=>{
    const option=element("option",preset[0]);
    option.value=i;
    $("preset").append(option);
  });
  for(const [key,label,options] of model.fields) {
    const wrapper=element("div"), tag=element("label",label);
    tag.htmlFor="input-"+key;
    const input=element(Array.isArray(options)?"select":"input");
    input.id=tag.htmlFor;
    if (Array.isArray(options)) {
      for(const [value,name] of options) {
        const option=element("option",name);
        option.value=value;
        input.append(option);
      }
    } else {
      input.type=options.type||"number";
      if(options.min!=null) input.min=options.min;
      if(options.max!=null) input.max=options.max;
      if(options.maxLength!=null) input.maxLength=options.maxLength;
      input.required=true;
    }
    fields[key]=input;
    wrapper.append(tag,input);
    $("fields").append(wrapper);
  }
  const preference=matchMedia("(prefers-color-scheme: dark)");
  let themeChoice;
  function theme() {
    const dark=themeChoice??preference.matches;
    document.documentElement.dataset.theme=dark?"dark":"light";
    $("theme").textContent=dark?"라이트 모드":"다크 모드";
  }
  function render() {
    $("visual").replaceChildren(...model.view(state).map(visualize));
    $("output").textContent="현재 상태를 점검하려면 모의 실행을 누르세요.";
    $("count").textContent=log.length;
    $("history").replaceChildren(...log.map(s=>element("li",s)));
  }
  function result([tone,title,body]) {
    $("result").className=tone||"";
    $("result").replaceChildren(element("strong",title),element("p",body));
  }
  function reset() {
    const [,defaults]=$("preset").selectedIndex<0?model.presets[0]:model.presets[$("preset").selectedIndex];
    for(const [key,input] of Object.entries(fields)) input.value=defaults[key];
    state=model.init(defaults);
    log=[];
    result(["","실습 준비",model.goal]);
    render();
  }
  for (const [key,label] of model.actions) {
    const button=element("button",label,$("actions").childElementCount===0?"primary":"");
    button.type="button";
    button.dataset.action=key;
    button.onclick=()=>{
      const values={};
      for(const [id,input] of Object.entries(fields)) {
        if(!input.validity.valid) {
          result(["bad","입력을 확인하세요",input.labels[0].textContent+" 필드에 허용 범위의 값을 입력하세요."]);
          input.focus();
          return;
        }
        values[id]=input.type==="number"?input.valueAsNumber:input.value;
      }
      try {
        const response=model.act(state,key,values);
        state=response.state;
        result(response.msg);
        log=[...log.slice(-19),response.msg[1]+" · "+response.msg[2]];
        render();
      } catch(error) {
        result(["bad","입력을 확인하세요",error.message]);
      }
    };
    $("actions").append(button);
  }
  $("reset").onclick=reset;
  $("preset").onchange=reset;
  $("theme").onclick=()=>{themeChoice=document.documentElement.dataset.theme!=="dark";theme();};
  preference.addEventListener("change",theme);
  theme();
  reset();
})();
