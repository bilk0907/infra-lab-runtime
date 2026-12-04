"use strict";
window.labModel={
 title:"Floating IP",goal:"Floating IP의 주소 변환과 Security Group의 접근 허용을 별도 단계로 확인합니다.",visual:"외부 요청과 DNAT·SNAT 경로",
 scope:"Neutron ML2/OVS 중앙 L3 라우터, 한 외부 네트워크와 IPv4 예시입니다. 명시적인 인입 허용은 별도로 필요합니다. VM의 고정 IP는 유지됩니다. OVN·DVR, 라우팅 가능 Provider 네트워크, 영역별 L3 정책은 생략합니다.",
 ref:"https://docs.openstack.org/neutron/latest/admin/intro-os-networking.html",commands:["openstack floating ip show 203.0.113.50","openstack router show lab-router"],rel:[3,4],
 presets:[["정상 외부 통신",{mapping:"yes",gateway:"yes",sg:"yes"}],["Floating IP 미연결",{mapping:"no",gateway:"yes",sg:"yes"}],["보안 그룹에서 차단",{mapping:"yes",gateway:"yes",sg:"no"}]],
 fields:[["mapping","Floating IP 포트 연결",[["yes","연결됨"],["no","미연결"]]],["gateway","외부 게이트웨이",[["yes","정상"],["no","경로 없음"]]],["sg","대상 포트 SG",[["yes","TCP 443 허용"],["no","인입 허용 없음"]]]],
 actions:[["incoming","외부 HTTPS 요청"],["return","허용 연결의 응답"]],
 init(v){return {v:{...v},accepted:false,result:"대기",mark:-1,direction:null};},
 act(s,k,v){
  const state={...s,v:{...v},mark:-1,result:"대기",direction:k==="return"?"return":"request"};
  const finish=(title,body,mark,ok)=>{state.result=title;state.mark=mark;state.accepted=ok;return {state,msg:[ok?"good":"bad",title,body]};};
  if(v.gateway==="no")return finish("외부 경로 없음","라우터 외부 게이트웨이와 연결을 점검하세요.",0,false);
  if(v.mapping==="no")return finish("연결된 Fixed IP 없음","203.0.113.50을 VM의 포트와 연결해야 변환할 수 있습니다.",1,false);
  if(k==="return"){
   if(!s.accepted||v.sg==="no")return finish("반환할 허용 연결 없음","정상 요청과 SG 허용을 먼저 확인하세요.",2,false);
   return finish("SNAT 반환 완료","VM의 출발지 192.0.2.10을 203.0.113.50으로 바꿨습니다.",0,true);
  }
  if(v.sg==="no")return finish("DNAT 후 SG 차단","Floating IP 연결은 유지되지만 VM 포트가 TCP 443을 허용하지 않습니다.",2,false);
  return finish("DNAT 요청 전달","목적지를 203.0.113.50에서 192.0.2.10으로 변환하고 HTTPS를 전달했습니다.",3,true);
 },
 view(s){
  const {v,mark,direction,accepted}=s;
  const nodes=[["x",140,30,"외부 클라이언트","198.51.100.24"],["n",140,101,"Router NAT",v.mapping==="yes"?"Floating IP ↔ Fixed":"매핑 없음"],["p",140,172,"VM 포트 SG",v.sg==="yes"?"TCP 443 허용":"TCP 443 미허용",v.sg==="yes"?"":"blocked"],["g",140,243,"게스트","192.0.2.10"]];
  const forward=[["x","n"],["n","p"],["p","g"]];
  const back=direction==="return";
  const failed=!accepted;
  const pair=mark<0?null:mark===0?forward[0]:mark===1?forward[1]:mark===2?forward[1]:forward[2];
  const packet=pair?(back?[pair[1],pair[0],failed]:[...pair,failed]):null;
  const edges=forward.map(([a,b],i)=>[a,b,pair?.[0]===a&&pair[1]===b&&failed?"blocked":accepted||(!back&&mark===2&&i===0)?"active":""]);
  const caption=!direction?"요청 또는 반환 조작을 선택하세요.":(back?"반환 ↑  게스트 → 외부 · SNAT":"요청 ↓  외부 → 게스트 · DNAT")+(failed?" · "+s.result:"");
  return [["topology",{nodes,edges,packet,caption,height:273}],["text",s.result]];
 },

 probe(s,c){return c.includes("floating")?"floating_ip_address: 203.0.113.50\nfixed_ip_address: "+(s.v.mapping==="yes"?"192.0.2.10":"None"):"external_gateway_info: "+(s.v.gateway==="yes"?"public":"None")+"\nobserved: "+s.result;}
};
