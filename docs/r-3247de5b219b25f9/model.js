"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const destinations=[["10.0.3.10","VPC 내부 · 10.0.3.10"],["172.20.8.9","세부 경로 · 172.20.8.9"],["172.20.9.9","상위 경로 · 172.20.9.9"],["203.0.113.7","기본 경로 · 203.0.113.7"]];
  const ipv4 = address => address.split(".").reduce((total,octet)=>total*256+Number(octet),0);
  const matches = (address, cidr) => {
    const [network,prefix]=cidr.split("/");
    const size=2**(32-Number(prefix));
    return Math.floor(ipv4(address)/size)===Math.floor(ipv4(network)/size);
  };
  function routes(c){
    if(c.table==="main")return [{cidr:"10.0.0.0/16",target:"local",state:"active",type:"local"}];
    return [{cidr:"10.0.0.0/16",target:"local",state:"active",type:"local"},
      {cidr:"0.0.0.0/0",target:"igw-demo",state:"active",type:"static"},
      {cidr:"172.20.0.0/16",target:"vgw-demo",state:"active",type:"propagated"},
      ...(c.detail==="off"?[]:[{cidr:"172.20.8.0/24",target:"pcx-demo",state:c.detail==="bad"?"blackhole":"active",type:"static"}]),
      ...(c.tie==="yes"?[{cidr:"172.20.0.0/16",target:"tgw-demo",state:"active",type:"static"}]:[])];
  }
  const length = r => Number(r.cidr.split("/")[1]);
  const rank = r => r.type==="static"?1:0;
  function pick(c){
    return routes(c).filter(r=>matches(c.ip,r.cidr)).sort((a,b)=>length(b)-length(a)||rank(b)-rank(a));
  }
  return {
    pick,
    goal:"서브넷의 연결 라우팅 테이블을 바꿔 최장 접두사와 선택 경로의 blackhole 상태를 진단합니다.",
    scope:"IPv4 서브넷의 명시적 연결 또는 메인 테이블을 사용합니다. 동일 CIDR 경쟁은 정적 경로와 모의 VGW 전파 경로로 제한합니다. 이 실습은 경로 선택을 확인하며 대상 게이트웨이의 종단 연결성, Prefix List, IPv6와 BGP 우선순위는 생략합니다.",
    reference:"https://docs.aws.amazon.com/vpc/latest/userguide/route-tables-priority.html",
    presets:[["0","사용자 테이블 명시적 연결"],["1","사용자 테이블의 /24 blackhole"]],
    fields:[field("table","서브넷 연결",[["custom","rtb-custom 명시적 연결"],["main","명시적 연결 해제 → rtb-main"]]),field("ip","목적지 IPv4",destinations),field("detail","172.20.8.0/24 정적 경로",[["ok","활성"],["bad","blackhole"],["off","제거"]]),field("tie","동일 /16 정적 경로",[["no","없음"],["yes","TGW 경로 추가"]])],
    actions:[["apply","라우팅 초안 적용"],["probe","라우팅 조회","primary"],["fault","선택 /24 경로 상태 전환","fault"]],
    initial(p){return {config:{table:"custom",ip:"172.20.8.9",detail:p==="1"?"bad":"ok",tie:"no"},seen:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},seen:null},"라우팅 설정 적용","서브넷에 연결된 테이블이 다음 조회에 사용됩니다.");
      if(a==="fault"){
        if(s.config.detail==="off"||s.config.table==="main")return result(s,"전환할 /24 경로 없음","사용자 테이블에 /24 경로를 연결하세요.","wait");
        const detail=s.config.detail==="bad"?"ok":"bad";
        return result({...s,config:{...s.config,detail},seen:null},"경로 상태 변경",detail==="bad"?"대상 연결이 blackhole로 바뀌었습니다.":"대상 연결을 복구했습니다.",detail==="bad"?"bad":"good");
      }
      const candidates=pick(s.config), winner=candidates[0];
      const state={...s,seen:candidates};
      if(!winner)return result(state,"일치 경로 없음","연결 테이블에 목적지 경로가 없습니다.","bad");
      if(winner.state==="blackhole")return result(state,"선택 경로 blackhole",winner.cidr+"을 선택했으므로 더 짧은 경로로 넘어가지 않습니다.","bad");
      return result(state,"경로 선택 완료",winner.cidr+" → "+winner.target,"good");
    },
    view(s){
      const winner=s.seen?.[0];
      return {title:"서브넷 연결과 경로 후보",lanes:[
        {name:"테이블 연결",flow:true,nodes:[["Subnet A","목적지 "+s.config.ip,"info"],[s.config.table==="main"?"rtb-main":"rtb-custom","연결된 테이블","info"],["다음 홉",winner?.target??"조회 대기",winner?.state==="blackhole"?"bad":winner?"good":"wait"]]},
        {name:"연결된 테이블의 IPv4 경로",layout:"rules",nodes:routes(s.config).map(r=>[r.cidr,r.target+" · "+r.type+" · "+r.state,r.state==="blackhole"?"bad":winner?.target===r.target?"good":null])}],
        rows:[["일치 후보 순서",s.seen?.map(i=>i.cidr+" → "+i.target).join(", ")||"없음"]]};
    },
    commands:[["aws ec2 describe-route-tables",s=>routes(s.config).map(r=>r.cidr+"  "+r.target+"  "+r.state).join("\n")],["aws ec2 describe-subnets",s=>"Subnet: subnet-demo\nEffective route table: rtb-"+s.config.table]]
  };
});
