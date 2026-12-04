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
 title:"CNI · NetworkPolicy",goal:"Pod 연결 구성과 정책 집행 지원을 구분하고 선택된 Pod의 인입·유출 허용을 함께 평가합니다.",visual:"Pod 연결과 양방향 정책 관측",
 scope:"단일 IPv4 TCP 연결, CNI ADD 성공 여부 및 표준 allow-list 정책을 모의합니다. 두 방향을 독립 평가하며 규칙은 합집합입니다. 정책 전파 지연, NAT 이전/이후, DNS·프로토콜 예외와 플러그인 세부는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/services-networking/network-policies/",commands:["kubectl get networkpolicy -n demo","kubectl get pods -n demo -o wide"],rel:[3,4],
 notes:"CNI 연결을 만든 뒤 정책 적용 전/후의 통신을 보세요. 목적지 ingress와 출발지 egress를 개별로 허용하고, 정책 미지원 플러그인으로 바꾼 뒤 다시 비교하세요.",
 presets:[["양방향 격리, ingress만 허용",{plugin:"yes",ingress:"allow",egress:"deny"}]],
 fields:[choice("plugin","플러그인의 정책 집행 지원",yes,no),choice("ingress","목적지의 ingress",["none","미격리"],["deny","격리, 허용 없음"],["allow","격리, 이 요청 허용"]),choice("egress","출발지의 egress",["none","미격리"],["deny","격리, 허용 없음"],["allow","격리, 이 요청 허용"])],
 actions:[["cni","Pod 네트워크 연결/해제"],["send","TCP 연결 시도"]],
 seed(){return {attached:false,last:"대기",stage:-1};},
 step(s,k,out){
  if(k==="cni"){s.attached=!s.attached;s.stage=-1;return out("good",s.attached?"CNI 연결 구성":"CNI 연결 제거","이 단계는 Pod의 네트워크 연결 상태만 바꿉니다.");}
  if(!s.attached){s.stage=0;s.last="CNI 연결 없음";return out("bad",s.last,"정책 평가보다 먼저 Pod 인터페이스를 연결하세요.");}
  if(s.spec.plugin==="yes"&&s.spec.egress==="deny"){s.stage=1;s.last="출발지 egress 차단";return out("bad",s.last,"출발지의 허용 범위를 확인하세요.");}
  if(s.spec.plugin==="yes"&&s.spec.ingress==="deny"){s.stage=2;s.last="목적지 ingress 차단";return out("bad",s.last,"목적지의 허용 범위를 확인하세요.");}
  s.stage=3;s.last="Pod 간 연결 성공";return out("good",s.last,s.spec.plugin==="no"?"이 플러그인 모형에서는 정책 객체를 집행하지 않습니다.":"필요한 방향의 허용 조건을 모두 만족했습니다.");
 },
 view(s){return [["flow",[["Pod A",s.attached?"198.51.100.31":"미연결"],["출발지 egress",s.spec.egress],["목적지 ingress",s.spec.ingress],["Pod B","정책 집행 "+s.spec.plugin]].map(([a,b],i)=>[a,b,s.stage===i?i===3?"good":"bad":""])],["text",s.last]];},
 probe(s,c){return c.includes("networkpolicy")?"[모의] egress="+s.spec.egress+" · ingress="+s.spec.ingress+" · enforcement="+s.spec.plugin:"NAME IP\na "+(s.attached?"198.51.100.31":"<none>")+"\nb "+(s.attached?"198.51.100.32":"<none>");}
});
