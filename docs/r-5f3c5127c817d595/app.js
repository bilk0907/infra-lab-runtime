"use strict";

const {by,put} = Lab;
const model = VlanModel;
const points = {
  a:{x:60,y:45,name:"Client A"},b:{x:60,y:147,name:"Client B"},
  sw0:{x:156,y:96,name:"Switch 1"},sw1:{x:258,y:96,name:"Switch 2"},
  c:{x:354,y:45,name:"Client C"},d:{x:354,y:147,name:"Client D"}
};
const map = Lab.diagram(points,[["a","sw0"],["b","sw0"],["sw0","sw1"],["sw1","c"],["sw1","d"]],414,186,82);
let log = [];
const vlanOptions = '<option value="10">VLAN 10</option><option value="20">VLAN 20</option>';

by("access-ports").innerHTML = model.hosts.map(id => `<label>Client ${id.toUpperCase()} · Access<select id="vlan-${id}">${vlanOptions}</select></label>`).join("");
by("uplinks").innerHTML = [0,1].map(i => `<div class="uplink"><label for="mode-${i}"><b>SW${i+1} 연결 포트</b></label>
<select id="mode-${i}"><option value="trunk">Trunk</option><option value="access">Access</option></select>
<div id="allow-${i}"><p class="hint">Allowed VLAN</p>
<label class="check"><input id="allow-${i}-10" type="checkbox" checked> VLAN 10</label>
<label class="check"><input id="allow-${i}-20" type="checkbox" checked> VLAN 20</label>
</div><label id="pvid-field-${i}" class="hint" hidden>Access VLAN<select id="pvid-${i}">${vlanOptions}</select></label></div>`).join("");

function settings() {
  return {
    source:by("source").value,target:by("target").value,link:by("link").checked,
    vlans:Object.fromEntries(model.hosts.map(id => [id,Number(by("vlan-"+id).value)])),
    uplinks:[0,1].map(i => ({mode:by("mode-"+i).value,vlan:Number(by("pvid-"+i).value),
      allowed:[10,20].filter(vlan => by("allow-"+i+"-"+vlan).checked)}))
  };
}
function paintSettings() {
  const c = settings();
  for (const id of model.hosts) put("note-"+id,"VLAN "+c.vlans[id]);
  c.uplinks.forEach((uplink,i) => {
    by("allow-"+i).hidden = uplink.mode !== "trunk";
    by("pvid-field-"+i).hidden = uplink.mode !== "access";
    put("note-sw"+i,uplink.mode === "trunk" ? "Trunk "+(uplink.allowed.join(" / ") || "없음") : "Access "+uplink.vlan);
  });
  map.edge("sw0","sw1").dataset.off = !c.link;
}
function clear() {
  log = [];
  map.clear();
  paintSettings();
  put("count","준비"); put("current-vlan","—"); put("segment","—");
  by("tag").hidden = true;
  put("frame-note","프레임을 보내면 구간별 태그 상태를 확인할 수 있습니다.");
  Lab.status("전송 준비","기본 A → C는 VLAN 10을 두 스위치 사이로 전달합니다.");
  Lab.records("log",log,"송신·수신 포트의 처리 결과가 표시됩니다.");
}
function display(stage,count) {
  map.show(stage);
  put("count",count+"단계");
  put("current-vlan","VLAN "+stage.vlan);
  put("segment",stage.from ? points[stage.from].name+" → "+points[stage.at].name : points[stage.at].name);
  by("tag").hidden = stage.tag === null;
  if (stage.tag !== null) put("tag","802.1Q · VLAN "+stage.tag);
  put("frame-note",stage.tag === null ? "태그 없음 · Untagged" : "태그 포함 · Tagged");
  Lab.status(stage.title,stage.body,stage.tone);
  log.unshift({title:count+"단계 · "+stage.title,body:stage.body,tone:stage.tone});
  Lab.records("log",log);
}
const player = Lab.player({begin:() => model.simulate(settings()),show:display,clear,lock:locked => {
  by("targets").disabled = locked; by("ports").disabled = locked;
}});
function defaults() {
  by("source").value = "a"; by("target").value = "c"; by("link").checked = true;
  model.hosts.forEach((id,i) => { by("vlan-"+id).value = i % 2 === 0 ? "10" : "20"; });
  for (const i of [0,1]) {
    by("mode-"+i).value = "trunk"; by("pvid-"+i).value = "10";
    for (const v of [10,20]) by("allow-"+i+"-"+v).checked = true;
  }
  player.reset();
}
by("targets").addEventListener("change",player.reset);
by("ports").addEventListener("change",player.reset);
by("reset").addEventListener("click",defaults);
Lab.theme(); defaults();
