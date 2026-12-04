"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const placements={same:"Subnet A · AZ-a",cross:"Subnet B · AZ-b",outside:"다른 Region의 VPC"};
  const base={target:"cross",eni:"b",host:"b"};
  return {
    goal:"VPC의 Region 범위와 서브넷·ENI의 AZ 범위를 비교하며 사설 IP 패킷을 단계별로 이동시킵니다.",
    scope:"가상 Region 한 곳의 단일 IPv4 VPC와 두 AZ를 기본으로 합니다. 다른 Region은 연결 경로가 없는 모의 VPC입니다. ENI 연결은 동일 VPC 내 보조 ENI의 AZ 제약을 관찰하며 IPv6와 교차 VPC 보조 ENI는 생략합니다.",
    reference:"https://docs.aws.amazon.com/vpc/latest/userguide/configure-subnets.html",
    presets:[["0","같은 VPC의 다른 AZ"],["1","다른 Region의 VPC"]],
    fields:[field("target","목적지 배치",[["same","같은 서브넷"],["cross","같은 VPC · 다른 AZ"],["outside","다른 Region의 VPC"]]),field("eni","보조 ENI의 AZ",[["a","AZ-a"],["b","AZ-b"]]),field("host","연결할 EC2의 AZ",[["a","AZ-a"],["b","AZ-b"]])],
    actions:[["apply","배치 초안 적용"],["send","패킷 출발","primary"],["tick","경로 다음 단계","primary"],["fault","목적지 장애·복구","fault"],["attach","보조 ENI 연결 검사"]],
    initial(p){return {config:{...base,target:p==="1"?"outside":"cross"},form:null,live:true,phase:0,outcome:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},form:null,phase:0,outcome:null},"배치 설정 적용","다음 패킷과 보조 ENI 연결부터 새 배치를 사용합니다.");
      if(a==="fault")return result({...s,live:!s.live},"목적지 상태 변경",s.live?"대상 EC2 연결 중단":"대상 EC2 연결 복구",s.live?"bad":"good");
      if(a==="attach"){
        const form=s.config.eni===s.config.host;
        return result({...s,form},form?"ENI 연결 가능":"ENI AZ 불일치",form?"동일 AZ의 보조 ENI 연결 조건을 만족했습니다.":"ENI와 연결할 EC2는 같은 AZ에 있어야 합니다.",form?"good":"bad");
      }
      if(a==="send")return result({...s,phase:1,outcome:null},"송신 ENI","출발 EC2의 기본 ENI에 모의 IPv4 패킷을 올렸습니다.");
      if(s.phase===1){
        if(s.config.target==="outside")return result({...s,phase:3,outcome:false},"VPC 경로 없음","VPC의 local 경로는 다른 VPC나 Region으로 확장되지 않습니다.","bad");
        return result({...s,phase:2},"VPC local 경로",s.config.target==="same"?"같은 서브넷의 대상 ENI로 향합니다.":"같은 VPC 내부에서 다른 AZ의 서브넷으로 전달합니다.");
      }
      if(s.phase===2)return result({...s,phase:3,outcome:s.live},s.live?"목적지 ENI 도착":"목적지 연결 실패",s.live?"대상 EC2까지 사설 IPv4 패킷이 도착했습니다.":"대상 EC2를 이용할 수 없습니다.",s.live?"good":"bad");
      return result(s,"이동 중인 패킷 없음","패킷을 새로 출발시키세요.","wait");
    },
    view(s){
      const c=s.config;
      return {title:"Region → VPC → AZ별 Subnet",lanes:[
        {name:"Region R1 · VPC 학습망 (10.0.0.0/16)",layout:"zone",nodes:[["AZ-a · Subnet A","10.0.1.0/24 · EC2 A / ENI",c.target==="same"?"info":null],["AZ-b · Subnet B","10.0.2.0/24 · EC2 B / ENI",c.target==="cross"?"info":null],["Region R2 · 다른 VPC","별도 사설 네트워크",c.target==="outside"?"wait":null]]},
        {name:"사설 IPv4 패킷",flow:true,active:s.outcome===false?-1:s.phase-1,nodes:[["출발 ENI","10.0.1.10",s.phase===1?"info":null],["local","VPC 내부 경로",s.phase===2?"info":null],["대상 ENI",placements[c.target]+(s.live?"":" · 중단"),s.outcome===false?"bad":s.outcome?"good":null]]}],
        rows:[["ENI / EC2 AZ","AZ-"+c.eni+" / AZ-"+c.host],["보조 ENI 검사",s.form===null?"대기":s.form?"동일 AZ":"서로 다른 AZ"]]};
    },
    commands:[["aws ec2 describe-subnets",()=> "Subnet A  10.0.1.0/24  AZ-a\nSubnet B  10.0.2.0/24  AZ-b"],["aws ec2 describe-network-interfaces",s=>"보조 ENI AZ: "+s.config.eni+"\n대상 EC2 AZ: "+s.config.host+"\n모의 연결 검사: "+(s.form===null?"대기":s.form?"가능":"불가")]]
  };
});
