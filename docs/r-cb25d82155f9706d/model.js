"use strict";
const layers=[["Client","Keystone 토큰·서비스 카탈로그 요청 → 응답"],["Controller · Nova API","요청 정책 확인 → 예약 작업 접수"],["Controller · Scheduler","Placement 후보 조회 → Compute 선택"],["Controller · Conductor","Compute 실행 작업 전달"],["Compute · nova-compute","Neutron 포트·Glance 이미지 준비, 예시의 경우 Cinder 볼륨 연결"],["Compute · Hypervisor","게스트 실행 → Nova에서 상태 관측"]];
window.labModel={
 title:"OpenStack 아키텍처",goal:"관리 요청이 여러 서비스를 거쳐 Compute Node의 VM 동작으로 이어지는 지점을 추적합니다.",visual:"관리 요청과 노드 역할",
 scope:"Nova Cells v2의 단일 셀과 별도 Compute, 단일 예시의 부팅 요청을 가정합니다. 호출과 응답의 논리 흐름을 압축했으며 실제 RPC·DB 순서, 캐시, 서비스 배치와 배포 도구별 차이는 생략합니다.",
 ref:"https://docs.openstack.org/nova/latest/admin/architecture.html",commands:["openstack catalog list","openstack compute service list"],rel:[2,12],
 presets:[["정상 요청",{fault:"none"}],["메시지 버스 장애",{fault:"rpc"}],["이미지 다운로드 장애",{fault:"image"}]],
 fields:[["fault","실패 지점",[["none","없음"],["rpc","메시지 전달 불가"],["image","이미지 준비 실패"]]]],
 actions:[["next","다음 요청"],["run","마지막 지점까지"],["retry","새 요청"]],
 init(){return {step:-1,blocked:false,fault:"none"};},
 act(s,k,{fault}){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="retry"){state.step=-1;state.blocked=false;state.fault="none";return out("good","새 요청 준비","설정 수정 후 다시 요청하세요.");}
  if(s.blocked)return out("bad","이 요청이 중단됨","장애 원인을 고친 뒤 새 요청을 만드세요.");
  if(s.step===5)return out("good","게스트 구동 확인","Compute의 하이퍼바이저에서 처리 중입니다.");
  const next=k==="run"?5:s.step+1;
  const failed={rpc:3,image:4}[fault];
  if(failed>s.step&&failed<=next){state.step=failed;state.blocked=true;state.fault=fault;return out("bad",fault==="rpc"?"Compute에 작업 전달 실패":"이미지 준비 실패",layers[failed][1]+" 단계의 응답을 받아야 진행할 수 있습니다.");}
  state.step=next;return next===5?out("good","게스트 구동 확인","초기 API 접수와 VM 실행은 별도 단계입니다."):out("good",layers[next][0],layers[next][1]);
 },
 view(s){return [["flow",layers.map(([name,body],i)=>[name,body,s.step===i?s.blocked?"bad":"good":""])],["lanes",[["Controller API",["Keystone","Nova","Neutron","Glance","Cinder"]],["Compute 실행",["nova-compute","libvirt/KVM","VM"]]]]];},
 probe(s,c){return c.includes("catalog")?"Name       Type\nnova       compute\nneutron    network\ncinder     volumev3\nglance     image\nkeystone   identity":"Binary        Host     Status    State\nnova-compute  compute-a  enabled   up\n"+(s.blocked?"Build path: "+s.fault:"Build path: step "+(s.step+1));}
};
