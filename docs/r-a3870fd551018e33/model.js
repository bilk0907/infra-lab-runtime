"use strict";
window.labModel={
 title:"cron 작업 스케줄링",goal:"crontab 시간 표현식을 바꿔 타임라인을 진행하고 실행 환경 문제를 복구합니다.",visual:"분 단위 달력과 작업 결과",
 scope:"월요일 09:00부터 같은 날만 진행하며 5필드 형식 중 분·시는 숫자, 별표, */n을 지원합니다. 일·월·요일 필드는 별표로 제한합니다. 컴퓨터 시각, DST, 긴 작업 겹침을 재현하지 않습니다.",
 ref:"https://man7.org/linux/man-pages/man5/crontab.5.html",commands:["crontab -l","journalctl -u cron -u crond --since today","command -v report-tool"],rel:[5,10],
 presets:[["15분마다 정상 실행",{schedule:"*/15 9 * * *",env:"ok"}],["cron PATH에서 명령 누락",{schedule:"*/10 9 * * *",env:"bad"}]],
 fields:[["schedule","cron 시간식",{type:"text",maxLength:25}],["env","모의 명령",[["ok","/opt/lab/bin/report-tool"],["bad","report-tool (PATH에 없음)"]]]],
 actions:[["tick","1분 전진"],["advance","15분 전진"]],
 init(){return {time:539,events:[]};},
 act(s,action,{schedule,env}){
  const parts=schedule.trim().split(/\s+/);
  if(parts.length!==5||parts.slice(2).some(x=>x!=="*"))throw Error("분 시 * * * 형식으로 입력하세요.");
  function matcher(expr,max){
   if(expr==="*")return ()=>true;
   if(/^\*\/[1-9]\d*$/.test(expr)&&Number(expr.slice(2))<=max+1)return value=>value%Number(expr.slice(2))===0;
   if(/^\d{1,2}$/.test(expr)&&Number(expr)<=max)return value=>value===Number(expr);
   throw Error("분은 0–59, 시는 0–23이며 별표 또는 */n도 사용할 수 있습니다.");
  }
  const matchMin=matcher(parts[0],59),matchHour=matcher(parts[1],23);
  const state=structuredClone(s);let failures=0,hits=0;
  const end=Math.min(1439,s.time+(action==="tick"?1:15));
  if(end===s.time)return {state,msg:["warn","하루 종료","초기화하면 월요일 09:00부터 다시 확인할 수 있습니다."]};
  for(let t=s.time+1;t<=end;t++)if(matchMin(t%60)&&matchHour(Math.floor(t/60))){
    hits++;
    if(env==="bad")failures++;
    state.events.push({t,ok:env==="ok"});
  }
  state.time=end;
  return {state,msg:[failures?"bad":hits?"good":"warn",failures?"작업 실행 실패":hits?"예약 작업 실행":"예약 시각 아님",failures?"예약 시각은 일치하지만 모의 cron PATH에서 실행 파일을 찾지 못했습니다.":hits+"건이 현재 진행 구간에서 실행됐습니다."]};
 },
 view(s){
  const time=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
  return [["text","월요일 · 현재 "+time(s.time)],["timeline",s.events.length?s.events.slice(-10).map(e=>[time(e.t),e.ok?"실행 성공":"파일을 찾을 수 없음",e.ok?"good":"bad"]):[["09:00부터","첫 작업 이벤트 대기","warn"]]]];
 }
};
