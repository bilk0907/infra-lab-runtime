"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={sg:"yes",inbound:"yes",outbound:"range",port:"55000"};
  function ingress(c) {
    if(c.inbound==="deny")return ["인바운드 NACL 차단","낮은 번호의 TCP 443 DENY가 뒤의 ALLOW보다 먼저 일치합니다.","bad"];
    if(c.sg==="no")return ["인바운드 SG 차단","대상 ENI에 새 TCP 443 연결을 허용하는 SG 규칙이 없습니다.","bad"];
    return ["요청 통과 · 흐름 추적","대상 측 NACL과 SG가 요청을 허용했습니다.","good"];
  }
  function egress(c) {
    const p=Number(c.port);
    const ok=c.outbound==="range"&&p>=49152&&p<=65535;
    return ok?["응답 도착","추적된 응답은 SG가 허용하고 NACL은 반환 포트의 규칙에 일치합니다.","good"]:["반환 포트 NACL 차단","SG가 응답을 허용해도 대상 서브넷 아웃바운드 NACL이 클라이언트 포트를 따로 평가합니다.","bad"];
  }
  return {
    ingress,egress,
    goal:"ENI에서 Stateful SG를, 서브넷 경계에서 Stateless NACL을 비교하고 반환 TCP 포트 경계를 시험합니다.",
    scope:"별도 서브넷의 클라이언트와 서버, 신규 TCP 443 흐름입니다. 클라이언트 측 제어는 통과로 가정합니다. 반환 포트 49152–65535는 예제 클라이언트 범위이며 운영체제별로 달라집니다. SG 추적 예외·시간 초과와 세션 재사용은 생략합니다.",
    reference:"https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html",
    presets:[["0","반환 임시 포트 허용"],["1","아웃바운드 NACL 누락"]],
    fields:[field("sg","SG TCP 443 인바운드",[["yes","허용"],["no","허용 규칙 없음"]]),field("inbound","NACL 인바운드",[["yes","120 ALLOW 443"],["deny","100 DENY 443 → 120 ALLOW 443"]]),field("outbound","NACL 아웃바운드 반환 규칙",[["range","아웃바운드 TCP 49152–65535 허용"],["none","아웃바운드 허용 없음"]]),field("port","클라이언트 TCP 포트",[["55000","55000"],["49151","49151"],["49152","49152"],["65535","65535"]])],
    actions:[["apply","정책 초안 적용"],["request","신규 요청","primary"],["reply","추적된 응답 전송","primary"]],
    initial(p){return {config:{...base,outbound:p==="1"?"none":"range"},tracked:false,stage:"대기",tone:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},tracked:false,stage:"대기",tone:null},"정책 적용 완료","다음 신규 흐름에 적용합니다. 모의 추적은 초기화됩니다.");
      if(a==="reply"&&!s.tracked)return result(s,"응답 흐름 없음","허용된 신규 요청 후 응답을 실행하세요.","wait");
      const v=a==="request"?ingress(s.config):egress(s.config);
      return result({...s,tracked:a==="request"?v[2]==="good":s.tracked,stage:v[0],tone:v[2]},...v);
    },
    view(s){
      const c=s.config;
      const back=s.stage==="응답 도착"||s.stage==="반환 포트 NACL 차단";
      return {title:"서브넷 경계와 ENI 경계",lanes:[
        {name:back?"응답 · 출발 443 / 목적지 "+c.port:"요청 · 출발 "+c.port+" / 목적지 443",flow:true,active:s.stage==="대기"?-1:1,nodes:back?[["서버","TCP 443"],["SG",s.tracked?"추적 응답 통과":"미추적","good"],["NACL",s.stage,s.tone],["클라이언트","TCP "+c.port]]:[["클라이언트","TCP "+c.port],["NACL",c.inbound==="deny"?"100 DENY 우선":"120 ALLOW",s.stage.includes("인바운드 NACL")?"bad":null],["SG",c.sg==="yes"?"443 허용":"허용 없음",s.stage.includes("인바운드 SG")?"bad":null],["서버","TCP 443",s.tracked?"good":null]]},
        {name:"대상 서브넷 NACL 규칙",layout:"rules",nodes:[["인바운드",c.inbound==="deny"?"100 DENY → 120 ALLOW":"120 ALLOW TCP 443"],["아웃바운드",c.outbound==="range"?"120 ALLOW TCP 49152–65535":"기본 DENY"],["미일치","* DENY"]]}],
        rows:[["SG 추적",s.tracked?"신규 요청 허용":"없음"],["마지막 검사",s.stage]]};
    },
    commands:[["aws ec2 describe-security-groups",s=>"대상 SG · TCP 443: "+(s.config.sg==="yes"?"Ingress Allow":"허용 규칙 없음")+"\n모의 추적: "+s.tracked],["aws ec2 describe-network-acls",s=>"Ingress: "+s.config.inbound+"\nEgress: "+(s.config.outbound==="range"?"TCP 49152–65535":"기본 DENY")]]
  };
});
