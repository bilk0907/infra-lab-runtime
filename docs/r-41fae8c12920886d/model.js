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
 title:"Pod 장애 및 자동 복구",goal:"같은 Pod 안의 컨테이너 재시작과 Node 장애 감지 뒤 새 Pod를 만드는 복구를 구분합니다.",visual:"노드 상태·Pod UID·재시작 횟수",
 scope:"Deployment 복제본 1개, restartPolicy Always와 두 노드입니다. 장애 감지와 NoExecute 허용 만료를 세 단계로 압축합니다. 실제 감지 시간, 인스턴스 격리·스토리지 fencing은 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/",commands:["kubectl get nodes","kubectl get pods -o wide","kubectl describe pod demo"],rel:[2,10,11],
 notes:"컨테이너 장애를 주입하고 같은 UID의 restart 횟수를 확인하세요. Node A를 끄고 감지·퇴거·대체 배치의 단계를 각각 진행하세요.",
 presets:[["정상 Pod on Node A",{backup:"yes"}]],fields:[choice("backup","대체 Node B 가용",yes,no)],
 actions:[["crash","컨테이너 장애 주입"],["node","Node A 다운/복원"],["tick","복구 제어 루프 한 단계"]],
 seed(){return {node:true,host:"A",uid:1,process:true,ready:true,attempt:0,phase:0};},
 step(s,k,out){
  if(k==="crash"){if(!s.host||!s.process||s.host==="A"&&!s.node)return out("warn","장애 주입 대상 없음","실행 중인 컨테이너를 먼저 확보하세요.");s.process=s.ready=false;return out("warn","컨테이너 종료","아직 동일 Pod의 UID를 유지합니다.");}
  if(k==="node"){s.node=!s.node;if(!s.node&&s.host==="A")s.process=false;return out("warn",s.node?"Node A 복원":"Node A 통신 단절","제어 평면 관측 갱신은 다음 단계입니다.");}
  if(!s.node&&s.host==="A"){
   s.phase++;s.ready=false;
   if(s.phase<2)return out("warn","Node NotReady 관측","기존 Pod는 아직 같은 노드에 연결된 상태입니다.");
   s.host=null;return out("warn","기존 Pod 제거 예약","허용 시간이 지나 대체 Pod를 만들 수 있습니다.");
  }
  if(!s.host){if(!s.node&&s.spec.backup==="no")return out("bad","대체 Pod Pending","B가 가용해지거나 A가 복구될 때까지 기다립니다.");
   s.host=s.node?"A":"B";s.uid++;s.attempt=0;s.process=s.ready=true;s.phase=0;return out("good","대체 Pod 생성","새 UID와 Node 배치를 확인하세요.");
  }
  if(!s.process){s.process=s.ready=true;s.attempt++;s.phase=0;return out("good","동일 Pod의 컨테이너 재시작","UID 유지, restart 횟수 증가");}
  return out("good","복구된 Pod 관측","현재 추가 작업이 없습니다.");
 },
 view(s){return [["tiles",[["Node A",s.node?"UP":"통신 단절",s.node?"good":"bad"],["Node B",s.spec.backup==="yes"?"가용":"불가"],["Pod UID",s.uid+" · "+(s.host?"Node "+s.host:"미배치")],["컨테이너",s.process?"실행":"중단",s.process?"good":"warn"]]],["text","Ready 관측 "+s.ready+" · restart "+s.attempt+" · 감지 단계 "+s.phase]];},
 probe(s,c){return c.includes("nodes")?"NAME STATUS\nnode-a "+(s.phase||!s.node&&s.host!=="A"?"NotReady":"Ready")+"\nnode-b "+(s.spec.backup==="yes"?"Ready":"NotReady"):"demo-"+s.uid+" "+(s.ready?"Ready":"NotReady")+" node="+(s.host??"<none>")+" RESTARTS="+s.attempt;}
});
