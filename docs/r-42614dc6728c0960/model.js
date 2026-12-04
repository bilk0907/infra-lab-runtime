"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={pool:"new",count:"two",disk:"b",old:"no"};
  const seed={pool:null,count:"one",disk:"a",old:"yes"};
  const steps=[["pool","생성"],["count","수정"],["disk","교체"],["old","삭제"]];
  function changes(c,actual){
    return steps.filter(([key])=>c[key]!==actual[key]).map(([key,action])=>({key,action,value:c[key]}));
  }
  return {
    changes,
    goal:"Provider 초기화, 구성 게시, Plan과 단계별 Apply를 구분하고 실패 시 이미 반영된 변경을 추적합니다.",
    scope:"가상 Provider와 네 항목, 예제 순서를 사용합니다. Plan은 읽기·차이 계산 단계입니다. 실패 전 성공한 변경과 기록을 유지하며 자동 롤백하지 않습니다. 실제 인증, Provider API, 교체의 중간 생성·삭제와 복잡한 DAG는 제외합니다.",
    reference:"https://opentofu.org/docs/cli/commands/plan/",
    presets:[["0","네 종류 작업"],["1","Provider 오류"]],
    fields:[field("pool","새 풀",[["new","pool-new"]]),field("count","복제 수",[["two","2"],["one","1"]]),field("disk","디스크의 변경 불가 AZ",[["b","AZ-b"],["a","AZ-a"]]),field("old","이전 리소스",[["no","구성에서 제거"],["yes","구성에 유지"]])],
    actions:[["apply","선언 초안 게시"],["init","Provider 초기화"],["plan","Plan 생성","primary"],["start","저장 Plan 적용 시작","primary"],["tick","Apply 다음 작업","primary"],["fault","Provider 장애·복구","fault"]],
    initial(p){return {config:{...base},actual:{...seed},record:{...seed},provider:p!=="1",initialized:false,plan:null,run:null};},
    step(s,a,draft){
      if(a==="apply"){
        if(s.run)return result(s,"Apply 진행 중","구성은 현재 적용이 끝난 뒤 게시하세요.","wait");
        return result({...s,config:{...draft},plan:null},"선언 게시 완료","새 구성으로 Plan을 다시 생성하세요.");
      }
      if(a==="fault")return result({...s,provider:!s.provider},"Provider 상태 변경",s.provider?"다음 Provider 요청 실패":"다음 Provider 요청 가능",s.provider?"bad":"good");
      if(a==="init"){
        if(!s.provider)return result(s,"Provider 초기화 실패","모의 Provider 가용성을 확인하세요.","bad");
        return result({...s,initialized:true},"Provider 초기화 완료","모의 Provider를 사용할 수 있습니다.","good");
      }
      if(a==="plan"){
        if(s.run)return result(s,"Apply 진행 중","현재 작업을 끝낸 뒤 새 Plan을 생성하세요.","wait");
        if(!s.initialized||!s.provider)return result(s,"Plan 준비 실패","Provider 초기화와 읽기 가능 상태가 필요합니다.","bad");
        const plan=changes(s.config,s.actual);
        return result({...s,plan},plan.length?"Plan 준비 완료":"변경 없는 Plan",plan.length+"개 작업 · 실제 리소스는 그대로입니다.");
      }
      if(a==="start"){
        if(s.run)return result(s,"Apply 진행 중","다음 작업을 실행하세요.","wait");
        if(!s.plan?.length)return result(s,"실행할 Plan 없음","변경 작업이 포함된 Plan을 준비하세요.","wait");
        return result({...s,run:s.plan,plan:null},"Apply 요청 접수","다음 작업부터 실제 모의 리소스와 State가 변경됩니다.");
      }
      if(!s.run)return result(s,"진행 중인 Apply 없음","Plan에서 적용을 시작하세요.","wait");
      if(!s.provider)return result({...s,run:null},"Apply 실패 · 이전 변경 유지","이전 작업의 변경과 State 기록을 유지합니다. Provider를 복구하고 다시 Plan을 만드세요.","bad");
      const [job,...pending]=s.run;
      const actual={...s.actual,[job.key]:job.value};
      return result({...s,actual,record:{...actual},run:pending.length?pending:null},pending.length?"작업 반영 완료":"Apply 완료",job.key+" · "+job.action+" · 남은 작업 "+pending.length,"good");
    },
    view(s){
      return {title:"선언, 계획, 적용의 차이",lanes:[
        {name:"실행 흐름",flow:true,active:s.run?1:s.plan?0:-1,nodes:[["Provider",s.initialized?(s.provider?"초기화됨":"요청 중단"):"초기화 대기",s.provider?"info":"bad"],["Plan",s.plan===null?"없음":s.plan.length+"개 작업"],["Apply",s.run?s.run.length+"개 남음":"대기",s.run?"wait":null]]},
        {name:"리소스별 선언 / 실제 / State",layout:"rules",nodes:steps.map(([key])=>[key,[s.config[key],s.actual[key],s.record[key]].map(v=>v??"없음").join(" / "),s.config[key]===s.actual[key]?"good":"wait"])}],
        rows:[["다음 작업",(s.run??s.plan??[]).map(j=>j.key+" "+j.action).join(", ")||"없음"]]};
    },
    example(s){return ["# 모의 Provider schema 발췌","resource \"demo_pool\" \"new\" {","  name  = \"pool-"+s.config.pool+"\"","  count = "+(s.config.count==="two"?2:1),"}","resource \"demo_volume\" \"data\" {","  availability_zone = \"az-"+s.config.disk+"\"","}",s.config.old==="yes"?"resource \"demo_pool\" \"legacy\" { name = \"legacy\" }":"# legacy 리소스는 구성에서 제거됨"].join("\n");},
    commands:[["tofu plan -out=lab.plan",s=>(s.plan??[]).map(j=>j.action+" "+j.key).join("\n")||"저장된 작업 없음"],["tofu apply lab.plan",s=>"진행 대기 작업: "+(s.run?.length??0)+"\n관측 리소스: "+JSON.stringify(s.actual)],["tofu state list",s=>Object.entries(s.record).filter(([,v])=>v!==null&&v!=="no").map(([k])=>"demo_resource."+k).join("\n")]]
  };
});
