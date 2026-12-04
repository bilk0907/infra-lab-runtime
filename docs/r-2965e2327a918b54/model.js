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

function reasons(host,v){
  const all=[];
  if(v.cpu>host.cpu)all.push("CPU 요청량 부족");
  if(v.zone!=="any"&&v.zone!==host.zone)all.push("필수 nodeAffinity 불일치");
  if(host.taint&&v.toleration==="no")all.push("NoSchedule Taint");
  return all;
}
const hosts=[{name:"node-a",cpu:2,zone:"east",taint:false},{name:"node-b",cpu:4,zone:"west",taint:true}];
lab({
 title:"Pod Scheduling",goal:"CPU 요청량·필수 노드 Affinity·Taint/Toleration을 적용해 Pending 사유와 Node 배치를 해석합니다.",visual:"노드별 필터 사유와 배치 위치",
 scope:"가용 CPU가 고정된 두 Node와 필수 nodeAffinity, NoSchedule Taint만 사용합니다. Toleration은 필터 통과만 허용합니다. 스코어링·선점·스토리지 토폴로지 및 실행 중 Pod 재배치는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/",commands:["kubectl get pods -o wide","kubectl describe pod demo"],rel:[2,6,14],
 notes:"3 CPU와 Toleration 없음으로 배치를 요청해 두 노드가 다른 이유로 탈락하는지 보세요. Toleration을 추가한 뒤 새 요청을 만들고 필수 Affinity를 바꿔 비교하세요.",
 presets:[["A는 CPU 부족, B는 Taint",{cpu:3,zone:"any",toleration:"no"}]],
 fields:[range("cpu","CPU 요청량",1,8),choice("zone","필수 노드 Zone",["any","무관"],["east","east"],["west","west"]),choice("toleration","B Toleration",yes,no)],
 actions:[["request","새 Pod 배치 요청"],["tick","Scheduler 필터 실행"]],
 seed(spec){return {request:null,host:null,last:"대기",checks:[]};},
 step(s,k,out){
  if(k==="request"){s.request={...s.spec};s.host=null;s.last="Pending";s.checks=[];return out("good","배치 요청 접수","요청 시 CPU와 배치 조건을 고정했습니다.");}
  if(!s.request)return out("warn","배치 요청 없음","새 Pod 배치 요청을 하세요.");
  if(s.host)return out("good","이미 바인딩된 Pod","초안 적용이나 재실행으로 이동하지 않습니다.");
  s.checks=hosts.map(h=>({name:h.name,why:reasons(h,s.request)}));
  const candidate=s.checks.find(h=>h.why.length===0);
  if(!candidate){s.last="Pending";return out("bad","배치 후보 없음","각 Node의 탈락 사유를 확인하세요.");}
  s.host=candidate.name;s.last="Bound";return out("good","Node 바인딩 완료",s.host);
 },
 view(s){return [["table",[["Node","가용 CPU/Zone","Taint","평가"],...hosts.map(h=>[h.name,h.cpu+" / "+h.zone,h.taint?"dedicated:NoSchedule":"—",s.checks.find(c=>c.name===h.name)?.why.join(", ")|| (s.checks.length?"통과":"미평가")])]],["tiles",[["요청",s.request?String(s.request.cpu)+" CPU · "+s.request.zone:"없음"],["배치",s.host??s.last,s.host?"good":""]]]];},
 probe(s,c){return "NAME NODE STATE\ndemo "+(s.host??"<none>")+" "+s.last+(c.includes("describe")?"\n[모의] "+s.checks.map(h=>h.name+": "+(h.why.join(", ")||"schedulable")).join("\n"):"");}
});
