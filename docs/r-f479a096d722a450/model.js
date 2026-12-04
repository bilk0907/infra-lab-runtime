"use strict";
window.labModel={
 title:"Neutron DHCP · Metadata",goal:"DHCP 주소 임대와 링크 로컬 Metadata 요청 경로를 각각 실행해 장애 지점을 분리합니다.",visual:"DHCP 메시지와 Metadata 프록시 경로",
 scope:"ML2/OVS의 DHCP agent와 중앙 L3 라우터의 IPv4 Metadata 프록시를 가정합니다. 정상 기존 임대는 DHCP 장애 직후 즉시 없어지지 않습니다. OVN의 native DHCP·Metadata, isolated metadata, config drive 및 갱신 타이머는 생략합니다.",
 ref:"https://docs.openstack.org/neutron/2025.2/admin/config-ml2.html",commands:["openstack network agent list","ip route get 169.254.169.254","curl --max-time 2 http://169.254.169.254/openstack/latest/meta_data.json"],rel:[3,4],
 presets:[["새 VM · 정상 서비스",{dhcp:"yes",proxy:"yes",route:"yes"}],["Metadata 프록시 장애",{dhcp:"yes",proxy:"no",route:"yes"}],["DHCP 에이전트 장애",{dhcp:"no",proxy:"yes",route:"yes"}]],
 fields:[["dhcp","DHCP agent",[["yes","정상"],["no","응답 없음"]]],["proxy","Metadata 프록시",[["yes","정상"],["no","응답 없음"]]],["route","Metadata 경로",[["yes","L3 경로 정상"],["no","링크 로컬 경로 누락"]]]],
 actions:[["lease","DHCP 임대 요청"],["metadata","Metadata 요청"],["clear","게스트 네트워크 초기화"]],
 init(v){return {v:{...v},leased:false,last:"대기",items:[]};},
 act(s,k,v){
  const state={...s,v:{...v},items:[]};const out=(tone,title,body)=>{state.last=title;return {state,msg:[tone,title,body]};};
  if(k==="clear"){state.leased=false;return out("good","게스트 임대 초기화","새 클라이언트처럼 주소를 다시 요청합니다.");}
  if(k==="lease"){
   state.items=[["DISCOVER","guest → DHCP agent"]];
   if(v.dhcp==="no"){state.items.push(["OFFER 없음","DHCP agent 확인","bad"]);return out("bad","DHCP 응답 없음",s.leased?"기존 임대는 이 단계에서 유지됩니다.":"이 예제의 새 VM은 아직 IP를 받지 못했습니다.");}
   state.items.push(["OFFER","192.0.2.10 제안"],["REQUEST","주소 요청"],["ACK","임대 확정","good"]);
   state.leased=true;return out("good","DHCP 임대 완료","예시 주소 192.0.2.10과 기본 경로를 받았습니다.");
  }
  if(!s.leased)return out("bad","게스트에 IP 없음","DHCP 임대를 받거나 게스트 주소 구성을 먼저 점검하세요.");
  state.items=[["Guest","HTTP → 169.254.169.254"]];
  if(v.route==="no"){state.items.push(["경로 누락","L3 라우터까지 전달 실패","bad"]);return out("bad","Metadata 경로 없음","주소 임대와 Metadata 접근은 별도 조건입니다.");}
  state.items.push(["라우터의 Metadata 프록시","인스턴스 식별 정보를 전달"]);
  if(v.proxy==="no"){state.items.push(["프록시 응답 없음","metadata agent/API 경로 확인","bad"]);return out("bad","Metadata 프록시 장애","IP는 유지되지만 cloud-init 조회가 실패할 수 있습니다.");}
  state.items.push(["Nova Metadata API","응답 200 · demo-vm","good"]);return out("good","Metadata 200 OK","예시 인스턴스 이름이 응답에 담겼습니다.");
 },
 view(s){return [["tiles",[["게스트 IP",s.leased?"192.0.2.10":"미할당",s.leased?"good":""],["DHCP agent",s.v.dhcp==="yes"?"UP":"DOWN"],["Metadata 프록시",s.v.proxy==="yes"?"UP":"DOWN"]]],["flow",s.items]];},
 probe(s,c){
  if(c.includes("agent list"))return "DHCP agent: "+(s.v.dhcp==="yes"?"UP":"DOWN")+"\nMetadata proxy: "+(s.v.proxy==="yes"?"UP":"DOWN");
  if(c.includes("route get"))return s.leased&&s.v.route==="yes"?"169.254.169.254 via 192.0.2.1 dev eth0":"RTNETLINK answers: Network is unreachable";
  return s.leased&&s.v.route==="yes"&&s.v.proxy==="yes"?'{"hostname":"demo-vm"}':"Metadata 응답 불가 · "+s.last;
 }
};
