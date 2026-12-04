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
 title:"Requests · Limits",goal:"배치에 사용하는 request와 실행 중의 CPU·메모리 limit를 분리해 CPU throttling과 OOM을 비교합니다.",visual:"Node 배치와 실행 자원 신호",
 scope:"Linux cgroup v2의 단일 컨테이너, 가용 CPU 1000m와 1024Mi, 활성 메모리 사용량을 가정합니다. 실제 메모리 회수·QoS·Eviction·Burst·CPU quota 구간, Pod-level 자원과 in-place resize는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/",commands:["kubectl describe pod demo","kubectl top pod demo"],rel:[8,10],
 notes:"요청량이 노드에 맞는지 배치를 실행해 확인하세요. CPU 수요를 늘리거나 메모리 용량을 낮춘 초안을 적용하고 새 배치를 만든 뒤 모의 워크로드를 실행하세요.",
 presets:[["배치 가능, CPU 제한",{cpu:500,ram:256,cap:750,mem:512,work:400}]],
 fields:[range("cpu","CPU request (m)",100,2000),range("ram","메모리 request (Mi)",64,2048),range("cap","CPU limit (m)",100,3000),range("mem","메모리 limit (Mi)",64,3072),range("work","모의 메모리 사용 (Mi)",64,4096)],
 actions:[["schedule","새 Pod 배치"],["run","CPU 1500m 부하와 메모리 시험"],["restart","종료한 컨테이너 다시 시작"]],
 seed(){return {specimen:null,stage:"대기",cpu:0,memory:0,oom:false};},
 apply(s,old,out){if(s.spec.cpu>s.spec.cap||s.spec.ram>s.spec.mem){s.spec={...old.spec};return out("bad","request가 limit를 초과","유효한 리소스 스펙을 입력하세요.");}return out("good","설정 적용 완료","다음 새 Pod 배치에 요청·제한 설정을 사용합니다.");},
 step(s,k,out){
  if(k==="schedule"){s.cpu=s.memory=0;s.oom=false;s.specimen={...s.spec};
   const ok=s.spec.cpu<=1000&&s.spec.ram<=1024;
   s.stage=ok?"Running":"Pending";
   return out(ok?"good":"bad",ok?"Pod 배치 성공":"request를 수용할 노드 없음","가용량과 요청량을 비교했습니다.");
  }
  if(k==="restart"){if(!s.oom)return out("warn","종료 상태 아님","OOM 종료 후 확인할 수 있습니다.");s.oom=false;s.stage="Running";return out("good","컨테이너 재시작","동일 스펙으로 다시 실행됩니다.");}
  if(s.stage!=="Running")return out("bad","실행 중인 컨테이너 없음","배치를 마치거나 재시작을 수행하세요.");
  s.cpu=Math.min(1500,s.specimen.cap);
  if(s.spec.work>s.specimen.mem){s.oom=true;s.stage="OOMKilled";s.memory=0;s.cpu=0;return out("bad","모의 메모리 OOM","실행 당시 설정된 메모리 limit를 초과했습니다.");}
  s.memory=s.spec.work;
  return out(s.cpu<1500?"warn":"good",s.cpu<1500?"CPU Throttling 관측":"부하 처리 완료","CPU 공급과 메모리 종료를 독립 비교하세요.");
 },
 view(s){const v=s.specimen??s.spec;return [["table",[["자원","request","limit"],["CPU",v.cpu+"m",v.cap+"m"],["메모리",v.ram+"Mi",v.mem+"Mi"]]],["meters",[["CPU (m)",s.cpu,Math.max(1500,v.cap),""],["메모리 (Mi)",s.memory,v.mem,""]]],["text",s.stage]];},
 probe(s,c){return c.includes("top")?"[모의] CPU "+s.cpu+"m · MEMORY "+s.memory+"Mi":"State: "+s.stage+"\n[모의] 배치 request와 실행 limit는 별도";}
});
