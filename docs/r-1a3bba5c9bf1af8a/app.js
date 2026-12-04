"use strict";

const {by,put,svg} = Lab;
let objects = [];
let events = [];
let number = 0;
const pickMask = Lab.permissions("mask-bits","제거",() => updateMask());

function updateMask() {
  events.unshift({title:"$ umask "+Perm.octal(pickMask.get()),body:"다음 생성부터 적용합니다."});
  render();
}
function diagram(request,mask) {
  const drawing = by("diagram");
  drawing.replaceChildren();
  if (request === null) return;
  const result = UmaskModel.createMode(request,mask);
  const rows = [["요청",request],["umask",mask],["~umask",~mask & Perm.MASK],["AND 결과",result]];
  ["Owner","Group","Other"].forEach((name,g) => svg(drawing,"text",{class:"fignote",x:122+g*99,y:17},name));
  for(const [r,[label,n]] of rows.entries()) {
    const value = Perm.binary(n).replaceAll(" ","");
    const y = 24+r*29;
    svg(drawing,"text",{class:"fignote",x:42,y:y+16},label);
    for (let bit=0;bit<9;bit++) {
      const x=82+bit*29+Math.floor(bit/3)*11;
      const tone = r===1 && value[bit]==="1" ? "bad" : r===3 && value[bit]==="1" ? "good" : "";
      svg(drawing,"rect",{class:"figbox",x,y,width:24,height:23,rx:3,"data-tone":tone});
      svg(drawing,"text",{class:"figtitle",x:x+12,y:y+16},value[bit]);
    }
  }
}
function render() {
  const mask = pickMask.get();
  put("mask-octal",Perm.octal(mask)); put("mask-binary",Perm.binary(mask));
  const inputs = {};
  let errorMessage = "";
  for (const [kind,label] of [["file","일반 파일"],["dir","디렉터리"]]) {
    const field=by(kind+"-mode");
    field.removeAttribute("aria-invalid");
    try { inputs[kind]=Perm.parse(field.value); }
    catch (error) { inputs[kind]=null;field.setAttribute("aria-invalid","true");errorMessage ||= label+" · "+error.message; }
    const mode = inputs[kind]===null ? null : UmaskModel.createMode(inputs[kind],mask);
    put(kind+"-result",mode===null ? "—" : Perm.octal(mode));
    put(kind+"-symbol",mode===null ? "입력 확인" : Perm.symbolic(mode,kind==="dir" ? "d" : "-"));
  }
  by("error").hidden=!errorMessage; put("error",errorMessage);
  const shown=by("diagram-kind").value;
  diagram(inputs[shown],mask);
  if (errorMessage) Lab.status("요청 모드 확인",errorMessage,"fail");
  else Lab.status("다음 생성에 적용",`umask ${Perm.octal(mask)} · 기존에 생성된 객체 ${objects.length}개의 모드는 유지됩니다.`);
  Lab.records("objects",[...objects].reverse().map(o=>({title:o.name+" · "+Perm.octal(o.mode)+" · "+o.symbol,body:`요청 ${Perm.octal(o.request)} · 생성 당시 umask ${Perm.octal(o.mask)}`})), "아직 생성된 객체가 없습니다.");
  Lab.records("terminal",events.slice(0,18),"버튼을 눌러 명령 출력을 확인합니다.");
  return inputs;
}
function create(kind) {
  by("diagram-kind").value=kind;
  const request=render()[kind];
  if(request===null) return;
  const item=UmaskModel.make(kind,++number,request,pickMask.get());
  const usual=kind==="file" ? request===0o666 : request===0o777;
  const command=usual ? (kind==="file" ? "touch " : "mkdir ")+item.name
    : kind==="file" ? `open("${item.name}", O_CREAT, ${Perm.octal(request)})`
      : `mkdir("${item.name}", ${Perm.octal(request)})`;
  objects.push(item);
  events.unshift({title:(usual ? "$ " : "모의 호출 ") + command,body:item.symbol+" · "+Perm.octal(item.mode),tone:"ok"});
  render();
  Lab.status("생성 완료",item.name+" · "+item.symbol+" · "+Perm.octal(item.mode),"ok");
  Lab.flash("objects");
}
function reset() {
  pickMask.set(0o022);
  by("file-mode").value="0666";by("dir-mode").value="0777";by("diagram-kind").value="file";
  objects=[];events=[{title:"$ umask",body:"0022"}];number=0;
  render();
}
for (const field of ["file-mode","dir-mode"]) by(field).addEventListener("input",render);
by("diagram-kind").addEventListener("change",render);
for (const button of document.querySelectorAll("[data-mask]")) button.addEventListener("click",() => {pickMask.set(Perm.parse(button.dataset.mask));updateMask();});
by("make-file").addEventListener("click",()=>create("file"));
by("make-dir").addEventListener("click",()=>create("dir"));
by("reset").addEventListener("click",reset);
Lab.theme();reset();
