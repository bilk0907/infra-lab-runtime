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

const hops=["API 접수·etcd 저장","Deployment Controller의 Pod 생성","Scheduler의 Node 바인딩","kubelet의 컨테이너 실행","API의 Ready 관측"];
lab({
 title:"Kubernetes 아키텍처",goal:"목표 복제 수가 API와 etcd에 저장된 뒤 제어 루프와 노드에서 관측되는 흐름을 단계별로 비교합니다.",visual:"API 요청과 제어 루프",
 scope:"단일 Deployment의 첫 Pod 흐름을 압축했습니다. 실제 Watch 재시도, ReplicaSet 중간 호출, HA, 네트워크 프로그래밍은 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/architecture/",commands:["kubectl get deployment,pods -o wide","kubectl get events --sort-by=.metadata.creationTimestamp"],rel:[2,10],
 notes:"복제 수를 변경하고 초안을 적용한 뒤 다음 제어 단계를 진행하세요. etcd 기록 장애 전후의 저장값을 비교하고, Scheduler 중단을 복구한 뒤 기존 요청을 이어가세요.",
 presets:[["정상 제어 루프",{replicas:2}]],
 fields:[range("replicas","목표 복제 수",1,4)],
 actions:[["tick","다음 제어 단계"],["etcd","etcd 쓰기 장애/복구"],["scheduler","Scheduler 장애/복구"]],
 seed(spec){return {accepted:spec.replicas,ready:1,step:1,etcd:true,scheduler:true,last:"정상"};},
 apply(s,old,out){
  if(!s.etcd){s.spec={...old.spec};return out("bad","etcd 쓰기 실패","API가 새 목표 상태를 저장하지 못했습니다.");}
  s.accepted=s.spec.replicas;s.step=0;return out("good","API·etcd에 목표 저장","실제 Ready 수는 이전 관측값입니다.");
 },
 step(s,k,out){
  if(k==="etcd"||k==="scheduler"){s[k]=!s[k];return out(s[k]?"good":"warn",s[k]?"구성요소 복구":"구성요소 장애",k+" · "+(s[k]?"정상":"중단"));}
  if(!s.etcd)return out("bad","API 저장 경로 중단","이 모형의 제어 작업은 etcd 복구를 기다립니다.");
  if(s.step>=5)return out("good","목표 상태 관측 완료","Ready "+s.ready);
  if(s.step===2&&!s.scheduler)return out("bad","Pod가 미배치 상태","Scheduler가 Node 바인딩을 완료하지 못했습니다.");
  const title=hops[s.step++];
  if(s.step===5)s.ready=s.accepted;
  return out("good",title,"저장 목표 "+s.accepted+" · 관측 Ready "+s.ready);
 },
 view(s){return [["flow",hops.map((name,i)=>[name,i<s.step?"처리 완료":i===s.step?"다음 단계":"대기",i+1===s.step?"good":""])],["tiles",[["etcd",s.etcd?"쓰기 가능":"쓰기 불가"],["Scheduler",s.scheduler?"정상":"중단"],["저장 목표 / Ready",s.accepted+" / "+s.ready]]]];},
 probe(s,c){return c.includes("events")?"[모의] "+(s.step?hops[s.step-1]:"API 요청 저장")+"\nscheduler: "+(s.scheduler?"available":"unavailable"):"NAME READY\ndeployment.apps/demo "+s.ready+"/"+s.accepted;}
});
