"use strict";
const samples={
 cpu:{title:"CPU 포화",metric:[96,0.3,10,3,15],cause:"실행 대기와 CPU 사용률이 함께 높습니다. CPU 소비 작업의 점유율을 확인하세요.",fix:"cpu"},
 memory:{title:"메모리 압박",metric:[43,17,20,56,17],cause:"메모리 PSI와 Swap 입출력이 상승했습니다. 과도하게 할당하는 작업을 찾으세요.",fix:"memory"},
 disk:{title:"스토리지 병목",metric:[35,1.1,950,2,19],cause:"스토리지 응답 시간이 높습니다. 느린 장치와 I/O 요청을 구분하세요.",fix:"disk"},
 net:{title:"네트워크 경로 지연",metric:[25,0.3,11,2,320],cause:"로컬 자원 지표는 평소와 가깝고 서비스 RTT가 상승했습니다. 네트워크 경로를 확인하세요.",fix:"net"}
};
window.labModel={
 title:"시스템 리소스 장애 분석",goal:"모의 대시보드로 CPU·메모리·디스크·네트워크 장애를 좁히고 대응 전후의 지표를 비교합니다.",visual:"최근 샘플과 서비스 상태",
 scope:"재현 가능한 가상 샘플을 사용합니다. 지표 조합은 비교용 예시이며 정상 임계값을 일반화하지 않습니다. 네트워크 RTT에는 원격 경로가 포함됩니다. 실제 시스템에서 명령 실행 또는 변경은 하지 않습니다.",
 ref:"https://docs.kernel.org/accounting/psi.html",commands:["vmstat 1","cat /proc/pressure/memory","iostat -xz 1","ss -ti"],rel:[5,6,15],
 presets:[["CPU 집중 작업",{incident:"cpu",guess:"disk"}],["페이지 회수 지연",{incident:"memory",guess:"memory"}],["스토리지 지연",{incident:"disk",guess:"disk"}],["외부 경로 지연",{incident:"net",guess:"net"}]],
 fields:[["guess","진단 및 대응 선택",[["cpu","CPU · 과도한 작업 제한"],["memory","메모리 · 압박 작업 해제"],["disk","디스크 · 과도한 I/O 완화"],["net","네트워크 · 경로 정상화"]]]],
 actions:[["sample","지표 샘플 추가"],["diagnose","진단 검증"],["fix","선택한 대응 적용"]],
 init(v){return {incident:v.incident,history:[[21,.2,8,0,14],[24,.3,11,1,15]],recovered:false};},
 act(s,action,{guess}){
  const state=structuredClone(s), incident=samples[s.incident];
  const sample=()=>{
   const variation=s.history.length%2===0?0:1;
   state.history.push((state.recovered?[23,.3,10,1,15]:incident.metric).map((v,i)=>v+variation*(i===1?.1:1)));
   state.history=state.history.slice(-9);
  };
  if(action==="sample"){sample();return {state,msg:[state.recovered?"good":"warn","지표 샘플 기록","대시보드의 마지막 샘플에서 동시에 변한 지표를 확인하세요."]};}
  if(action==="diagnose")return {state,msg:[guess===s.incident?"good":"bad",guess===s.incident?"진단 일치":"진단 불일치",guess===s.incident?incident.cause:"다른 지표를 함께 비교한 뒤 병목을 다시 선택하세요."]};
  if(guess!==s.incident){sample();return {state,msg:["bad","대응 후에도 장애 지속","원인과 다른 자원을 조정했습니다. 지표를 다시 비교하세요."]};}
  state.recovered=true;sample();return {state,msg:["good","서비스 지표 회복",incident.title+"에 알맞은 대응 후 새 샘플이 정상 범위로 돌아왔습니다."]};
 },
 view(s){
  const labels=["CPU 사용률 (%)","메모리 PSI (%)","디스크 대기 (ms)","Swap I/O (MiB/s)","서비스 RTT (ms)"];
  return [["tiles",[[s.recovered?"서비스 회복":"서비스 관측 중",s.history.length+"개 샘플",s.recovered?"good":"warn"]]],...labels.map((label,i)=>["chart",[label,s.history.map(row=>row[i]),[100,20,1000,70,400][i]]])];
 }
};
