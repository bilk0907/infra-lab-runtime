"use strict";
function lab(config) {
  window.labModel={
    ...config,
    scope:"Kubernetes v1.34의 표준 API를 가정합니다. "+config.scope,
    actions:[["apply","설정 초안 적용"],...config.actions],
    init(spec) {
      return {spec:{...spec},...config.seed(spec)};
    },
    act(old,key,values) {
      const state=structuredClone(old);
      const msg=(tone,title,body)=>({state,msg:[tone,title,body]});
      if(key==="apply"){
        for(const [name,label,options] of config.fields){
          const value=values[name];
          if(Array.isArray(options)?!options.some(([v])=>v===value):!Number.isInteger(value)||value<options.min||value>options.max)
            throw Error(label+" 값이 범위를 벗어났습니다.");
        }
        state.spec={...values};
        if(config.apply)return config.apply(state,old,msg);
        return msg("good","설정 적용 완료","새 설정이 저장됐습니다. 관측 상태는 다음 단계에서 확인하세요.");
      }
      return config.step(state,key,msg);
    }
  };
}
const choice=(key,title,...options)=>[key,title,options];
const range=(key,title,min,max)=>[key,title,{min,max}];
const normal=["on","정상"], off=["off","장애"];
const yes=["yes","예"], no=["no","아니요"];

lab({
 title:"HPA 오토스케일링",goal:"HPA 목표 복제 수, 관측된 현재 복제 수, 트래픽을 받을 Ready 복제 수를 단계별로 비교합니다.",visual:"CPU 사용률 → HPA 권고 → Deployment",
 scope:"autoscaling/v2의 CPU 사용률 모형입니다. 모든 Pod가 Ready이고 동일한 표본이 있을 때 ceil(현재 복제 수 × 현재 CPU 사용률 ÷ 목표 사용률)을 적용합니다. 허용 오차는 10%, 범위는 1~8개입니다. 축소는 낮은 권고 2회 연속으로 모의합니다. 준비 중에는 재계산을 보류하며 실제 HPA의 결측·미준비 지표 보정, 안정화 시간 창, 스케일링 정책과 복수 지표는 생략합니다.",
 ref:"https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/",commands:["kubectl get hpa demo","kubectl describe hpa demo"],rel:[2,14],
 notes:"요청 200m, 사용 160m, 목표 50% 예시에서 HPA 계산을 누르세요. 목표 4개가 기록됩니다. Deployment 단계 진행을 한 번 누르면 현재 4개·Ready 2개, 한 번 더 누르면 Ready 4개입니다. 지표 수집 장애와 축소 안정화도 확인하세요.",
 presets:[["사용률 80%에서 목표 50%",{request:200,usage:160,target:50}]],
 fields:[range("request","Pod CPU request (m, 0=누락)",0,1000),range("usage","Pod당 샘플 CPU (m)",0,1000),range("target","CPU 목표 (%)",10,100)],
 actions:[["measure","HPA 지표 조정"],["reconcile","Deployment 단계 진행"],["fault","Metrics 수집 장애 ON/OFF"]],
 seed(){return {desired:2,current:2,ready:2,metrics:true,util:null,low:0};},
 step(s,k,out){
  if(k==="fault"){
   s.metrics=!s.metrics;s.low=0;s.util=null;
   return out("warn",s.metrics?"지표 수집 복구":"지표 수집 중단","현재 복제 수와 목표는 유지됩니다.");
  }
  if(k==="reconcile"){
   if(s.current!==s.desired){
    s.current=s.desired;s.ready=Math.min(s.ready,s.current);
    return out("good","현재 복제 수 갱신","현재 "+s.current+"개 · Ready "+s.ready+"개. 새 Pod의 준비는 다음 단계입니다.");
   }
   if(s.ready!==s.current){s.ready=s.current;return out("good","Ready 관측 갱신","Ready "+s.ready+"개");}
   return out("good","Deployment 상태 일치","현재 "+s.current+"개 · Ready "+s.ready+"개.");
  }
  if(!s.metrics||!s.spec.request){s.util=null;s.low=0;return out("bad","CPU 사용률 평가 불가",s.metrics?"CPU request가 필요합니다.":"Metrics API를 확인하세요.");}
  if(s.ready!==s.current){s.util=null;s.low=0;return out("warn","Pod 준비 대기","이 모형은 모든 현재 Pod의 정상 표본이 모일 때까지 기존 목표를 유지합니다.");}
  const numerator=s.spec.usage*100, denominator=s.spec.request*s.spec.target;
  const ratio=numerator/denominator;
  s.util=Math.round(numerator/s.spec.request);
  const target=Math.max(1,Math.min(8,Math.ceil(s.current*numerator/denominator)));
  if(Math.abs(ratio-1)<=.10000001||target===s.desired){s.low=0;return out("good","권고 유지","허용 오차 또는 최소·최대 경계입니다.");}
  if(target<s.desired&&++s.low<2)return out("warn","축소 안정화 대기","낮은 권고가 연속으로 관측되는지 확인합니다.");
  s.low=0;s.desired=target;return out("good","HPA 목표 복제 수 갱신","목표 "+target+"개 · 현재 "+s.current+"개 · Ready "+s.ready+"개.");
 },
 view(s){
  return [["tiles",[["관측 CPU 사용률",s.util===null?"미관측":s.util+"%"],["목표 CPU 사용률",s.spec.target+"%"],["현재 복제 수 (Current)",String(s.current)],["Ready 복제 수",String(s.ready)],["목표 복제 수 (Desired)",String(s.desired)]]],
          ["meters",[["현재",s.current,8,""],["Ready",s.ready,8,""],["목표",s.desired,8,""]]]];
 },
 probe(s,c){
  const summary="NAME TARGETS MINPODS MAXPODS REPLICAS\ndemo "+(s.util===null?"<unknown>":s.util+"%")+"/"+s.spec.target+"% 1 8 "+s.current;
  return c.includes("describe")?summary+"\n[모의] Current="+s.current+" · Ready="+s.ready+" · Desired="+s.desired:summary;
 }
});
