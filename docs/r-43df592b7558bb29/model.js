"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={kind:"alb",path:"api",flow:"two",tick:"2"};
  const names={a:"EC2 A",b:"EC2 B"};
  const targets=()=>Object.fromEntries(["a","b"].map(id=>[id,{up:true,healthy:true,streak:0}]));
  function dispatch(c, group, cursor){
    if(c.kind==="alb"&&c.path==="unknown")return {title:"ALB 기본 HTTP 404",detail:"경로가 규칙에 일치하지 않아 기본 고정 응답이 반환됩니다.",tone:"bad",cursor};
    const health=Object.keys(group).filter(id=>group[id].healthy);
    const candidates=health.length?health:Object.keys(group);
    const failOpen=health.length===0;
    const key=c.kind==="alb"?cursor:Number(c.flow==="two");
    const id=candidates[key%candidates.length];
    const name=c.kind==="alb"?(c.path==="api"?"tg-api":"tg-assets"):"tg-tcp";
    const route=(failOpen?"Fail-open · ":"")+name+" → "+names[id];
    return {title:group[id].up?"대상 응답 성공":"대상 연결 실패",detail:route,tone:group[id].up?"good":"bad",id,failOpen,cursor:c.kind==="alb"?cursor+1:cursor};
  }
  return {
    dispatch,
    goal:"ALB의 HTTP 경로 분기와 NLB의 연결별 대상 고정을 비교하며 Health Check의 인식 지연을 확인합니다.",
    scope:"두 AZ의 등록된 대상 두 개, 교차 영역 전달 가능, ALB 라운드로빈 및 NLB TCP 연결의 교육용 해시를 모델링합니다. 대상 그룹은 이 예제에서 같은 상태를 공유합니다. 기존 연결 종료, 실제 해시·간격, zonal DNS 및 추가 Fail-open 임계값은 제외합니다.",
    reference:"https://docs.aws.amazon.com/elasticloadbalancing/latest/network/target-group-health-checks.html",
    presets:[["0","ALB HTTP 경로"],["1","NLB TCP 연결"]],
    fields:[field("kind","로드 밸런서 종류",[["alb","ALB HTTP"],["nlb","NLB TCP"]]),field("path","HTTP 요청 경로",[["api","/api/items"],["assets","/assets/logo"],["unknown","/unknown"]]),field("flow","NLB 신규 흐름 키",[["one","192.0.2.10:51000"],["two","192.0.2.10:51001"]]),field("tick","상태 전환 연속 검사",[["2","2회"],["3","3회"]])],
    actions:[["apply","리스너 초안 적용"],["send","요청·신규 연결","primary"],["health","Health Check 1회","primary"],["a","EC2 A 장애·복구","fault"],["b","EC2 B 장애·복구","fault"]],
    initial(p){return {config:{...base,kind:p==="1"?"nlb":"alb"},targets:targets(),cursor:0,last:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},cursor:0,last:null},"리스너 설정 적용","새 요청부터 리스너·흐름 설정을 사용합니다.");
      if(a==="a"||a==="b"){
        const old=s.targets[a];
        const next={...old,up:!old.up,streak:0};
        return result({...s,targets:{...s.targets,[a]:next}},"대상 실제 상태 변경",names[a]+(next.up?" 응답 복구":" 응답 중단")+" · LB 상태는 별도 판정",next.up?"good":"bad");
      }
      if(a==="health"){
        const updates=Object.fromEntries(Object.entries(s.targets).map(([id,t])=>{
          if(t.up===t.healthy)return [id,{...t,streak:0}];
          const streak=t.streak+1;
          return [id,streak>=Number(s.config.tick)?{...t,healthy:t.up,streak:0}:{...t,streak}];
        }));
        return result({...s,targets:updates},"Health Check 진행",Object.entries(updates).map(([id,t])=>names[id]+" "+(t.healthy?"healthy":"unhealthy")).join(" · "));
      }
      const last=dispatch(s.config,s.targets,s.cursor);
      return result({...s,last,cursor:last.cursor},last.title,last.detail,last.tone);
    },
    view(s){
      const c=s.config;
      return {title:c.kind==="alb"?"HTTP 리스너와 대상 그룹":"TCP 연결 키와 대상",lanes:[
        {name:"클라이언트 연결 흐름",flow:true,active:s.last?.id?1:-1,nodes:[["클라이언트",c.kind==="alb"?"/"+c.path:"Flow "+c.flow],["리스너",c.kind==="alb"?"HTTP 경로 규칙":"TCP 신규 흐름 해시","info"],["최근 대상",s.last?.detail??"전달 대기",s.last?.tone??"wait"]]},
        {name:"등록된 EC2 대상 · 실제 상태와 LB 관측",layout:"slots",nodes:Object.entries(s.targets).map(([id,t])=>[names[id],(t.up?"응답 가능":"응답 중단")+" / "+(t.healthy?"healthy":"unhealthy")+" · 전환 "+t.streak+"/"+c.tick,t.up!==t.healthy?"wait":t.healthy?"good":"bad"])}],
        rows:[["전체 unhealthy일 때","등록 대상에 Fail-open · 응답 성공 보장 없음"],["마지막 결과",s.last?.title??"대기"]]};
    },
    commands:[["aws elbv2 describe-listeners --load-balancer-arn <lab-lb-arn>",s=>s.config.kind==="alb"?"HTTP /api* → tg-api, /assets* → tg-assets, 기본 고정 404":"TCP → tg-tcp"],["aws elbv2 describe-target-health --target-group-arn <lab-target-group-arn>",s=>Object.entries(s.targets).map(([id,t])=>names[id]+" "+(t.healthy?"healthy":"unhealthy")).join("\n")]]
  };
});
