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
 title:"Rolling Update · Rollback",goal:"새 ReplicaSet의 준비 상태와 가용 복제 수를 비교하고 실패 시 명시적으로 이전 템플릿으로 되돌립니다.",visual:"구·신 버전과 Rolling Update 진행",
 scope:"복제 3개, maxSurge=1, maxUnavailable=0, 다음 tick의 readiness를 모의합니다. 두 템플릿만 표시하고 진행 기한·minReadySeconds·실제 revision GC는 생략합니다. 실패 시 자동 롤백은 하지 않습니다.",
 ref:"https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",commands:["kubectl rollout status deployment/demo","kubectl rollout history deployment/demo","kubectl get replicasets"],rel:[2,6,11],
 notes:"v2를 적용하고 준비 실패를 주입하세요. 기존 Ready 수가 유지되는지 본 뒤 되돌리기를 실행합니다. 장애를 끄고 v2를 다시 적용해 새 버전으로 깔끔하게 교체하세요.",
 presets:[["기존 v1 세 개",{version:"v1"}]],fields:[choice("version","목표 Pod 템플릿",["v1","v1"],["v2","v2"])],
 actions:[["tick","롤아웃 한 단계"],["fault","v2 준비 장애 ON/OFF"],["undo","이전 템플릿으로 Rollback"]],
 seed(){return {target:"v1",prior:"v2",slots:["v1","v1","v1"],pending:null,fault:false};},
 apply(s,old,out){if(s.spec.version!==old.target){s.prior=old.target;s.target=s.spec.version;}return out("good","새 목표 템플릿 저장","현재 Ready 복제본은 아직 유지됩니다.");},
 step(s,k,out){
  if(k==="fault"){s.fault=!s.fault;return out("warn",s.fault?"v2 준비 장애 주입":"v2 준비 장애 해제","다음 단계에서 검사 결과를 관측하세요.");}
  if(k==="undo"){[s.prior,s.target]=[s.target,s.prior];s.spec.version=s.target;return out("good","이전 템플릿 목표로 전환","조정 루프가 기존과 새 ReplicaSet을 다시 맞춥니다.");}
  if(s.pending&&s.pending!==s.target){s.pending=null;return out("good","이전 시도의 미준비 Pod 제거","동시에 네 개를 초과하지 않습니다.");}
  if(s.pending){
   if(s.pending==="v2"&&s.fault)return out("bad","새 Pod 미준비 · 진행 중단","준비된 기존 Pod를 유지합니다. 장애를 수정하거나 Rollback을 실행하세요.");
   const i=s.slots.findIndex(x=>x!==s.target);
   if(i>=0)s.slots[i]=s.pending;
   s.pending=null;return out("good","새 Pod Ready · 이전 Pod 제거","준비된 복제본 3개를 유지합니다.");
  }
  if(s.slots.every(x=>x===s.target))return out("good","롤아웃 완료","모든 Ready Pod가 목표 템플릿을 사용합니다.");
  s.pending=s.target;return out("good","Surge Pod 생성","Ready 3개와 준비 중 1개가 관측됩니다.");
 },
 view(s){return [["lanes",[["Ready Pod",s.slots.map((v,i)=>["pod "+(i+1)+" · "+v,"good"])],["Surge / 준비 중",s.pending?[[s.pending,s.fault&&s.pending==="v2"?"bad":"warn"]]:["없음"]]]],["tiles",[["목표 템플릿",s.target],["가용 복제",s.slots.length+" / 3"],["이전 템플릿",s.prior]]]];},
 probe(s,c){return c.includes("history")?"[모의] previous="+s.prior+" / desired="+s.target:"READY v1="+s.slots.filter(x=>x==="v1").length+" v2="+s.slots.filter(x=>x==="v2").length+"\nUNREADY="+(s.pending??"0");}
});
