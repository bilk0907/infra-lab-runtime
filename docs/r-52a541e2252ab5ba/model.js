"use strict";
window.labModel={
 title:"로그 관리 · Logrotate",goal:"파일 이름과 열린 FD가 가리키는 inode를 비교하며 회전·압축·보존과 재열기를 실습합니다.",visual:"로그 파일과 열린 파일 디스크립터",
 scope:"로그 줄 수 기준의 간략한 size 조건과 1–3개 보존을 사용합니다. 압축 모드는 delaycompress를 사용합니다. rename+create의 postrotate를 재열기 버튼으로 대체합니다. copytruncate의 복사·truncate 사이에 쓰인 한 줄의 손실은 예시입니다.",
 ref:"https://man7.org/linux/man-pages/man8/logrotate.8.html",commands:["ls -li /var/log/lab/","lsof -a -p PID +L1","logrotate -d /etc/logrotate.conf"],rel:[4,10,11],
 presets:[["rename + create · 재열기 필요",{mode:"rename",zip:"yes",keep:"2",size:"2"}],["copytruncate · 경합 창",{mode:"copy",zip:"no",keep:"2",size:"2"}]],
 fields:[["mode","회전 방식",[["rename","rename + create"],["copy","copytruncate"]]],["zip","압축",[["yes","delaycompress"],["no","압축 안 함"]]],["keep","보존 회전 수",[["1","1개"],["2","2개"],["3","3개"]]],["size","자동 회전 조건",[["1","1줄 이상"],["2","2줄 이상"],["3","3줄 이상"]]]],
 actions:[["write","로그 한 줄 기록"],["rotate","강제 회전"],["policy","조건에 따라 회전"],["open","작성 프로세스 재열기"]],
 init(){return {active:1,fd:1,next:2,lines:{1:0},history:[],lost:0};},
 act(s,action,{mode,zip,keep,size}){
  const state=structuredClone(s), out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="write"){
   state.lines[state.fd]++;
   return state.fd===state.active?out("good","현재 로그에 기록","열린 FD와 app.log가 같은 inode를 가리킵니다."):out("warn","기존 inode에 계속 기록","작성 프로세스가 새 app.log를 열기 전입니다.");
  }
  if(action==="open"){
   state.fd=state.active;this.clean(state);
   return out("good","새 app.log 재열기","작성 프로세스의 FD가 현재 파일을 가리킵니다.");
  }
  if(action==="policy"&&state.lines[state.active]<Number(size))return out("warn","회전 조건 미충족","현재 로그가 설정한 줄 수보다 작아 회전을 건너뜁니다.");
  if(mode==="copy"){
   const old=state.next++;state.lines[old]=state.lines[state.active];
   state.history.unshift({id:old,gzip:false});state.lines[state.active]=0;state.lost++;
  } else {
   state.history.unshift({id:state.active,gzip:false});
   state.active=state.next++;state.lines[state.active]=0;
  }
  state.history=state.history.slice(0,Number(keep));
  if(zip==="yes")for(let i=1;i<state.history.length;i++){
   const archive=state.history[i];
   if(archive.gzip)continue;
   const id=state.next++;state.lines[id]=state.lines[archive.id];state.history[i]={id,gzip:true};
  }
  this.clean(state);
  return mode==="copy"?out("warn","복사 후 truncate","현재 파일의 inode를 유지합니다. 복사와 truncate 사이에 기록한 1줄은 모형에서 유실됩니다."):out("warn","이름 이동 및 새 파일 생성","재열기 전에는 FD가 이전 inode를 계속 사용합니다.");
 },
 clean(s){const keep=new Set([s.fd,s.active,...s.history.map(x=>x.id)]);for(const id of Object.keys(s.lines).map(Number))if(!keep.has(id))delete s.lines[id];},
 view(s){
  const onDisk=[s.active,...s.history.map(x=>x.id)];
  return [["tiles",[["작성 프로세스 FD","→ inode "+s.fd,onDisk.includes(s.fd)?s.fd===s.active?"good":"warn":"bad"],["회전 경합 유실",s.lost+"줄"]]],["table",[["이름","inode","로그 줄 수"],["app.log",s.active,s.lines[s.active]],...s.history.map((e,i)=>["app.log."+(i+1)+(e.gzip?".gz":""),e.id,s.lines[e.id]]),...(!onDisk.includes(s.fd)?[["(unlink됨·FD 유지)",s.fd,s.lines[s.fd]]]:[])]]];
 }
};
