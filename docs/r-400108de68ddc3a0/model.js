"use strict";
window.labModel={
 title:"Security Group",goal:"가상 포트에 붙은 여러 허용 규칙의 합집합과 Stateful 반환을 평가합니다.",visual:"포트별 허용 규칙과 패킷 판정",
 scope:"Stateful SG와 port security가 켜진 정상 바인딩 포트를 가정합니다. 이 예제의 명시 규칙은 IPv4 TCP뿐입니다. 일반 SG에는 허용 규칙만 있고 우선순위 기반 DROP 규칙이 없습니다. 실습은 표시된 출발지·목적 포트별 허용 연결을 기록합니다. 규칙 구성이 바뀌면 모델의 연결 기록을 초기화합니다. 백엔드별 conntrack 세부, stateless SG 및 기본 허용 예외는 생략합니다.",
 ref:"https://docs.openstack.org/neutron/latest/admin/intro-os-networking.html",commands:["openstack port show demo-port","openstack security group rule list"],rel:[3,5],
 presets:[["TCP 443 허용",{web:"yes",ssh:"no",port:"443",src:"trusted"}],["외부 SSH 차단",{web:"yes",ssh:"yes",port:"22",src:"other"}],["두 그룹의 합집합",{web:"yes",ssh:"yes",port:"22",src:"trusted"}]],
 fields:[["web","Web SG",[["yes","연결 · TCP 443"],["no","미연결"]]],["ssh","SSH SG",[["yes","연결 · 신뢰 대역 TCP 22"],["no","미연결"]]],["port","목적 포트",[["22","TCP 22"],["443","TCP 443"],["8080","TCP 8080"]]],["src","출발지",[["trusted","문서용 허용 대역"],["other","다른 문서용 대역"]]]],
 actions:[["send","요청 패킷"],["reply","같은 연결의 반환 패킷"]],
 init(v){return {v:{...v},flows:[],last:"—",dir:"—"};},
 act(s,k,v){
  const samePolicy=s.v.web===v.web&&s.v.ssh===v.ssh;
  const flows=samePolicy?[...s.flows]:[];
  const key=v.src+" / TCP "+v.port;
  const state={...s,v:{...v},flows};
  const allow=k==="reply"?flows.includes(key):(v.web==="yes"&&v.port==="443")||(v.ssh==="yes"&&v.port==="22"&&v.src==="trusted");
  if(k==="send"&&allow&&!flows.includes(key))flows.push(key);
  state.last=allow?"허용":"차단";
  state.dir=k==="reply"?"반환":"인입";
  return {state,msg:[allow?"good":"bad",allow?(k==="reply"?"Stateful 반환 허용":"규칙 합집합으로 허용"):(k==="reply"?"허용된 연결 없음":"일치하는 허용 규칙 없음"),allow?"가상 포트의 프레임 전달을 허용했습니다.":"규칙 추가 또는 올바른 연결 설정 이후 다시 시도하세요."]};
 },
 view(s){return [["table",[["포트 demo-port","조건","상태"],["Web SG","인입 TCP 443",s.v.web==="yes"?"연결":"미연결"],["SSH SG","신뢰 대역 TCP 22",s.v.ssh==="yes"?"연결":"미연결"],["반환 추적","일치하는 연결",s.flows.length?s.flows.join(" · "):"없음"]]],["flow",[["Client",s.v.src==="trusted"?"192.0.2.15":"198.51.100.15"],["가상 포트 SG 평가",s.dir+" TCP "+s.v.port,s.last==="차단"?"bad":s.last==="허용"?"good":""],["VM",s.last]]]];},
 probe(s,c){return c.includes("port show")?"port_security_enabled: True\nsecurity_groups: "+[s.v.web==="yes"?"web":null,s.v.ssh==="yes"?"ssh":null].filter(Boolean).join(", "):"web: ingress TCP 443\nssh: ingress TCP 22 192.0.2.0/24\nobserved: "+s.last;}
};
