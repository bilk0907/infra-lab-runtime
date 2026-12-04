"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const names=["network","subnet","policy","server"];
  const base={explicit:"yes",cycle:"no"};
  const empty=()=>Object.fromEntries(names.map(n=>[n,"pending"]));
  function deps(c){
    return {network:c.cycle==="yes"?["server"]:[],subnet:["network"],policy:[],server:c.explicit==="yes"?["subnet","policy"]:["subnet"]};
  }
  function ready(nodes, graph){return names.filter(n=>nodes[n]==="pending"&&graph[n].every(p=>nodes[p]==="done"));}
  function isDAG(graph){
    const visited=new Set();
    for(let pass=0;pass<names.length;pass++){
      for(const n of names)if(graph[n].every(p=>visited.has(p)))visited.add(n);
    }
    return visited.size===names.length;
  }
  return {
    deps,ready,isDAG,
    goal:"암시적 참조와 depends_on을 DAG에 표시하고 실행 가능 집합과 의존성 실패의 전파를 직접 조작합니다.",
    scope:"가상 리소스 4개, 다음 라운드에 준비된 노드를 한 번에 실행합니다. 실패 정책 노드만 재시도할 수 있습니다. 실제 OpenTofu 병렬도·provider 초기화·삭제용 역방향 그래프와 실패 시 스케줄 현황은 생략합니다.",
    reference:"https://opentofu.org/docs/internals/graph/",
    presets:[["0","정상 DAG"],["1","순환 참조"]],
    fields:[field("explicit","server의 명시 policy 의존성",[["yes","depends_on 사용"],["no","제거"]]),field("cycle","network의 잘못된 server 참조",[["no","없음"],["yes","순환 주입"]])],
    actions:[["apply","의존성 그래프 적용"],["validate","DAG 검사"],["tick","준비 노드 실행","primary"],["fault","policy 장애·복구","fault"],["retry","실패 노드 재시도"]],
    initial(p){return {config:{...base,cycle:p==="1"?"yes":"no"},nodes:empty(),fault:false};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},nodes:empty()},"의존성 그래프 적용","파일의 리소스 참조와 실행 그래프를 새로 구성했습니다.");
      if(a==="fault")return result({...s,fault:!s.fault},"policy 상태 변경",s.fault?"실패 원인 해제":"다음 policy 실행에 장애 주입",s.fault?"good":"bad");
      const graph=deps(s.config);
      if(!isDAG(graph))return result(s,"순환 의존성","DAG 검사가 실패했습니다. network의 server 참조를 제거하세요.","bad");
      if(a==="validate")return result(s,"DAG 유효","선행 조건이 충족된 리소스를 실행할 수 있습니다.","good");
      if(a==="retry"){
        if(s.nodes.policy!=="failed")return result(s,"재시도할 실패 없음","모의 policy 노드가 실패했을 때만 재시도할 수 있습니다.","wait");
        return result({...s,nodes:{...s.nodes,policy:"pending"}},"policy 재시도 대기","원인을 해제한 후 준비 노드를 실행하세요.");
      }
      const batch=ready(s.nodes,graph);
      if(!batch.length)return result(s,Object.values(s.nodes).every(n=>n==="done")?"그래프 실행 완료":"준비 노드 없음","실패한 선행 노드 또는 완료 상태를 확인하세요.","wait");
      const next={...s.nodes,...Object.fromEntries(batch.map(n=>[n,n==="policy"&&s.fault?"failed":"done"]))};
      const failed=batch.some(n=>next[n]==="failed");
      return result({...s,nodes:next},failed?"실패 포함 · 독립 노드 반영":"DAG 실행 라운드 완료",batch.map(n=>n+" "+next[n]).join(", "),failed?"bad":"good");
    },
    view(s){
      const graph=deps(s.config);
      const positions={network:[65,39],policy:[294,39],subnet:[126,140],server:[213,253]};
      const tones={done:"good",failed:"bad",pending:"wait"};
      const nodes=Object.fromEntries(names.map(n=>[n,{x:positions[n][0],y:positions[n][1],tone:tones[s.nodes[n]]}]));
      const edges=names.flatMap(n=>graph[n].map(p=>[p,n,n==="server"&&p==="policy"?"explicit":"implicit"]));
      return {title:"리소스 DAG · 실선 참조 / 점선 depends_on",graph:{nodes,edges},lanes:[
        {name:"각 노드의 선행 조건과 상태",layout:"rules",nodes:names.map(n=>[n,(graph[n].join("+")||"없음")+" · "+s.nodes[n],tones[s.nodes[n]]])},
        {name:"다음 실행 라운드",layout:"slots",nodes:[["준비 노드",isDAG(graph)?ready(s.nodes,graph).join(", ")||"없음":"순환 감지",isDAG(graph)?"info":"bad"]]}],
        rows:[["policy 장애",s.fault?"주입됨":"해제됨"]]};
    },
    example(s){return ["resource \"demo_subnet\" \"web\" {","  network_id = demo_network.core.id","}","resource \"demo_server\" \"web\" {","  subnet_id = demo_subnet.web.id",...(s.config.explicit==="yes"?["  depends_on = [demo_policy.bootstrap]"]:[]),"}",s.config.cycle==="yes"?"# 순환 예제: network도 server.id를 참조합니다.":"# demo_network·demo_policy 선언 및 가상 Provider 정의 생략"].join("\n");},
    commands:[["tofu graph",s=>Object.entries(deps(s.config)).flatMap(([n,d])=>d.map(p=>p+" → "+n)).join("\n")],["tofu validate",s=>isDAG(deps(s.config))?"모의 그래프에 순환 없음":"순환 오류: network → subnet → server → network"]]
  };
});
