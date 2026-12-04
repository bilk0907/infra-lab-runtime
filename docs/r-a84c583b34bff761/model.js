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
 title:"ConfigMap · Secret",goal:"설정 객체의 변경을 적용한 뒤 환경 변수와 볼륨 파일이 갱신되는 시점을 비교합니다.",visual:"API 객체 버전과 Pod 소비 방식",
 scope:"ConfigMap과 Secret의 값은 합성 식별자만 표시합니다. 일반 projected volume의 kubelet 갱신을 한 단계로 모의합니다. env와 subPath는 기존 Pod에서 자동 갱신되지 않습니다. 암호화, API 읽기 권한, 실제 Secret 값과 kubelet 캐시 지연은 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/configuration/configmap/",commands:["kubectl get configmap demo -o name","kubectl get secret demo -o name","kubectl describe pod demo"],rel:[2,9],
 notes:"ConfigMap을 v2로 바꾸고 적용하세요. 볼륨 동기화 후 env·subPath의 이전 버전을 확인하고 Pod를 재생성하세요. Secret의 가상 버전으로도 반복하세요.",
 presets:[["모든 소비 방식 v1",{kind:"config",revision:"1"}]],fields:[choice("kind","편집할 리소스",["config","ConfigMap"],["secret","Secret"]),choice("revision","편집 버전",["1","v1"],["2","v2"],["3","v3"])],
 actions:[["sync","kubelet 볼륨 갱신"],["recreate","새 Pod 시작"]],
 seed(){const initial=()=>({config:"1",secret:"1"});return {objects:initial(),env:initial(),volume:initial(),sub:initial(),pod:1};},
 apply(s,old,out){s.objects[s.spec.kind]=s.spec.revision;return out("good","API 설정 객체 갱신","관측 Pod가 사용하는 값은 아직 이전 값일 수 있습니다.");},
 step(s,k,out){
  s.volume={...s.objects};
  if(k==="sync")return out("good","일반 볼륨 갱신","환경 변수와 subPath는 기존 Pod 값을 유지합니다.");
  s.env={...s.objects};s.sub={...s.objects};s.pod++;
  return out("good","새 Pod가 설정 읽음","새로 시작한 Pod의 env·볼륨·subPath를 모두 초기화했습니다.");
 },
 view(s){return [["table",[["리소스","API","환경 변수","볼륨","subPath"],...["config","secret"].map(k=>[k==="config"?"ConfigMap":"Secret",...["objects","env","volume","sub"].map(x=>"v"+s[x][k])])]],["text","Pod 세대 "+s.pod+" · 버전 표기는 합성 식별자"]];},
 probe(s,c){if(c.includes("get secret"))return "secret/demo";
  if(c.includes("get configmap"))return "configmap/demo";
  return "Name: demo\n[모의] generation "+s.pod+"\nconfig env=v"+s.env.config+" · projected=v"+s.volume.config+" · subPath=v"+s.sub.config;
 }
});
