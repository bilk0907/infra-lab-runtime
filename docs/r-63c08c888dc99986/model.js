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
 title:"RBAC",goal:"Role·ClusterRole과 바인딩 범위가 주체·동사·리소스 요청의 허용 여부에 주는 영향을 비교합니다.",visual:"API 주체 → 바인딩 → 규칙 → 판정",
 scope:"demo ServiceAccount 하나에 Pod get/list만 허용하는 예제입니다. 다른 Authorizer·그룹·서비스어카운트 인증과 집계 역할은 생략합니다. RBAC의 허용 정책은 누적되며 순서 기반 거부 규칙은 모델링하지 않습니다.",
 ref:"https://kubernetes.io/docs/reference/access-authn-authz/rbac/",commands:["kubectl auth can-i get pods -n demo --as=system:serviceaccount:demo:reader","kubectl get rolebinding -n demo"],rel:[1,12],
 notes:"RoleBinding으로 demo의 Pod 조회를 허용한 상태에서 Namespace를 ops로 바꿔 비교하세요. ClusterRoleBinding과 API 동사에 따른 결과도 비교하세요.",
 presets:[["demo Namespace의 RoleBinding",{binding:"ns",namespace:"demo",verb:"get",resource:"pods"}]],
 fields:[choice("binding","바인딩",["ns","RoleBinding → ClusterRole"],["cluster","ClusterRoleBinding → ClusterRole"],["none","없음"]),choice("namespace","요청 범위",["demo","demo"],["ops","ops"]),choice("verb","API 동사",["get","get"],["list","list"],["delete","delete"]),choice("resource","리소스",["pods","pods"],["nodes","nodes (cluster)"])],
 actions:[["check","모의 인가 검사"]],
 seed(){return {decision:null};},
 apply(s,old,out){s.decision=null;return out("good","인가 설정 적용 완료","새 인가 요청으로 허용 여부를 확인하세요.");},
 step(s,k,out){const v=s.spec;
  const allowed=(v.binding==="cluster"||v.binding==="ns"&&v.namespace==="demo")&&v.resource==="pods"&&v.verb!=="delete";
  s.decision=allowed;return out(allowed?"good":"bad",allowed?"RBAC 허용":"RBAC 거부","주체의 바인딩 범위와 pods get/list 규칙을 함께 평가했습니다.");
 },
 view(s){return [["flow",[["ServiceAccount demo:reader","인증된 가상 주체"],["Binding",s.spec.binding==="ns"?"demo 범위":s.spec.binding==="cluster"?"클러스터 범위":"없음"],["ClusterRole","pods: get, list"],["API 요청",s.spec.verb+" "+s.spec.resource+" · "+s.spec.namespace,s.decision===null?"":s.decision?"good":"bad"]]],["text",s.decision===null?"미평가":s.decision?"허용":"거부"]];},
 probe(s,c){if(c.includes("rolebinding"))return "NAME    ROLE\n"+(s.spec.binding==="ns"?"demo-reader   ClusterRole/pod-reader":"(demo에 이 예제의 RoleBinding 없음)");
  return (s.spec.binding==="ns"||s.spec.binding==="cluster"?"yes":"no")+"\n[별도 모의 관측] 현재 실습 요청 판정: "+(s.decision===null?"미평가":s.decision?"yes":"no");}
});
