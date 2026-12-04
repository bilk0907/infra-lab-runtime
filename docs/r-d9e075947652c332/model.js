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
 title:"ClusterIP · NodePort · LoadBalancer",goal:"같은 Service를 여러 방식으로 노출해 접속 가능 위치와 Ready EndpointSlice의 영향을 점검합니다.",visual:"외부 노출에서 EndpointSlice까지",
 scope:"IPv4 Service, EndpointSlice와 기본 Ready 필터, 정상 노드의 NodePort, LoadBalancer provisioner를 가정합니다. kube-proxy/eBPF 구현, 방화벽, publishNotReadyAddresses와 externalTrafficPolicy의 차이는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/services-networking/service/",commands:["kubectl get svc demo","kubectl get endpointslice -l kubernetes.io/service-name=demo"],rel:[2,4,11],
 notes:"ClusterIP에 외부에서 접속하고 실패 위치를 확인하세요. NodePort를 적용하거나 LoadBalancer 공급자 할당을 진행한 뒤 다시 요청하세요. 마지막 Ready Pod를 내려 EndpointSlice의 영향을 확인하세요.",
 presets:[["외부에서 ClusterIP 접근",{type:"cluster",client:"outside",provider:"yes"}]],
 fields:[choice("type","Service 타입",["cluster","ClusterIP"],["node","NodePort"],["lb","LoadBalancer"]),choice("client","요청 위치",["inside","클러스터 내부"],["outside","외부"]),choice("provider","LB 공급자",yes,no)],
 actions:[["tick","LoadBalancer 할당 진행"],["ready","Pod Ready ON/OFF"],["send","연결 시도"]],
 seed(){return {ready:true,external:false,stage:-1,last:"대기"};},
 apply(s,old,out){if(old.spec.type!==s.spec.type||s.spec.provider==="no")s.external=false;s.stage=-1;return out("good","Service 적용 완료","외부 주소 할당과 Pod 준비 상태는 별도입니다.");},
 step(s,k,out){
  if(k==="ready"){s.ready=!s.ready;return out(s.ready?"good":"warn",s.ready?"Endpoint Ready":"Endpoint 제외","EndpointSlice의 ready 조건이 변경됐습니다.");}
  if(k==="tick"){
   if(s.spec.type!=="lb"||s.spec.provider!=="yes")return out("warn","외부 주소 미할당","LoadBalancer 타입과 공급자를 확인하세요.");
   s.external=true;return out("good","LoadBalancer 주소 할당","문서용 주소 203.0.113.20");
  }
  if(s.spec.client==="outside"&&(s.spec.type==="cluster"||s.spec.type==="lb"&&!s.external)){
   s.stage=0;s.last="외부 진입점 없음";return out("bad",s.last,"선택한 노출 방식은 현재 외부 진입점을 제공하지 않습니다.");
  }
  if(!s.ready){s.stage=2;s.last="Ready Endpoint 없음";return out("bad",s.last,"Service와 접속 경로가 있어도 준비된 Pod가 필요합니다.");}
  s.stage=3;s.last="Service 연결 성공";return out("good",s.last,"Ready Endpoint를 통해 Pod에 도착했습니다.");
 },
 view(s){return [["flow",[
  [s.spec.client==="inside"?"내부 Client":"외부 Client",s.spec.type==="node"?"Node:30080":s.external?"203.0.113.20":s.spec.type==="lb"?"external pending":"ClusterIP",s.stage===0?"bad":""],
  ["Service demo","192.0.2.80:80"],["EndpointSlice",s.ready?"ready=true":"ready=false",s.stage===2?"bad":""],["pod-a",s.stage===3?"수신":"대기",s.stage===3?"good":""]
 ]]];},
 probe(s,c){return c.includes("endpointslice")?"NAME    ENDPOINTS\ndemo-a   198.51.100.21\n[모의] ready="+s.ready:"NAME TYPE EXTERNAL-IP\ndemo "+{cluster:"ClusterIP",node:"NodePort",lb:"LoadBalancer"}[s.spec.type]+" "+(s.external?"203.0.113.20":s.spec.type==="lb"?"<pending>":"<none>");}
});
