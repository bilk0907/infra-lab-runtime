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
 title:"Ingress 통신",goal:"Ingress 리소스, Controller 및 Host·Path 규칙을 구분하고 Service·Endpoint까지 요청을 따라갑니다.",visual:"L7 규칙과 백엔드 경로",
 scope:"networking.k8s.io/v1, 한 IngressClass, Prefix /app 규칙과 모의 Controller를 가정합니다. TLS 및 rewrite를 생략하며 404·503은 이 Controller의 예시로 다른 구현과 다를 수 있습니다.",
 ref:"https://kubernetes.io/docs/concepts/services-networking/ingress/",commands:["kubectl describe ingress demo","kubectl get endpointslice -l kubernetes.io/service-name=web"],rel:[3,13],
 notes:"Controller 없이 요청하면 진입점이 없음을 확인하세요. Controller를 시작하고 Host·Path 초안을 적용한 뒤, Ready Endpoint를 내렸다 복구하세요.",
 presets:[["규칙 정상·Controller 중단",{host:"ok",path:"ok",class:"ok"}]],
 fields:[choice("host","HTTP Host",["ok","lab.example"],["bad","other.example"]),choice("path","HTTP 경로",["ok","/app/status"],["bad","/app2"]),choice("class","IngressClass",["ok","lab"],["bad","다른 클래스"])],
 actions:[["controller","Controller 기동/중단"],["endpoint","Endpoint Ready ON/OFF"],["send","HTTP 요청"]],
 seed(){return {controller:false,ready:true,status:"대기",index:-1};},
 step(s,k,out){
  if(k==="controller"||k==="endpoint"){const f=k==="controller"?"controller":"ready";s[f]=!s[f];return out("good",s[f]?"연결 구성요소 정상":"연결 구성요소 중단","다음 HTTP 요청으로 결과를 확인하세요.");}
  if(!s.controller||s.spec.class!=="ok"){s.index=0;s.status="Controller 경로 없음";return out("bad",s.status,"Controller와 IngressClass를 확인하세요.");}
  if(s.spec.host!=="ok"||s.spec.path!=="ok"){s.index=1;s.status="404 규칙 불일치";return out("bad",s.status,"Host와 경로의 Prefix 경계를 확인하세요.");}
  if(!s.ready){s.index=2;s.status="503 백엔드 미준비";return out("bad",s.status,"이 Controller 모형은 Ready Endpoint가 없으면 503을 반환합니다.");}
  s.index=3;s.status="200 Ingress 연결 성공";return out("good",s.status,"규칙에서 web Service와 Pod로 전달했습니다.");
 },
 view(s){return [["flow",[["Ingress Controller",s.controller?"실행":"중단"],["Host · Prefix","lab.example /app"],["Service web",s.ready?"Ready Endpoint 있음":"Ready Endpoint 없음"],["Pod",s.status]].map(([a,b],i)=>[a,b,s.index===i?i===3?"good":"bad":""])]];},
 probe(s,c){return c.includes("describe")?"Class: "+(s.spec.class==="ok"?"lab":"other")+"\nRules: lab.example /app → web:80":"NAME   ENDPOINTS\nweb-a  198.51.100.42\n[모의] ready="+s.ready;}
});
