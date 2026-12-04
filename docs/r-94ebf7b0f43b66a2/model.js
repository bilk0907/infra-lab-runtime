"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={mode:"safe",witness:"b",threshold:"2"};
  function votes(s){
    if(!s.split)return {a:s.up.a?1:0,b:s.up.b?1:0,together:Number(s.up.a)+Number(s.up.b)+Number(s.config.witness!=="none")};
    return {a:Number(s.up.a)+Number(s.config.witness==="a"),b:Number(s.up.b)+Number(s.config.witness==="b"),together:null};
  }
  function writerList(s){
    return ["a","b"].filter(id=>s.promoted.includes(id)&&s.up[id]&&s.data[id]&&!(id==="a"&&s.fenced.a)&&!(id==="b"&&s.fenced.b));
  }
  const title=id=>id.toUpperCase();
  return {
    votes,writerList,
    goal:"다수표, 장애 감지, Witness, Fencing과 서비스 데이터 조건을 독립적으로 조작하고 Failover·Failback을 연습합니다.",
    scope:"2개 서비스 노드와 선택적 단일 Witness 표입니다. 안전 모드에서 신규 B 승격은 B의 쿼럼·데이터 준비·A 격리를 요구합니다. 위험 비교 모드는 모의 split-brain 재현용입니다. 실제 Pacemaker/Corosync의 정책·타이밍·디스크 잠금·quorum device 중재는 충실히 재현하지 않습니다.",
    reference:"https://clusterlabs.org/projects/pacemaker/doc/3.0/Pacemaker_Explained/html/fencing.html",
    presets:[["0","안전 모드 · Witness는 B 측"],["1","위험 모의 정책"]],
    fields:[field("mode","쓰기 제어 모형",[["safe","안전 · quorum + fencing"],["unsafe","위험 모의 · 독립 승격"]]),field("witness","분할 시 Witness가 투표할 쪽",[["b","B 측"],["a","A 측"],["none","Witness 없음"]]),field("threshold","장애 감지 임계",[["2","2틱"],["3","3틱"]])],
    actions:[["apply","HA 정책 적용"],["split","네트워크 분할·복구","fault"],["down","A 장애·재기동","fault"],["tick","감지 시간 +1","primary"],["store","B 데이터 경로 전환","fault"],["fence","A Fencing 확인"],["failover","B 승격 요청","primary"],["failback","A로 계획 전환","primary"],["write","쓰기 상태 검사"]],
    initial(p){return {config:p==="1"?{...base,mode:"unsafe"}:{...base},up:{a:true,b:true},data:{a:true,b:true},fenced:{a:false,b:false},split:false,miss:0,promoted:["a"]};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"HA 정책 반영","다음 승격 및 쓰기 검사에 적용합니다.");
      if(a==="split")return result({...s,split:!s.split,miss:0},"클러스터 링크 상태 변경",s.split?"네트워크 연결 복구":"A와 B의 통신 분할",s.split?"good":"bad");
      if(a==="down")return result({...s,up:{...s.up,a:!s.up.a}},"A 전원 상태 변경",s.up.a?"A 응답 중단":"A 재기동 · 확인된 fencing 격리는 유지",s.up.a?"bad":"wait");
      if(a==="store")return result({...s,data:{...s.data,b:!s.data.b}},"B 데이터 경로 변경",s.data.b?"B 저장소 접근 불가":"B 저장소 재접근",s.data.b?"bad":"good");
      if(a==="tick"){
        const miss=s.split||!s.up.a?s.miss+1:0;
        return result({...s,miss},miss>=Number(s.config.threshold)?"A 장애 또는 단절 감지":"Heartbeat 평가","연속 미응답 "+miss+"틱");
      }
      const v=votes(s),major=2;
      const hasB=s.up.b&&(s.split?v.b:v.together)>=major;
      if(a==="fence"){
        if(!hasB||s.miss<Number(s.config.threshold))return result(s,"Fencing 보류","B 쿼럼과 장애 감지를 먼저 확인하세요.","wait");
        return result({...s,fenced:{...s.fenced,a:true},promoted:s.promoted.filter(x=>x!=="a")},"A Fencing 완료","A의 공유 데이터 쓰기 권한과 활성 역할을 격리했습니다.","good");
      }
      if(a==="failover"){
        if(s.miss<Number(s.config.threshold))return result(s,"Failover 감지 대기","분할 또는 장애 후 미응답 임계까지 기다립니다.","wait");
        if(!s.up.b||!s.data.b)return result(s,"B 데이터 경로 불가","B가 가동 중이고 서비스 데이터 경로에 접근해야 합니다.","bad");
        if(s.config.mode==="safe"&&!hasB)return result(s,"B 쿼럼 부족","자격이 있는 파티션만 승격할 수 있습니다.","bad");
        if(s.config.mode==="safe"&&!s.fenced.a)return result(s,"Fencing 확인 필요","응답이 없다는 사실만으로 A의 쓰기가 멈췄다고 단정할 수 없습니다.","bad");
        if(s.promoted.includes("b"))return result(s,"B 이미 활성","기존 활성 역할을 유지합니다.","wait");
        const next={...s,promoted:[...s.promoted,"b"]};
        return result(next,writerList(next).length>1?"Split Brain · 두 쓰기 주체":"B Failover 완료","활성 역할과 실제 쓰기 가능 노드를 확인하세요.",writerList(next).length>1?"bad":"good");
      }
      if(a==="failback"){
        if(s.split||!s.up.a||!s.data.a||!s.promoted.includes("b")||writerList(s).length>1)return result(s,"Failback 보류","연결 복구·A 데이터 준비·단일 B 활성 역할을 확인하세요.","wait");
        return result({...s,miss:0,promoted:["a"],fenced:{a:false,b:false}},"계획된 Failback 완료","B 쓰기를 내린 뒤 A 격리를 해제하면서 활성 역할을 넘겼습니다.","good");
      }
      const writers=writerList(s);
      return result(s,writers.length>1?"Split Brain · 두 쓰기 주체":writers.length?"단일 쓰기 주체":"서비스 쓰기 불가",writers.length?writers.map(title).join(", ")+" 쓰기 가능":"활성 역할, 데이터 경로와 fencing 상태를 확인하세요.",writers.length===1?"good":"bad");
    },
    view(s){
      const v=votes(s),writers=writerList(s);
      return {title:"제어 평면의 표와 데이터 평면의 쓰기",lanes:[
        {name:"Heartbeat / Witness",flow:true,active:s.split?-1:0,nodes:[["Node A",s.up.a?"응답 가능":"중단",s.up.a?"info":"bad"],["Witness",s.config.witness==="none"?"없음":title(s.config.witness)+" 측 1표"],["Node B","미응답 관찰 "+s.miss+"틱",s.split?"wait":"info"]]},
        {name:"정족수 관측",layout:"rules",nodes:s.split?[["A 파티션",v.a+"표 / 필요 2",v.a>=2?"good":"bad"],["B 파티션",v.b+"표 / 필요 2",v.b>=2?"good":"bad"]]:[["연결된 제어 평면",v.together+"표 / 필요 2",v.together>=2?"good":"bad"]]},
        {name:"데이터 평면의 쓰기",layout:"slots",nodes:["a","b"].map(id=>["Node "+title(id),[s.promoted.includes(id)?"활성 역할":"대기 역할",s.fenced[id]?"격리":"미격리",s.data[id]?"데이터 준비":"데이터 불가",writers.includes(id)?"쓰기 가능":"쓰기 없음"].join(" · "),writers.length>1?"bad":writers.includes(id)?"good":"wait"])}],
        rows:[["실제 쓰기 주체",writers.map(title).join(", ")||"없음"],["쓰기 정책",s.config.mode==="safe"?"승격 시 B 쿼럼 + A Fencing 요구":"위험 모의 정책"]] };
    },
    example(){return "Witness는 표를 중재합니다. Fencing은 기존 노드의 쓰기를 격리합니다. 기존 A의 데이터 경로는 명시적 격리 전까지 남을 수 있는 예제를 모의합니다.";},
    commands:[["pcs status --full",s=>"모의 역할: "+s.promoted.join(", ")+"\n쓰기 가능: "+(writerList(s).join(", ")||"없음")],["corosync-quorumtool -s",s=>s.split?"모의 A/B 표: "+votes(s).a+"/"+votes(s).b:"모의 연결 표: "+votes(s).together],["pcs stonith history",s=>s.fenced.a?"모의 A fencing 완료":"모의 A fencing 없음"]]
  };
});
