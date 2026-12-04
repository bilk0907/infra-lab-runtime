"use strict";

const {by,put} = Lab;
const model = NatModel;
const table = new Map();
let log = [];
const points = {
  c0:{x:63,y:36,name:"Client 1"},c1:{x:63,y:100,name:"Client 2"},c2:{x:63,y:164,name:"Client 3"},
  nat:{x:207,y:100,name:"NAT Router"},outside:{x:350,y:100,name:"외부 Server"}
};
const map = Lab.diagram(points,[["c0","nat"],["c1","nat"],["c2","nat"],["nat","outside"]],413,200,112);
model.clients.forEach((ip,i) => put("note-c"+i,ip));
put("note-outside",model.external);

function tableView() {
  Lab.records("bindings",[...table.values()].reverse().map(item => ({
    title:item.mode.toUpperCase() + " · Client " + (item.client+1),
    body:model.format(item.before) + "  ⇢  " + model.format(item.after)
  })),"현재 등록된 매핑이 없습니다.");
  by("table-clear").disabled = table.size === 0;
}
function clear() {
  log = [];
  map.clear();
  put("count","준비");
  put("before","—");
  put("after","—");
  put("before-label","변환 전");
  put("after-label","변환 후");
  Lab.status("전송 준비","변환 방식을 선택하고 패킷을 한 단계씩 따라가 보세요.");
  Lab.records("log",log,"아직 전송한 패킷이 없습니다.");
  tableView();
}
function display(stage,count) {
  map.show(stage);
  put("count",count+"단계");
  put("before-label",stage.leg === "back" ? "응답 · 역변환 전" : "요청 · 변환 전");
  put("after-label",stage.leg === "back" ? "응답 · 역변환 후" : "요청 · 변환 후");
  put("before",model.format(stage.before));
  put("after",model.format(stage.after));
  Lab.status(stage.title,stage.body,stage.tone);
  log.unshift({title:count+"단계 · "+stage.title,body:stage.body,tone:stage.tone});
  Lab.records("log",log);
  tableView();
}
function begin() {
  const mode = by("mode").value;
  const result = {mode,client:by("client").value,enabled:by("enabled").checked};
  by("error").hidden = true;
  if (mode === "dnat") {
    const fields = [["request-port","requestPort","외부 요청 포트"],["public-port","publicPort","공인 포트"],["internal-port","internalPort","내부 포트"]];
    for (const [id,key,name] of fields) {
      const field = by(id);
      field.removeAttribute("aria-invalid");
      try { result[key] = model.port(field.value); }
      catch (error) {
        put("error",name+" · "+error.message);
        by("error").hidden = false;
        field.setAttribute("aria-invalid","true");
        field.focus();
        return null;
      }
    }
  }
  return model.simulate(result,table);
}
const player = Lab.player({begin,show:display,clear,lock:locked => {
  by("settings").disabled = locked; by("forwarding").disabled = locked;
}});
function tune() {
  const mode = by("mode").value;
  by("forwarding").hidden = mode !== "dnat";
  const all = by("client").querySelector('[value="all"]');
  all.disabled = mode === "dnat";
  if (all.disabled && by("client").value === "all") by("client").value = "0";
  put("note-nat",mode === "snat" ? "198.51.100.10–12" : "198.51.100.10");
  put("name-outside",mode === "dnat" ? "외부 요청자" : "외부 Server");
  put("mode-note",{
    snat:"Client별 공인 IP를 사용하며 출발지 포트는 유지합니다.",
    pat:"세 Client가 한 공인 IP를 공유하고 변환된 출발지 포트로 구분됩니다.",
    dnat:"공인 목적지 포트를 내부 IP와 서비스 포트로 바꿉니다. 내부 서비스는 TCP 80입니다."
  }[mode]);
  by("error").hidden = true;
}
by("settings").addEventListener("change",() => { table.clear(); player.reset(); tune(); });
by("forwarding").addEventListener("change",() => { table.clear(); player.reset(); by("error").hidden = true; });
by("table-clear").addEventListener("click",() => { table.clear(); tableView(); });
by("reset").addEventListener("click",() => {
  by("mode").value = "pat"; by("client").value = "0"; by("enabled").checked = true;
  by("request-port").value = "8080"; by("public-port").value = "8080"; by("internal-port").value = "80";
  table.clear(); player.reset(); tune();
});
Lab.theme(); tune(); clear();
