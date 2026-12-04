"use strict";

const {by,put,svg,box}=Lab;
const model=SpecialModel;
let result=null, example="bob.txt", created=null, createdCount=0, history=[], scenario="";
const ordinary=Lab.permissions("ordinary","허용",changed);
const flags=[["suid",0o4000],["sgid",0o2000],["sticky",0o1000]];
const fields=["kind","owner","group","actor","child-owner",...flags.map(f=>f[0])];

function configuration() {
  const mode=ordinary.get()|flags.reduce((n,[id,flag]) => by(id).checked ? n|flag : n,0);
  return {kind:by("kind").value,owner:by("owner").value,actor:by("actor").value,
    group:Number(by("group").value),childOwner:by("child-owner").value,mode};
}
function paint(c) {
  const s=by("diagram");s.replaceChildren();
  const who=model.users[c.actor];
  const tone=result ? result.ok ? "good" : "bad" : "";
  s.setAttribute("viewBox",c.kind==="dir" && created ? "0 0 402 134" : "0 0 402 112");
  if (c.kind==="dir") {
    put("diagram-heading","디렉터리와 엔트리");
    svg(s,"path",{d:"M 124 57 H 141 M 259 57 L 274 42",class:"figline","data-tone":tone});
    box(s,6,37,118,c.actor,`UID ${who.uid} / GID ${who.gid}`);
    box(s,141,37,118,"공용 디렉터리",`GID ${c.group} · ${Perm.octal(c.mode)}`,tone);
    box(s,274,22,121,example || "삭제됨",example ? "소유자 "+c.childOwner : "엔트리 없음",tone);
    if(created) {
      svg(s,"path",{d:"M 259 58 L 274 99",class:"figline","data-tone":"good"});
      box(s,274,79,121,created.name,"GID "+created.group+" · 0644","good");
    }
  } else {
    put("diagram-heading","실제 ID와 유효 ID");
    const after=result?.after;
    svg(s,"path",{d:"M 145 57 H 252",class:"figline","data-tone":tone});
    box(s,8,37,136,"실제 UID · GID",who.uid+" · "+who.gid);
    box(s,253,37,140,"실행 후 유효 ID",after ? after.uid+" · "+after.gid : "—",tone);
    svg(s,"text",{class:"fignote",x:200,y:46},c.kind==="binary" ? "execve" : "데이터 파일");
  }
}
function render() {
  const c=configuration();
  const directory=c.kind==="dir";
  for(const id of ["child-field","create","delete","rename","restore"]) by(id).hidden=!directory;
  by("execute").hidden=directory;
  by("delete").disabled=by("rename").disabled=example===null;
  put("octal",Perm.octal(c.mode));put("symbol",Perm.symbolic(c.mode,directory ? "d" : "-"));
  const who=model.users[c.actor];
  put("actor-note",`UID ${who.uid} · 기본 GID ${who.gid} · 그룹 ${who.groups.join(", ")}`);
  if(result) Lab.status(result.ok ? "허용" : "거부",result.reason,result.ok ? "ok" : "fail");
  else Lab.status("실행 준비","권한 비트와 사용자를 바꿔 결과를 비교하세요.");
  paint(c);
  Lab.records("log",result?.trace.map((title,i)=>({title:`${i+1}. ${title}`}))??[],"아직 실행한 조작이 없습니다.");
  Lab.records("terminal",history.slice(0,14),"조작 버튼을 눌러 모의 명령 결과를 확인합니다.");
}
function changed() {
  result=null;
  if (by("owner").value!=="root"||by("kind").value!=="binary") scenario="";
  render();
}
function operate(action) {
  const c=configuration();
  let command;
  let output;
  if (action==="execute") {
    command=scenario==="passwd" ? "passwd" : "./demo-bin";
    result=model.execute(c);
    output=result.ok ? `UID ${result.before.uid} → 유효 UID ${result.after.uid} · GID ${result.before.gid} → 유효 GID ${result.after.gid}` : result.reason;
  } else if (action==="create") {
    const name="new-"+(createdCount+1)+".txt";
    command="touch /shared/"+name;
    result=model.create(c);
    if(result.ok) { created={...result,name};createdCount++; }
    output=result.reason;
  } else {
    if(!example) return;
    command=action==="delete" ? "rm /shared/"+example : "mv /shared/"+example+" /shared/renamed.txt";
    result=model.remove(c);
    if(result.ok) example=action==="delete" ? null : "renamed.txt";
    output=result.reason;
  }
  history.unshift({title:"$ "+command,body:output,tone:result.ok ? "ok" : "fail"});
  render(); Lab.flash("diagram");
}
function reset(type="binary") {
  scenario=type;
  by("kind").value=["team","public"].includes(type) ? "dir" : "binary";
  by("owner").value=type==="passwd" ? "root" : "alice";
  by("group").value=type==="passwd" ? "0" : "2000";
  by("actor").value=type==="public" ? "carol" : "bob";
  by("child-owner").value="bob";
  ordinary.set(type==="team" ? 0o770 : type==="public" ? 0o777 : 0o755);
  by("suid").checked=type==="passwd";
  by("sgid").checked=type==="team";
  by("sticky").checked=false;
  example="bob.txt";created=null;createdCount=0;result=null;history=[];
  render();
}
for(const id of fields) by(id).addEventListener("change",changed);
for(const id of ["execute","create","delete","rename"]) by(id).addEventListener("click",()=>operate(id));
by("restore").addEventListener("click",()=>{example="bob.txt";result=null;render();});
by("reset").addEventListener("click",()=>reset());
for(const b of document.querySelectorAll("[data-case]")) b.addEventListener("click",()=>reset(b.dataset.case));
Lab.theme();reset();
