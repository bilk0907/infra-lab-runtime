"use strict";
window.labModel={
 title:"Bridge 네트워크",goal:"네트워크 네임스페이스의 eth0에서 veth·Linux Bridge로 이어지는 패킷 경로를 따라갑니다.",visual:"Namespace와 Linux Bridge 연결",
 scope:"Rootful Linux Docker Engine의 사용자 정의 IPv4 bridge, 기본 네트워크 격리와 egress masquerade를 가정합니다. ARP·방화벽 백엔드, veth 이름 난수, Desktop VM, Rootless 네트워킹과 외부 라우터는 생략합니다.",
 ref:"https://docs.docker.com/engine/network/drivers/bridge/",commands:["docker network inspect lab-net","bridge link show","ip route"],rel:[4,6],
 presets:[["같은 bridge의 두 컨테이너",{dest:"peer",peer:"yes",route:"yes"}],["다른 bridge에 연결",{dest:"peer",peer:"no",route:"yes"}],["외부 경로 없음",{dest:"outside",peer:"yes",route:"no"}]],
 fields:[["dest","목적지",[["peer","컨테이너 B"],["outside","외부 예시 서버"]]],["peer","B의 네트워크",[["yes","lab-net"],["no","격리된 other-net"]]],["route","호스트의 외부 경로",[["yes","정상"],["no","끊김"]]]],
 actions:[["next","패킷 한 홉 진행"],["run","패킷 끝까지 전달"],["retry","새 패킷"]],
 init(v){return {v:{...v},index:-1,last:"대기"};},
 path(v){
  const start=[["Namespace A · eth0","172.30.10.2에서 출발"],["veth 쌍 → br-lab","호스트 bridge에 프레임 진입"]];
  if(v.dest==="peer"){
   if(v.peer==="no")return [...start,["네트워크가 분리됨","대상은 별도 bridge입니다. 이 실습에는 bridge 간 허용 경로가 없습니다.","bad"]];
   return [...start,["veth → Namespace B","같은 bridge에서 목적 포트로 전달"],["컨테이너 B 도착","172.30.10.3에서 수신했습니다.","good"]];
  }
  if(v.route==="no")return [...start,["외부 목적지 경로 없음","호스트 외부 경로를 복구하세요.","bad"]];
  return [...start,["Host 라우팅·SNAT","예시 출발지를 호스트 주소로 변환"],["외부 서버 도착","198.51.100.30에서 수신했습니다.","good"]];
 },
 act(s,k,v){
  if(k==="retry")return {state:this.init(v),msg:["good","패킷 준비","현재 설정으로 다시 보냅니다."]};
  const path=this.path(v),changed=["dest","peer","route"].some(x=>s.v[x]!==v[x]);
  const index=k==="run"?path.length-1:Math.min(path.length-1,(changed?-1:s.index)+1);
  const [title,body,tone]=path[index];
  return {state:{v:{...v},index,last:title},msg:[tone??"good",title,body]};
 },
 view(s){
  const {v,index}=s,shared=v.peer==="yes",uplink=v.route==="yes";
  const nodes=[["a",70,30,"Namespace A","eth0 · 172.30.10.2"],["b",210,30,"Namespace B",shared?"eth0 · lab-net":"eth0 · other-net"],["va",70,98,"Host veth-a","A의 eth0 peer"],["vb",210,98,"Host veth-b","B의 eth0 peer"],["lab",70,166,"br-lab","172.30.10.0/24"],["other",210,166,"br-other","별도 L2 세그먼트"],["host",70,235,"호스트 egress",uplink?"정상 경로 · SNAT":"기본 경로 없음",uplink?"":"blocked"],["external",210,235,"외부 목적지","198.51.100.30"]];
  const stages=v.dest==="peer"?(shared?[["a","va"],["va","lab"],["lab","vb"],["vb","b"]]:[["a","va"],["va","lab"],["lab","other",true]]):(uplink?[["a","va"],["va","lab"],["lab","host"],["host","external"]]:[["a","va"],["va","lab"],["lab","host",true]]);
  const packet=stages[index];
  const edges=[["a","va"],["va","lab"],["b","vb"],[shared?"lab":"other","vb"],["lab","host",uplink?"":"blocked"],["host","external"]];
  if(!shared&&packet?.[2]&&v.dest==="peer")edges.push(["lab","other","blocked"]);
  const marked=edges.map(([a,b,tone])=>[a,b,packet&&((a===packet[0]&&b===packet[1])||(b===packet[0]&&a===packet[1]))?(packet[2]?"blocked":"active"):tone]);
  const caption=packet?nodes.find(n=>n[0]===packet[0])[3]+" → "+nodes.find(n=>n[0]===packet[1])[3]+(packet[2]?" · 차단":" · 패킷 이동"):"Namespace 안의 eth0와 호스트 veth는 한 쌍입니다.";
  return [["topology",{nodes,edges:marked,packet,caption,height:265}],["flow",this.path(v).map(([a,b,t],i)=>[a,b,i===index?t??"good":""])]];
 },

 probe(s,c){if(c.includes("inspect"))return "Driver: bridge\nContainers: A"+(s.v.peer==="yes"?", B":"")+"\nSubnet: 172.30.10.0/24";
  if(c.startsWith("bridge"))return "veth-a master br-lab\nveth-b master "+(s.v.peer==="yes"?"br-lab":"br-other");
  return "172.30.10.0/24 dev br-lab\n"+(s.v.route==="yes"?"default via lab-uplink":"외부 경로 없음");
 }
};
