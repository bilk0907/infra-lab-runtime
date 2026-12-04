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
 title:"PV · PVC · StorageClass",goal:"프로비저닝·바인딩 조건을 바꾸고 PVC 삭제 이후 PV와 데이터가 어떻게 남는지 비교합니다.",visual:"StorageClass → PVC ↔ PV → Pod",
 scope:"CSI 동적 프로비저닝, 단일 PVC/PV와 한 Pod를 모의합니다. 선택한 회수 정책을 PV 생성 시 고정합니다. In-use protection, finalizer·토폴로지 스케줄러 및 실제 CSI 호출은 상태로만 요약합니다.",
 ref:"https://kubernetes.io/docs/concepts/storage/persistent-volumes/",commands:["kubectl get pvc,pv","kubectl get storageclass demo -o yaml","kubectl describe pvc data"],rel:[2,10],
 notes:"WaitForFirstConsumer로 PVC를 요청하고 Pending을 관측하세요. Pod를 요청한 뒤 다음 단계로 바인딩합니다. Pod를 제거한 뒤 PVC를 삭제하고 Retain과 Delete의 차이를 반복하세요.",
 presets:[["WaitForFirstConsumer · Retain",{binding:"wait",policy:"retain",driver:"yes"}]],
 fields:[choice("binding","바인딩 시점",["wait","WaitForFirstConsumer"],["now","Immediate"]),choice("policy","회수 정책",["retain","Retain"],["delete","Delete"]),choice("driver","CSI 공급 여부",yes,no)],
 actions:[["claim","새 PVC 요청"],["pod","Pod 연결/제거"],["tick","프로비저닝 진행"],["write","볼륨 기록"],["delete","PVC 삭제"]],
 seed(){return {pvc:"없음",pv:"없음",data:0,pod:false,plan:null};},
 step(s,k,out){
  if(k==="claim"){
   if(s.pvc!=="없음")return out("warn","PVC가 이미 있음","먼저 기존 PVC를 정리하세요.");
   if(s.pv==="Released")return out("warn","이전 Retain PV가 남음","실습 초기화로 새 회차를 만들 수 있습니다.");
   s.pvc="Pending";s.plan={...s.spec};return out("good","PVC Pending","이 요청은 생성 시 설정을 보존합니다.");
  }
  if(k==="pod"){s.pod=!s.pod;return out("good",s.pod?"소비 Pod 요청":"Pod 참조 제거","PVC 바인딩은 제어 작업에서 확인하세요.");}
  if(k==="tick"){
   if(s.pvc!=="Pending")return out("warn","대기 PVC 없음","생성된 PVC는 이미 바인딩됐거나 없습니다.");
   if(s.plan.binding==="wait"&&!s.pod)return out("warn","소비 Pod 대기","WaitForFirstConsumer가 Pod 요청을 기다립니다.");
   if(s.spec.driver==="no")return out("bad","프로비저너 없음","CSI를 사용 가능으로 적용하고 다음 단계를 진행하세요.");
   s.pvc=s.pv="Bound";return out("good","PVC와 PV 바인딩","이제 Pod에서 사용할 수 있습니다.");
  }
  if(k==="write"){if(!s.pod||s.pvc!=="Bound")return out("bad","쓸 수 있는 볼륨 없음","Pod 연결과 PV 바인딩을 확인하세요.");s.data++;return out("good","볼륨 기록","기록 "+s.data+"개");}
  if(s.pvc==="없음")return out("warn","삭제할 PVC 없음","새 PVC를 요청하세요.");
  if(s.pod)return out("bad","Pod 참조로 삭제 대기","먼저 소비 Pod를 제거하세요.");
  s.pvc="없음";
  if(s.pv==="Bound"&&s.plan.policy==="retain"){s.pv="Released";return out("warn","Retain · 데이터 유지","PV가 Released 상태로 남았습니다.");}
  s.pv="없음";s.data=0;return out("good","PVC 정리 완료","Delete 모형에서는 PV와 백엔드 데이터도 제거됩니다.");
 },
 view(s){return [["tree",[["StorageClass demo",s.spec.binding+" · "+s.spec.policy,"",[["PVC data",s.pvc,"",[["PV demo",s.pv+" · 기록 "+s.data+"개",s.pv==="Bound"?"good":s.pv==="Released"?"warn":""]]],["Pod",s.pod?"볼륨 참조":"없음"]]]]],["text","요청 시 회수 정책 "+(s.plan?.policy??"—")]];},
 probe(s,c){if(c.includes("storageclass"))return "volumeBindingMode: "+(s.spec.binding==="wait"?"WaitForFirstConsumer":"Immediate")+"\nreclaimPolicy: "+(s.spec.policy==="retain"?"Retain":"Delete");return "PVC data: "+s.pvc+"\nPV demo: "+s.pv+"\n[모의] records: "+s.data;}
});
