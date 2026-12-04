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
 title:"Pod · ReplicaSet · Deployment",goal:"Deployment의 목표 복제 수를 적용하고 ReplicaSet이 소유한 Pod가 비동기로 조정되는 과정과 재생성을 확인합니다.",visual:"소유 관계와 Pod ID의 변화",
 scope:"한 버전의 Deployment와 ReplicaSet만 표시합니다. 스케줄링 성공, 단계당 한 Pod 변경, Pod의 다음 단계 Ready를 가정하며 실제 종료 유예는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",commands:["kubectl get deploy,rs,pods","kubectl get pod -o custom-columns=NAME:.metadata.name,OWNER:.metadata.ownerReferences[0].name"],rel:[1,6,7],
 notes:"목표를 3으로 바꾼 뒤 적용하세요. 아직 Ready 수는 그대로입니다. 조정 단계를 진행하고 첫 Pod를 삭제해 새로운 ID로 복구되는지 관찰하세요.",
 presets:[["Deployment 복제본 2개",{replicas:2}]],fields:[range("replicas","목표 복제 수",0,5)],
 actions:[["tick","조정 루프 한 단계"],["delete","첫 Pod 삭제"]],
 seed(){return {pods:[{id:1,ready:true},{id:2,ready:true}],next:3};},
 step(s,k,out){
  if(k==="delete"){if(!s.pods.length)return out("warn","삭제할 Pod 없음","목표 수를 늘리고 조정 단계를 실행하세요.");const id=s.pods.shift().id;return out("warn","Pod 삭제 관측","pod-"+id+"를 제거했습니다.");}
  if(s.pods.length>s.spec.replicas){s.pods.pop();return out("good","ReplicaSet 축소","목표 수를 향해 Pod 하나를 제거했습니다.");}
  const starting=s.pods.find(p=>!p.ready);
  if(starting){starting.ready=true;return out("good","새 Pod Ready","pod-"+starting.id+"가 Ready로 바뀌었습니다.");}
  if(s.pods.length<s.spec.replicas){s.pods.push({id:s.next++,ready:false});return out("good","ReplicaSet이 Pod 생성","새 UID를 모의하며 처음에는 준비 중입니다.");}
  return out("good","목표 복제 수 충족","추가 생성하지 않습니다.");
 },
 view(s){return [["tree",[["Deployment demo","목표 "+s.spec.replicas,"",[["ReplicaSet demo-v1","소유 Pod "+s.pods.length,"",s.pods.map(p=>["pod-"+p.id,p.ready?"Ready":"Pending",p.ready?"good":"warn"])]]]]],["text","관측 Ready "+s.pods.filter(p=>p.ready).length]];},
 probe(s,c){if(c.includes("OWNER"))return "NAME    OWNER\n"+s.pods.map(p=>"pod-"+p.id+"   demo-v1").join("\n");return "deployment/demo: READY "+s.pods.filter(p=>p.ready).length+"/"+s.spec.replicas+"\nreplicaset/demo-v1: CURRENT "+s.pods.length;}
});
