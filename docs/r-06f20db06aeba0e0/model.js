"use strict";
const actions=[["request","관리 요청 검사"],["api","API 백엔드 변경"],["mq","메시지 큐 멤버 변경"],["db","DB 멤버 변경"],["vip","API VIP 연결 ON/OFF"],["recover","제어 평면 복구"]];
window.labModel={
 title:"Control Plane HA",goal:"VIP·API·메시지 큐·DB 장애가 관리 기능에 미치는 영향과 기존 게스트의 관측 상태를 비교합니다.",visual:"제어 평면 투표 상태와 게스트 데이터 평면",
 scope:"API 접근 지점의 가상 VIP, 3노드 RabbitMQ quorum queue와 3노드 DB 다수 쿼럼을 가정합니다. 이 모델의 VM 생성은 두 쿼럼이 모두 필요합니다. 브로커 큐 유형·Galera 실제 동작, 멤버 강제 부트스트랩과 서비스별 읽기 API 차이는 생략합니다. 데이터 평면의 네트워크·디스크·Compute는 정상입니다. API VIP 연결 ON/OFF는 클라이언트의 VIP 도달 여부만 바꿉니다. VIP 소유자 이동과 자동 절체 절차는 모의 범위에서 생략합니다.",
 ref:"https://docs.openstack.org/ha-guide/",commands:["openstack compute service list","rabbitmq-diagnostics cluster_status",'rabbitmq-queues quorum_status --vhost "/" demo-compute',"SHOW STATUS LIKE 'wsrep_cluster_status';"],rel:[1,7,8],
 presets:[["모든 멤버 정상",{mode:"down",node:"0"}],["API 백엔드 일부 다운",{mode:"down",node:"1",apifail:0}],["DB 쿼럼 경계",{mode:"down",node:"1",dbfail:0}]],
 fields:[["node","멤버 위치",[["0","멤버 A"],["1","멤버 B"],["2","멤버 C"]]],["mode","멤버 조작",[["down","해당 멤버 DOWN"],["up","해당 멤버 UP"]]]],
 actions,
 init(v){const nodes=()=>[true,true,true];const state={api:nodes(),mq:nodes(),db:nodes(),vip:true,last:"대기"};if(v.apifail!=null)state.api[v.apifail]=false;if(v.dbfail!=null)state.db[v.dbfail]=false;return state;},
 phase(s){if(!s.vip||!s.api.some(Boolean))return ["API 연결 실패",!s.vip?"클라이언트의 API VIP 연결이 OFF입니다.":"가용 API 백엔드가 없습니다."];
  if(s.db.filter(Boolean).length<2)return ["DB 쿼럼 부족","DB 기반 상태 저장이 진행되지 않습니다."];
  if(s.mq.filter(Boolean).length<2)return ["메시지 큐 쿼럼 부족","이 모델의 관리 작업을 Compute로 전달할 수 없습니다."];
  return ["관리 요청 정상","요청 경로가 열려 있습니다. 기존 게스트도 별도 데이터 평면에서 실행 중입니다."];
 },
 act(s,k,v){
  const state=structuredClone(s);
  if(k==="vip")state.vip=!state.vip;
  else if(k==="recover")Object.assign(state,this.init({}));
  else if(k!=="request")state[k][Number(v.node)]=v.mode==="up";
  const [title,body]=this.phase(state);state.last=title;
  return {state,msg:[title==="관리 요청 정상"?"good":"bad",title,body]};
 },
 view(s){return [["lanes",[["클라이언트 → API VIP",[[s.vip?"연결 ON":"연결 OFF",s.vip?"good":"bad"]]],...["api","mq","db"].map((k)=>[{"api":"API 백엔드","mq":"메시지 큐 (2/3)","db":"DB (2/3)"}[k],s[k].map((x,i)=>[["A","B","C"][i]+" "+(x?"UP":"DOWN"),x?"good":"bad"])])]],["tiles",[["관리 평면",s.last,s.last==="관리 요청 정상"?"good":""],["기존 VM","가상 Compute에서 실행 중","good"]]]];},
 probe(s,c){if(c.includes("cluster_status"))return "Running Nodes (모의)\n"+(s.mq.map((up,i)=>up?"rabbit@mq-"+(i+1):null).filter(Boolean).join("\n")||"(없음)");
   if(c.includes("quorum_status"))return "[모의 요약] demo-compute queue · replicas online: "+s.mq.filter(Boolean).length+"/3";
  if(c.startsWith("SHOW"))return "wsrep_cluster_status (모의): "+(s.db.filter(Boolean).length>=2?"Primary":"Non-Primary");
  return (!s.vip||!s.api.some(Boolean))?"API connection unavailable":"[모의] compute-a up · 관리 작업: "+s.last;
 }
};
