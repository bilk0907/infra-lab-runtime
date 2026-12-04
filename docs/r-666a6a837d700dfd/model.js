"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const values=[0,1,2,3,4,5,6].map(n=>[String(n),String(n)]);
  const base={min:"1",desired:"2",max:"4",load:"low"};
  const active = id => ({id,stage:"InService",health:"Healthy",up:true});
  function tick(s) {
    const desired=Number(s.config.desired);
    const counts=s.instances.filter(i=>i.health==="Healthy").length;
    const unhealthy=s.instances.find(i=>i.health==="Unhealthy");
    if(unhealthy){
      const instances=s.instances.filter(i=>i!==unhealthy);
      return result({...s,instances},"장애 인스턴스 제거",unhealthy.id+"가 제거됐습니다. 다음 조정으로 용량을 보충합니다.","bad");
    }
    if(counts<desired){
      const next=s.next+1;
      return result({...s,next,instances:[...s.instances,{id:"i-demo-"+next,stage:"Pending",health:"Healthy",up:true}]},"Pending 인스턴스 시작","인스턴스가 기동 중이며 아직 InService가 아닙니다.");
    }
    if(counts>desired){
      return result({...s,instances:s.instances.slice(0,-1)},"목표에 맞춰 축소","마지막 데모 인스턴스를 종료했습니다.");
    }
    if(s.instances.some(i=>i.stage==="Pending")){
      return result({...s,instances:s.instances.map(i=>({...i,stage:"InService"}))},"기동 완료 · InService","대기 중인 인스턴스가 서비스 상태로 전환됐습니다.","good");
    }
    return result(s,"목표 용량 유지","현재 인스턴스가 목표 용량을 충족합니다.","good");
  }
  return {
    goal:"Min·Desired·Max, 장애 감지, Pending과 InService를 분리하여 Auto Scaling Group의 용량 조정을 진행합니다.",
    scope:"단일 인스턴스 가중치와 예제 CPU 목표 정책을 사용합니다. EC2/ELB 상태 판정을 사용자가 한 단계씩 확인합니다. 온디맨드 용량 부족, AZ 균형, 보호, 종료 정책, 실제 기간·워밍업과 동시 교체는 생략합니다.",
    reference:"https://docs.aws.amazon.com/autoscaling/ec2/userguide/asg-capacity-limits.html",
    presets:[["0","Min 1 · Desired 2 · Max 4"],["1","Min 1 · Desired 1 · Max 1"]],
    fields:[field("min","최소 용량",values),field("desired","목표 용량",values),field("max","최대 용량",values),field("load","요청 시 모의 CPU 부하",[["low","유지 범위"],["high","확장 필요"],["down","축소 조건 충족"]])],
    actions:[["apply","ASG 초안 적용"],["scale","스케일링 정책 평가"],["fault","첫 인스턴스 장애·복구","fault"],["health","Health Check","primary"],["tick","용량 조정 1단계","primary"]],
    initial(p){return {config:p==="1"?{...base,desired:"1",max:"1"}:{...base},instances:p==="1"?[active("i-demo-1")]:[active("i-demo-1"),active("i-demo-2")],next:p==="1"?1:2};},
    step(s,a,draft){
      if(a==="apply"){
        if(Number(draft.min)>Number(draft.desired)||Number(draft.desired)>Number(draft.max))return result(s,"용량 설정 거부","Min ≤ Desired ≤ Max 조건을 확인하세요.","bad");
        return result({...s,config:{...draft}},"ASG 설정 적용","목표 용량은 저장됐습니다. 실제 인스턴스는 조정 단계에서 바뀝니다.");
      }
      if(a==="scale"){
        const c=s.config;
        const current=Number(c.desired),delta=c.load==="high"?1:c.load==="down"?-1:0;
        const desired=Math.min(Number(c.max),Math.max(Number(c.min),current+delta));
        return result({...s,config:{...c,desired:String(desired)}},desired===current?"스케일링 목표 유지":"스케일링 목표 조정","Desired "+current+" → "+desired+" · Min/Max 경계 적용");
      }
      if(a==="fault"){
        if(!s.instances.length||s.instances[0].stage!=="InService")return result(s,"장애 주입 대상 없음","서비스 상태의 첫 인스턴스가 필요합니다.","wait");
        const [first,...rest]=s.instances;
        return result({...s,instances:[{...first,up:!first.up},...rest]},"인스턴스 실제 상태 변경",first.id+(first.up?" 응답 중단":" 응답 복구")+" · ASG 판단은 검사 후 바뀝니다.",first.up?"bad":"good");
      }
      if(a==="health"){
        const instances=s.instances.map(i=>i.stage==="InService"&&!i.up?{...i,health:"Unhealthy"}:i);
        return result({...s,instances},"ASG 상태 확인 완료",instances.filter(i=>i.health==="Unhealthy").length+"개 Unhealthy 검사 결과 · 교체 대기");
      }
      return tick(s);
    },
    view(s){
      const c=s.config;
      return {title:"목표 용량과 실제 인스턴스 상태",lanes:[
        {name:"Auto Scaling Group 용량",layout:"slots",nodes:[["Min",c.min],["Desired",c.desired,"info"],["Max",c.max],["InService",String(s.instances.filter(i=>i.stage==="InService").length),"good"]]},
        {name:"인스턴스 슬롯",layout:"slots",nodes:s.instances.length?s.instances.map(i=>[i.id,i.stage+" · "+i.health+" · "+(i.up?"응답":"중단"),i.health==="Unhealthy"||!i.up?"bad":i.stage==="Pending"?"wait":"good"]):[["빈 그룹","실제 용량 0"]]}],
        rows:[["전체 보유 인스턴스",String(s.instances.length)],["다음 단계","Health Check로 장애를 확인하고 조정 단계로 목표에 수렴합니다."]]};
    },
    commands:[["aws autoscaling describe-auto-scaling-groups",s=>"MinSize: "+s.config.min+"\nDesiredCapacity: "+s.config.desired+"\nMaxSize: "+s.config.max+"\n"+s.instances.map(i=>i.id+"  "+i.stage+"  "+i.health).join("\n")],["aws autoscaling describe-scaling-activities",s=>"모의 조정 상태 · 인스턴스 "+s.instances.length+" / 목표 "+s.config.desired]]
  };
});
