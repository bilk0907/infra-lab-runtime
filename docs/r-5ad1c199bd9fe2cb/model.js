"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={subnet:"public",egress:"igw",address:"no",gateway:"yes",natRoute:"yes",eip:"yes",security:"yes",flow:"out"};
  function evaluate(c){
    if(c.egress==="none")return ["기본 경로 없음","대상 인터넷 IPv4로 이어지는 경로가 없습니다.","bad"];
    if(c.gateway==="no")return ["IGW 연결 없음","VPC에 인터넷 게이트웨이가 연결되지 않았습니다.","bad"];
    if(c.egress==="igw"&&c.address==="no")return ["공인 IPv4 매핑 없음","IGW 경로와 인스턴스 공인 IPv4 또는 EIP가 모두 필요합니다.","bad"];
    if(c.egress==="nat"){
      if(c.flow==="in")return ["Public NAT 신규 인바운드 차단","Public NAT는 내부에서 시작한 흐름의 응답을 전달하는 모델입니다.","bad"];
      if(c.natRoute==="no"||c.eip==="no")return ["Public NAT 경로 불완전","Public NAT에는 EIP와 자신이 위치한 서브넷의 IGW 경로가 필요합니다.","bad"];
    }
    if(c.security==="no")return ["보안 계층 차단","이 실습에서는 관련 SG·NACL 통과 여부를 하나의 조건으로 표시합니다.","bad"];
    return ["인터넷 연결 성공",c.egress==="nat"?"NAT가 공인 EIP로 요청을 보내고 연결 상태에 따라 반환 패킷을 역변환합니다.":"IGW가 인스턴스의 사설 주소와 연결된 공인 IPv4 사이를 매핑합니다.","good"];
  }
  return {
    evaluate,
    goal:"IPv4 인터넷 경로, 인스턴스 공인 IP, Public NAT와 EIP, 보안 정책을 별도 조건으로 조작합니다.",
    scope:"IPv4 인터넷, 단일 VPC와 AZ의 Public NAT Gateway를 모의합니다. 서브넷 입력은 관찰할 위치 선택입니다. Public Subnet은 IGW 경로로 구분합니다. IPv6, Private·Regional NAT Gateway, 자동 장애조치와 비용은 제외합니다.",
    reference:"https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html",
    presets:[["0","공용 경로 · 공인 IPv4 없음"],["1","사설 경로 · Public NAT"]],
    fields:[field("subnet","인스턴스 위치",[["public","Subnet A"],["private","Subnet B"]]),field("egress","선택 서브넷의 기본 경로",[["igw","IGW"],["nat","Public NAT"],["none","없음"]]),field("address","인스턴스 공인 IPv4",[["no","없음"],["yes","연결됨"]]),field("gateway","VPC IGW 상태",[["yes","연결"],["no","분리"]]),field("natRoute","NAT 서브넷의 IGW 경로",[["yes","있음"],["no","없음"]]),field("eip","Public NAT EIP",[["yes","할당됨"],["no","미할당"]]),field("security","관련 SG·NACL",[["yes","요청 통과"],["no","차단"]]),field("flow","새 연결 방향",[["out","EC2 → 인터넷"],["in","인터넷 → EC2"]])],
    actions:[["apply","설정 초안 적용"],["send","IPv4 연결 시작","primary"],["tick","게이트웨이 경로 평가","primary"],["reply","반환 패킷 전달"],["fault","IGW 연결 장애·복구","fault"]],
    initial(p){return {config:p==="1"?{...base,subnet:"private",egress:"nat"}:{...base},stage:0,last:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},stage:0,last:null},"인터넷 경로 설정 적용","다음 연결에 새 설정을 사용합니다.");
      if(a==="fault")return result({...s,config:{...s.config,gateway:s.config.gateway==="yes"?"no":"yes"}},"IGW 연결 변경","활성 경로의 게이트웨이 연결 상태가 변경됐습니다.");
      if(a==="send")return result({...s,stage:1,last:null},"신규 IPv4 요청","연결 진입점에서 모의 패킷이 출발했습니다.");
      if(a==="tick"&&s.stage===1){
        const v=evaluate(s.config);
        return result({...s,stage:2,last:v},...v);
      }
      if(a==="reply"&&s.stage===2&&s.last?.[2]==="good"){
        const still=evaluate(s.config);
        return still[2]==="good"?result({...s,stage:3},"반환 패킷 도착","성공한 연결의 역방향 패킷이 전달됐습니다.","good"):result({...s,stage:3,last:still},"반환 경로 중단",still[0],"bad");
      }
      return result(s,"전달 가능한 단계 없음","새 요청부터 시작하거나 경로 평가 결과를 확인하세요.","wait");
    },
    view(s){
      const c=s.config;
      const nodes=[["EC2",c.address==="yes"?"공인 IPv4 연결":"사설 주소만",s.stage===1?"info":null],["Subnet "+(c.subnet==="public"?"A":"B"),c.egress==="igw"?"공용 · IGW 경로":c.egress==="nat"?"사설 · NAT 경로":"기본 경로 없음"],...(c.egress==="nat"?[["Public NAT",c.eip==="yes"?"EIP 198.51.100.9":"EIP 누락",c.eip==="no"?"bad":"info"]]:[]),["IGW",c.gateway==="yes"?"연결됨":"분리",c.gateway==="yes"?null:"bad"],["인터넷","203.0.113.20",s.last?.[2]]];
      return {title:"IPv4 인터넷 게이트웨이 지도",lanes:[
        {name:s.stage===3?"반환 경로":c.flow==="out"?"송신 경로":"신규 인바운드",flow:true,active:s.stage===1?0:s.stage===2?nodes.length-2:-1,nodes:(c.flow==="in")!==(s.stage===3)?[...nodes].reverse():nodes},
        {name:"경로·주소·정책 체크",layout:"rules",nodes:[["라우팅",c.egress+" · Public NAT 자체 IGW 경로 "+c.natRoute],["주소",c.address==="yes"?"인스턴스 공인 IPv4 있음":"인스턴스 사설 IPv4만"],["보안 상태",c.security==="yes"?"허용":"차단",c.security==="yes"?"good":"bad"]]}],
        rows:[["마지막 판정",s.last?.[0]??"대기"]]};
    },
    commands:[["aws ec2 describe-internet-gateways",s=>"모의 igw-demo: "+(s.config.gateway==="yes"?"attached":"detached")],["aws ec2 describe-nat-gateways",s=>"Scope: Public\n예제 EIP: "+(s.config.eip==="yes"?"198.51.100.9":"없음")+"\nNAT 서브넷 IGW 경로: "+s.config.natRoute],["aws ec2 describe-route-tables",s=>"선택 서브넷: "+s.config.subnet+"\n0.0.0.0/0: "+s.config.egress]]
  };
});
