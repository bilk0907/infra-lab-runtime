"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const ips={primary:"192.0.2.10",secondary:"192.0.2.20",private:"10.1.0.10"};
  const base={resolver:"outside",association:"yes",record:"yes",fallback:"off",tier:"standard",policy:"weighted",weight:"50",draw:"49",ttl:"2"};
  function lookup(c, health){
    if(c.resolver==="inside"&&c.association==="yes"){
      if(c.record==="yes")return {source:"Private Hosted Zone",answer:ips.private};
      if(c.fallback==="off"||c.tier!=="advanced")return {source:"Private Hosted Zone",answer:"NXDOMAIN"};
    }
    if(c.policy==="failover"){
      if(health.primary)return {source:"Public · Failover primary",answer:ips.primary};
      if(health.secondary)return {source:"Public · Failover secondary",answer:ips.secondary};
      return {source:"Public · Failover 양쪽 비정상",answer:ips.primary};
    }
    const primary=Number(c.draw)<Number(c.weight);
    return {source:"Public · Weighted "+(primary?"primary":"secondary"),answer:primary?ips.primary:ips.secondary};
  }
  return {
    lookup,
    goal:"Public·Private Hosted Zone의 질의 범위, 가중치·Failover 응답과 재귀 리졸버 캐시의 TTL을 비교합니다.",
    scope:"단일 A 이름, VPC 내·외 두 독립 캐시, 구성 값 게시와 양수/음수 응답 TTL을 모의합니다. Public DNS fallback은 기본 OFF이며 ADVANCED 등급 Private Hosted Zone에서만 켤 수 있습니다. Failover 상태는 검사 결과를 주입합니다. 실제 확률·DNS 위임, Resolver 전달 규칙, alias 및 실제 음수 TTL 계산은 생략합니다.",
    reference:"https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/hosted-zone-private-public-dns-fallback.html",
    presets:[["0","외부 · Public Weighted"],["1","VPC · Private 레코드 누락"]],
    fields:[field("resolver","재귀 리졸버 위치",[["outside","VPC 외부"],["inside","VPC 내부"]]),field("association","Private Zone의 VPC 연결",[["yes","연결"],["no","연결 해제"]]),field("record","Private Zone의 A 레코드",[["yes","10.1.0.10"],["no","이름 없음"]]),field("tier","Private Zone 등급",[["standard","STANDARD"],["advanced","ADVANCED"]]),field("fallback","Public DNS fallback",[["off","OFF"],["on","ON"]]),field("policy","Public 라우팅 정책",[["weighted","Weighted"],["failover","Failover"]]),field("weight","Primary 가중치 (합계 100)",[["0","0"],["50","50"],["100","100"]]),field("draw","Weighted 모의 추첨 값",[["0","0"],["49","49"],["50","50"],["99","99"]]),field("ttl","예제 캐시 TTL",[["2","2틱"],["3","3틱"]])],
    actions:[["apply","Zone 정책 게시"],["query","DNS 질의","primary"],["tick","시간 +1","primary"],["flush","선택 리졸버 캐시 비우기"],["primary","Primary 검사 결과 전환","fault"],["secondary","Secondary 검사 결과 전환","fault"]],
    initial(p){return {config:p==="1"?{...base,resolver:"inside",record:"no"}:{...base},clock:0,cache:{},health:{primary:true,secondary:true},last:null};},
    step(s,a,draft){
      if(a==="apply"){
        if(draft.fallback==="on"&&draft.tier!=="advanced")return result(s,"ADVANCED 등급 필요","Public DNS fallback은 ADVANCED 등급의 Private Hosted Zone에서만 켤 수 있습니다.","bad");
        return result({...s,config:{...draft},last:null},"권한 서버 설정 게시","이미 저장된 재귀 리졸버 캐시는 TTL이 남은 동안 유지됩니다.");
      }
      if(a==="tick")return result({...s,clock:s.clock+1},"DNS 모의 시간 진행","만료된 캐시는 다음 질의에서 새 권한 응답으로 바뀝니다.");
      if(a==="flush"){
        const cache={...s.cache};
        delete cache[s.config.resolver];
        return result({...s,cache,last:null},"선택 리졸버 캐시 삭제","선택한 리졸버의 다음 요청은 권한 응답을 조회합니다.");
      }
      if(a==="primary"||a==="secondary"){
        return result({...s,health:{...s.health,[a]:!s.health[a]}},"Health Check 결과 변경",a+(s.health[a]?" 비정상":" 정상")+" · 캐시 TTL은 유지됩니다.",s.health[a]?"bad":"good");
      }
      const key=s.config.resolver,cached=s.cache[key];
      if(cached&&cached.expires>s.clock)return result({...s,last:cached},"캐시 응답",cached.answer+" · 남은 TTL "+(cached.expires-s.clock),cached.answer==="NXDOMAIN"?"wait":"good");
      const last={...lookup(s.config,s.health),expires:s.clock+Number(s.config.ttl)};
      return result({...s,last,cache:{...s.cache,[key]:last}},last.answer==="NXDOMAIN"?"권한 응답 NXDOMAIN":"새 권한 응답",last.source+" → "+last.answer,last.answer==="NXDOMAIN"?"bad":"good");
    },
    view(s){
      const c=s.config;
      const paths=[["외부 리졸버","Public DNS"],["VPC 내부 리졸버",c.association==="yes"?"Private Zone 연결":"Public DNS"],["마지막 응답",s.last?.answer??"없음",s.last?.answer==="NXDOMAIN"?"bad":s.last?"good":"wait"]];
      return {title:"Hosted Zone 분기와 재귀 캐시",lanes:[
        {name:"Hosted Zone · app.contoso.example",layout:"zone",nodes:[["Public Zone",c.policy==="weighted"?"Weighted":"Failover","info"],["Private Zone",c.record==="yes"?ips.private:"등록된 이름 없음",c.association==="yes"?"info":"wait"]]},
        {name:"리졸버별 경로와 응답",nodes:paths},
        {name:"캐시 슬롯",layout:"slots",nodes:[...["outside","inside"].map(key=>[key==="outside"?"VPC 외부":"VPC 내부",s.cache[key]?s.cache[key].answer+" · TTL "+Math.max(0,s.cache[key].expires-s.clock):"빈 캐시",s.cache[key]?.expires>s.clock?"good":"wait"]),["Primary / Secondary",Object.values(s.health).map(h=>h?"정상":"비정상").join(" / ")]]}],
        rows:[["Private Zone 등급 / Fallback",c.tier.toUpperCase()+" / "+c.fallback.toUpperCase()],["현재 시간",s.clock+"틱"],["마지막 권한 소스",s.last?.source??"질의 대기"]]};
    },
    commands:[["aws route53 list-hosted-zones",s=>"Public example zone\nPrivate example zone · VPC association: "+s.config.association+" · Tier: "+s.config.tier.toUpperCase()],["aws route53 list-resource-record-sets --hosted-zone-id <lab-zone-id>",s=>"Public · app.contoso.example. A / "+s.config.policy+"\nPrivate · "+(s.config.record==="yes"?"A 10.1.0.10":"레코드 없음")],["dig app.contoso.example A",s=>s.last?"모의 최종 응답 "+s.last.answer+" · TTL "+Math.max(0,s.last.expires-s.clock):"질의 미실행"]]
  };
});
