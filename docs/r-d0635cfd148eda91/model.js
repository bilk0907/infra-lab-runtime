"use strict";
window.labModel={
 title:"프로세스 관리",goal:"프로세스 트리에서 STOP·CONT·TERM과 좀비 수거를 직접 확인합니다.",visual:"PID · PPID 프로세스 트리",
 scope:"시그널 대상은 같은 사용자라고 가정합니다. 셸은 작업 중인 자식의 부모이며 wait로 종료 상태를 수거합니다. 커널 선점, 시그널 핸들러와 고아 재부모화는 생략합니다.",
 ref:"https://man7.org/linux/man-pages/man2/wait.2.html",commands:["ps -eo pid,ppid,stat,comm --forest","ps -o pid,ppid,stat -p PID"],rel:[6,10],
 presets:[["워커 실행 중",{target:"301"}],["워커 종료 · 미수거",{target:"301",zombie:true}]],
 fields:[["target","워커 선택",[["301","PID 301 · worker A"],["302","PID 302 · worker B"],["303","PID 303 · 추가 워커"],["304","PID 304 · 추가 워커"],["305","PID 305 · 추가 워커"]]]],
 actions:[["stop","STOP 보내기"],["resume","CONT 보내기"],["term","TERM 보내기"],["wait","부모의 wait()"],["spawn","새 워커 시작"]],
 init(v){return {jobs:{301:v.zombie?"Z":"R",302:"S"},next:303};},
 act(previous,action,v){
  const state=structuredClone(previous), pid=Number(v.target), current=state.jobs[pid];
  function done(tone,title,body){return {state,msg:[tone,title,body]};}
  if(action==="spawn"){if(state.next>305)return done("warn","실습 PID 한도","초기화하면 추가 워커를 다시 만들 수 있습니다.");state.jobs[state.next++]="R";return done("good","워커 생성","새 PID가 셸 아래에 추가됐습니다.");}
  if(action==="wait"){const dead=Object.keys(state.jobs).filter(k=>state.jobs[k]==="Z");dead.forEach(k=>delete state.jobs[k]);return dead.length?done("good","종료 상태 수거","부모가 종료 상태를 읽어 좀비를 제거했습니다."):done("warn","수거할 좀비 없음","이 예제의 wait 버튼은 종료한 자식만 수거합니다.");}
  if(!current||current==="Z")return done("bad","실행 중인 대상 없음","좀비는 이미 종료된 프로세스입니다. 부모가 wait()로 수거해야 합니다.");
  if(action==="stop"){state.jobs[pid]="T";return done("warn","프로세스 정지","PID "+pid+"가 T 상태로 바뀌었습니다.");}
  if(action==="resume"){if(current!=="T")return done("warn","정지 상태 아님","현재 프로세스는 이미 실행 또는 대기 중입니다.");state.jobs[pid]="R";return done("good","프로세스 재개","다시 실행할 수 있는 상태가 됐습니다.");}
  if(current==="T")return done("warn","TERM 처리 대기","정지 상태에서는 일반 TERM 처리를 모델링하지 않습니다. 먼저 CONT를 보내세요.");
  state.jobs[pid]="Z";return done("warn","종료 · 좀비","프로세스 실행이 끝났고 종료 상태는 부모가 읽을 때까지 남습니다.");
 },
 view(s){const labels={R:"R · 실행 가능",S:"S · 인터럽트 가능한 대기",T:"T · 정지",Z:"Z · 좀비"};return [["tree",[["PID 1 · init","시스템 시작 프로세스","",[["PID 210 · shell","PPID 1","",Object.entries(s.jobs).map(([p,status])=>["PID "+p+" · worker","PPID 210 · "+labels[status],status==="Z"?"bad":status==="T"?"warn":"good"] )]]]]]];}
};
