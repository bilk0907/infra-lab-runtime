"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={fabric:"peer",target:"c",routes:"both",association:"core",propagate:"yes",blackhole:"no"};
  function path(c,up){
    const to=c.target.toUpperCase();
    if(c.routes==="missing")return ["VPC 경로 없음","VPC A 서브넷의 연결 대상 경로가 없습니다.","bad"];
    if(c.fabric==="peer"){
      if(c.target==="c")return ["Peering 비전이성 차단","A–B와 B–C 연결이 각각 있어도 B를 거쳐 A–C로 전달할 수 없습니다.","bad"];
      if(!up)return ["Peering 연결 장애","A–B 연결이 모의 비활성 상태입니다.","bad"];
    }else{
      if(!up)return ["TGW Attachment 장애","대상 VPC Attachment에 전달할 수 없습니다.","bad"];
      if(c.blackhole==="yes")return ["TGW 정적 blackhole","수신 Attachment가 연결된 core 테이블의 정적 blackhole이 같은 CIDR의 전파보다 우선합니다.","bad"];
      if(c.propagate==="no")return ["TGW 전파 경로 없음","VPC "+to+"의 CIDR이 core 테이블로 전파되지 않았습니다.","bad"];
      if(c.association==="isolated")return ["TGW 반환 테이블 경로 없음","목적지에서 돌아온 패킷은 isolated 테이블을 조회합니다. 이 테이블에 A로 가는 경로가 없습니다.","bad"];
    }
    if(c.routes==="forward")return ["대상 VPC 반환 경로 없음","목적지 서브넷 테이블에 VPC A 방향 경로가 없습니다.","bad"];
    return ["사설 왕복 성공","VPC A와 VPC "+to+"의 사설 왕복 경로를 확인했습니다.","good"];
  }
  return {
    path,
    goal:"Peering 비전이성과 TGW Attachment의 라우팅 테이블 연결·전파가 왕복 경로에 주는 영향을 비교합니다.",
    scope:"IPv4이고 서로 겹치지 않는 CIDR을 사용합니다. 보안 계층은 허용을 가정합니다. A는 core에 연결하며 목적지 쪽 연결 테이블은 변경할 수 있습니다. TGW 장애 상태는 선택한 모의 연결만 대상으로 합니다. BGP, Appliance mode, 피어 간 라우트 전파와 비용은 제외합니다.",
    reference:"https://docs.aws.amazon.com/vpc/latest/tgw/tgw-route-tables.html",
    presets:[["0","A–B, B–C Peering"],["1","TGW · core 테이블"]],
    fields:[field("fabric","연결 방식",[["peer","VPC Peering"],["tgw","Transit Gateway"]]),field("target","목적지 VPC",[["c","VPC C"],["b","VPC B"]]),field("routes","VPC 서브넷의 왕복 경로",[["both","송신·반환 설치"],["forward","송신만"],["missing","송신 누락"]]),field("association","목적지 Attachment 연결 테이블",[["core","core"],["isolated","isolated"]]),field("propagate","목적지 CIDR의 core 전파",[["yes","전파"],["no","전파 없음"]]),field("blackhole","core의 대상 CIDR 정적 blackhole",[["no","없음"],["yes","설치"]])],
    actions:[["apply","연결·전파 초안 적용"],["send","VPC 왕복 검사","primary"],["fault","연결 장애·복구","fault"]],
    initial(p){return {config:{...base,fabric:p==="1"?"tgw":"peer"},up:true,last:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},last:null},"연결 설정 적용","다음 요청이 새 VPC·TGW 테이블을 조회합니다.");
      if(a==="fault")return result({...s,up:!s.up,last:null},"연결 실제 상태 변경",s.up?"선택 연결을 중단했습니다.":"선택 연결을 복구했습니다.",s.up?"bad":"good");
      const last=path(s.config,s.up);
      return result({...s,last},...last);
    },
    view(s){
      const c=s.config;
      return {title:c.fabric==="peer"?"Peering 링크와 비전이성":"TGW 라우팅 테이블 분리",lanes:[
        {name:c.fabric==="peer"?"A↔B, B↔C의 독립된 Peering":"허브 경유 사설 경로",flow:true,active:s.last?.[2]==="good"?1:-1,nodes:c.fabric==="peer"?[["VPC A","10.1.0.0/16"],["VPC B","10.2.0.0/16",!s.up?"bad":null],["VPC C","10.3.0.0/16",c.target==="c"?"wait":null]]:[["VPC A","Attachment → core"],["Transit Gateway",s.up?"연결 가능":"대상 연결 장애",s.up?"info":"bad"],["VPC "+c.target.toUpperCase(),"Attachment → "+c.association]]},
        {name:c.fabric==="tgw"?"TGW 테이블의 연결과 전파":"VPC의 왕복 경로",layout:"rules",nodes:c.fabric==="tgw"?[["core","A CIDR + "+(c.blackhole==="yes"?"대상 정적 blackhole":c.propagate==="yes"?"대상 CIDR 전파":"대상 CIDR 없음"),c.blackhole==="yes"?"bad":null],["isolated","A CIDR 경로 없음",c.association==="isolated"?"wait":null]]:[["A–B / B–C","VPC마다 상대편 CIDR의 경로 필요"],["A–C","직접 Peering 없음","wait"]]}],
        rows:[["목적지","VPC "+c.target.toUpperCase()],["검사 결과",s.last?.[0]??"대기"]]};
    },
    commands:[["aws ec2 describe-vpc-peering-connections",()=> "모의 pcx-a-b, pcx-b-c · 독립 연결"],["aws ec2 get-transit-gateway-route-table-associations --transit-gateway-route-table-id <lab-tgw-rtb-id>",s=>"A: core\n대상 Attachment: "+s.config.association],["aws ec2 get-transit-gateway-route-table-propagations --transit-gateway-route-table-id <lab-tgw-rtb-id>",s=>"core · 대상 CIDR 전파: "+s.config.propagate]]
  };
});
