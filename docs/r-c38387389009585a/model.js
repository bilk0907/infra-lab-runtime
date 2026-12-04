"use strict";
window.labModel={
 title:"Port Mapping",goal:"호스트의 공개 주소와 포트, 컨테이너 포트, 앱의 실제 리스닝 주소를 순서대로 점검합니다.",visual:"클라이언트 → Host publish → 컨테이너 소켓",
 scope:"Docker Engine 28 이상 Rootful Linux bridge의 일반 NAT 모드에서 IPv4/TCP만 가정합니다. publish 설정은 모의 재생성으로 바꿉니다. IPv6, direct routing, Desktop·Rootless, userland proxy와 방화벽 구현 차이는 생략합니다.",
 ref:"https://docs.docker.com/engine/network/port-publishing/",commands:["docker port demo-web","ss -ltn (컨테이너 안)","curl -v http://192.0.2.10:8080 (예시)"],rel:[3,6],
 presets:[["Host 8080 → Container 80",{host:8080,container:80,bind:"all",client:"remote",listen:"all",used:"no"}],["컨테이너 앱의 loopback 바인딩",{host:8080,container:80,bind:"all",client:"remote",listen:"loop",used:"no"}],["호스트 포트 충돌",{host:8080,container:80,bind:"all",client:"remote",listen:"all",used:"yes"}],["호스트 로컬 공개",{host:8080,container:80,bind:"loop",client:"remote",listen:"all",used:"no"}]],
 fields:[["host","Host Port",{min:1,max:65535}],["container","Container Port",{min:1,max:65535}],["bind","호스트 공개 주소",[["all","모든 IPv4 주소"],["loop","127.0.0.1"],["off","publish 없음 (EXPOSE만)"]]],["client","요청 위치",[["remote","외부 클라이언트"],["local","호스트 로컬"]]],["listen","앱의 리스닝 주소",[["all","0.0.0.0:80"],["loop","127.0.0.1:80"]]],["used","선택한 호스트 포트",[["no","사용 가능"],["yes","다른 바인딩이 사용 중"]]]],
 actions:[["publish","설정 적용 · 모의 재생성"],["connect","HTTP 접속 시험"]],
 init(v){return {configured:null,last:"대기",tone:"",stage:-1,listen:v.listen};},
 act(s,k,v){
  const state={...s};const out=(tone,title,body,stage)=>{state.last=title;state.tone=tone;state.stage=stage;return {state,msg:[tone,title,body]};};
  if(k==="publish"){
   if([v.host,v.container].some(port=>!Number.isInteger(port)||port<1||port>65535))throw Error("TCP 포트는 1–65535 사이의 정수로 입력하세요.");
   state.listen=v.listen;
   state.configured=v.bind==="off"||v.used==="yes"?null:{host:v.host,port:v.container,bind:v.bind};
   if(v.bind==="off")return out("warn","공개 매핑 없음","EXPOSE는 이미지 메타데이터로만 남습니다.",0);
   if(v.used==="yes")return out("bad","Host Port 바인딩 충돌","미사용 호스트 포트를 선택하고 다시 적용하세요.",1);
   return out("good","포트 매핑 적용","호스트 "+v.host+" → 컨테이너 "+v.container,1);
  }
  const map=s.configured;
  if(!map)return out("bad","공개 포트 없음","먼저 대상 포트를 publish하세요.",1);
  if(map.bind==="loop"&&v.client==="remote")return out("bad","외부에서 Host Port 접근 불가","127.0.0.1에 공개된 포트라 호스트 안에서만 접근할 수 있습니다.",1);
  if(s.listen==="loop"||map.port!==80)return out("bad","컨테이너 소켓 연결 실패",s.listen==="loop"?"앱이 컨테이너 loopback에서만 듣습니다.":"앱 리스닝 포트 80과 매핑 대상을 맞추세요.",2);
  return out("good","HTTP 200 OK","호스트 포트가 앱의 컨테이너 리스닝 포트로 연결됐습니다.",3);
 },
 view(s){
  const m=s.configured;
  const hops=[
   ["HTTP 클라이언트","원격 또는 호스트"],
   ["호스트 publish",m?(m.bind==="loop"?"127.0.0.1":"0.0.0.0")+":"+m.host:"매핑 없음"],
   ["컨테이너 TCP",m?"목적지 포트 "+m.port:"전달 대기"],
   ["애플리케이션",s.listen==="loop"?"127.0.0.1:80":"0.0.0.0:80"]
  ];
  return [["flow",hops.map(([a,b],i)=>[a,b,i===s.stage?s.tone:""])],["text",s.last]];
 },
 probe(s,c){if(c.includes("docker port"))return s.configured?s.configured.port+"/tcp -> "+(s.configured.bind==="loop"?"127.0.0.1":"0.0.0.0")+":"+s.configured.host:"published ports: none";
  if(c.startsWith("ss"))return "LISTEN "+(s.listen==="all"?"0.0.0.0":"127.0.0.1")+":80";
  return "점검 결과: "+s.last;
 }
};
