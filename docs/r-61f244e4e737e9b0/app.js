"use strict";

const {by,put,svg,box}=Lab;
const model=LinksModel;
let state=model.fresh();
let history=[];
const operations={
  new:"원본 파일 생성",hard:"하드링크 생성",sym:"심볼릭링크 생성",write:"파일 내용 수정",
  rename:"이름 변경",unlink:"파일·링크 삭제",open:"파일 열기",close:"열린 FD 닫기"
};
const clip=(value,n=18)=>[...value].length>n ? [...value].slice(0,n-1).join("")+"…" : value;

function renderDiagram() {
  const drawing=by("diagram");
  drawing.replaceChildren();
  const entries=[...state.entries];
  const objects=[...state.objects.values()];
  const yAt=i=>35+i*51;
  const entriesY=new Map(entries.map(([name],i)=>[name,yAt(i)]));
  const objectY=new Map(objects.map((obj,i)=>[obj.key,yAt(i)]));
  const height=Math.max(112,45+Math.max(entries.length,objects.length)*51+(state.fd ? 44 : 0));
  drawing.setAttribute("viewBox",`0 0 474 ${height}`);
  [["디렉터리 엔트리",77],["inode 메타데이터",235],["내용 또는 경로",393]].forEach(([label,x])=>
    svg(drawing,"text",{class:"fignote",x,y:19},label));
  if(!objects.length) svg(drawing,"text",{class:"figtitle",x:237,y:67},"아직 생성된 객체가 없습니다.");
  function line(x1,y1,x2,y2,tone) { svg(drawing,"path",{class:"figline","data-tone":tone??"",d:`M ${x1} ${y1} L ${x2} ${y2}`}); }
  for(const [path,key] of entries) line(148,entriesY.get(path)+20,164,objectY.get(key)+20);
  for(const item of objects) line(306,objectY.get(item.key)+20,322,objectY.get(item.key)+20,item.type==="symlink" ? "link" : "");
  for(const item of objects.filter(obj=>obj.type==="symlink"&&entriesY.has(obj.content))) {
    const origin=objectY.get(item.key)+29, target=entriesY.get(item.content)+30;
    const lane=Math.max(origin,target)+20;
    svg(drawing,"path",{class:"figline","data-tone":"link",d:`M 465 ${origin} H 470 V ${lane} H 3 V ${target} H 7`});
  }
  if(state.fd) {
    const fdY=height-43;
    line(146,fdY+18,164,objectY.get(state.fd)+23,"link");
    box(drawing,7,fdY,140,"열린 FD 3","경로 없이 참조 가능","hold");
  }
  for(const [path,key] of entries) {
    const item=state.objects.get(key);
    const {name}=model.parse(path);
    box(drawing,7,entriesY.get(path),141,clip(name,16),"FS-"+item.disk.toUpperCase()+" · 이름");
  }
  for(const item of objects) {
    const y=objectY.get(item.key);
    const target=item.type==="symlink" ? model.targetState(state,item.content) : null;
    const tone=target==="깨짐"||target==="순환" ? "bad" : item.links===0 ? "hold" : "";
    box(drawing,164,y,142,"inode "+item.ino,`FS-${item.disk.toUpperCase()} · Links ${item.links}`,tone);
    box(drawing,322,y,145,item.type==="file" ? "Data Block" : "심볼릭 경로",
      item.type==="file" ? clip(item.content||"(빈 파일)",18) : clip(item.content,18),tone);
  }
}
function renderEntries() {
  const list=by("entries");
  list.replaceChildren();
  if(!state.entries.size) {
    Lab.records("entries",[],"/fs-a 및 /fs-b에 파일 이름이 없습니다.");
  }
  for(const [path,key] of state.entries) {
    const item=state.objects.get(key);
    const row=document.createElement("li");
    const button=document.createElement("button");
    button.textContent=path;
    button.className="entry-pick";
    button.addEventListener("click",()=>{by("src").value=path;});
    const status=document.createElement("small");
    status.textContent=model.describe(item)+(item.type==="file" ? " · 내용: "+item.content
      : ` · 대상 ${item.content} · ${model.targetState(state,item.content)}`);
    row.append(button,status);list.append(row);
  }
  put("fd",state.fd ? "열린 FD 3 · "+model.describe(state.objects.get(state.fd)) : "열린 파일 참조 없음");
}
function render() {
  renderDiagram();renderEntries();
  Lab.records("terminal",history.slice(0,16),"아직 실행한 명령이 없습니다.");
}
function options() {
  const op=by("operation").value;
  by("src-field").hidden=op==="close";
  by("dst-field").hidden=!["hard","sym","rename"].includes(op);
  by("content-field").hidden=!["new","write"].includes(op);
  put("src-label",op==="sym" ? "대상 경로" : "파일 경로");
}
function operation(op,input) {
  try {
    const result=model.act(state,op,input);
    history.unshift({title:result.command,body:result.message,tone:"ok"});
    Lab.status(operations[op]+" 완료",result.message,"ok");
  } catch(error) {
    history.unshift({title:operations[op]+" 실패",body:error.message,tone:"fail"});
    Lab.status("실행 실패",error.message,"fail");
  }
  render();Lab.flash("diagram");
}
function reset() {
  state=model.fresh();history=[];
  by("operation").value="new";by("src").value="/fs-a/original.txt";
  by("dst").value="/fs-a/hard.txt";by("content").value="Linux 링크 실습";
  Lab.status("실행 준비","원본 파일을 생성하거나 예제 원본과 링크를 만드세요.");
  options();render();
}
function example() {
  if(state.entries.size||state.fd) {
    Lab.status("예제는 빈 상태에서 시작","현재 실습이 남아 있습니다. 예제를 새로 만들려면 초기화를 누르세요.","warn");
    return;
  }
  operation("new",{src:"/fs-a/original.txt",content:"Linux 링크 실습"});
  operation("hard",{src:"/fs-a/original.txt",dst:"/fs-a/hard.txt"});
  operation("sym",{src:"/fs-a/original.txt",dst:"/fs-b/shortcut.txt"});
}
by("operation").addEventListener("change",options);
by("run").addEventListener("click",()=>operation(by("operation").value,
  {src:by("src").value,dst:by("dst").value,content:by("content").value}));
by("example").addEventListener("click",example);
by("reset").addEventListener("click",reset);
Lab.theme();reset();
