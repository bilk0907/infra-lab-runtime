"use strict";
window.labModel={
 title:"Neutron 네트워크",goal:"포트·서브넷·네트워크·라우터의 관계를 바꾸고 동일 L2 통신과 L3 패킷 전달을 비교합니다.",visual:"테넌트 네트워크와 패킷 경로",
 scope:"ML2/OVS, VXLAN 테넌트 네트워크와 중앙 집중형 L3를 가정합니다. SG는 통과, ARP 캐시는 준비 상태입니다. OVN·DVR, 실제 VLAN/OVS 포트명·ARP·NAT는 생략합니다.",
 ref:"https://docs.openstack.org/neutron/latest/admin/intro-os-networking.html",commands:["openstack port show port-a","openstack router show lab-router"],rel:[5,11],
 presets:[["동일 L2",{dest:"local",router:"up",port:"up"}],["L3 인터페이스 누락",{dest:"remote",router:"down",port:"up"}],["포트 미바인딩",{dest:"local",router:"up",port:"down"}]],
 fields:[["dest","목적지",[["local","같은 네트워크"],["remote","다른 네트워크"]]],["router","라우터 인터페이스",[["up","두 서브넷 연결"],["down","대상 서브넷 미연결"]]],["port","송신 포트 바인딩",[["up","Compute에 연결"],["down","미바인딩"]]]],
 actions:[["next","패킷 한 홉"],["run","전송 끝까지"],["retry","새 패킷"]],
 init(v){return {v:{...v},idx:-1,stop:false};},
 act(s,k,v){
  if(k==="retry")return {state:this.init(v),msg:["good","새 패킷 준비","설정에 맞춰 다시 전송합니다."]};
  const key=x=>[x.dest,x.router,x.port].join("/");
  const start=key(s.v)!==key(v)?this.init(v):s;
  const path=this.path(v), idx=Math.min(path.length-1,k==="run"?path.length-1:start.idx+1);
  const state={v:{...v},idx,stop:idx===path.length-1};
  const item=path[idx];return {state,msg:[item[2]||"good",item[0],item[1]]};
 },
 path(v){
  if(v.port==="down")return [["포트 미바인딩","포트가 Compute에 연결되지 않아 프레임을 보내지 못합니다.","bad"]];
  const steps=[["VM A → port-a","192.0.2.10 · 송신 포트"],["br-int → VXLAN","테넌트 L2 세그먼트"]];
  if(v.dest==="local")return [...steps,["같은 네트워크의 VM 수신","라우터를 거치지 않았습니다.","good"]];
  if(v.router==="down")return [...steps,["대상 서브넷 경로 없음","라우터 인터페이스가 누락됐습니다.","bad"]];
  return [...steps,["중앙 L3 Router","대상 네트워크로 라우팅"],["다른 네트워크의 VM 수신","198.51.100.20으로 전달했습니다.","good"]];
 },
 view(s){
  const {v,idx}=s;
  const local=v.dest==="local",bound=v.port==="up",router=v.router==="up";
  const nodes=[["a",70,30,"VM A","192.0.2.10"],["p",70,90,"port-a",bound?"바인딩됨":"미바인딩",bound?"":"blocked"],["na",70,155,"net-a","192.0.2.0/24"],["b",210,155,"VM B · 같은 L2","192.0.2.20"],["r",70,220,"lab-router","중앙 집중 L3"],["nb",210,220,"net-b",router?"198.51.100.0/24":"라우터 연결 없음",router?"":"blocked"],["c",210,285,"VM C · 다른 L3","198.51.100.20"]];
  const stages=!bound?[["a","p",true]]:local?[["a","p"],["p","na"],["na","b"]]:[["a","p"],["p","na"],router?["na","r"]:["r","nb",true],["nb","c"]];
  const packet=stages[idx];
  const route=(!local&&router&&idx>=3)?[["na","r"],["r","nb"]]:[];
  const edges=[["a","p",bound?"":"blocked"],["p","na"],["na","b"],["na","r"],["r","nb",router?"":"blocked"],["nb","c"]].map(([a,b,c])=>[a,b,packet?.[0]===a&&packet[1]===b?(packet[2]?"blocked":"active"):route.some(([x,y])=>x===a&&y===b)?"active":c]);
  const caption=packet?nodes.find(n=>n[0]===packet[0])[3]+" → "+nodes.find(n=>n[0]===packet[1])[3]+(packet[2]?" · 차단":" · IPv4"):"패킷 전송 대기";
  return [["topology",{nodes,edges,packet,caption,height:315}],["flow",this.path(v).map(([a,b,t],i)=>[a,b,i===idx?t||"good":""])]];
 },

 probe(s,c){return c.includes("port show")?"fixed_ips: 192.0.2.10\nbinding_host: "+(s.v.port==="up"?"compute-a":"—"):"interfaces: "+(s.v.router==="up"?"net-a, net-b":"net-a");}
};
