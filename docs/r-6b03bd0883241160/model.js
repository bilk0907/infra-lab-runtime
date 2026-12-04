"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={revision:"r1",gate:"manual",branch:"main"};
  const stages=["빌드","테스트","승인","배포"];
  const seed=()=>["queued","queued","queued","queued"];
  const colors={queued:"wait",running:"info",failed:"bad",passed:"good",waiting:"wait",skipped:null};
  return {
    goal:"동일 아티팩트에 대한 빌드·테스트·승인·배포 흐름과 실패 후 재실행 시작점을 확인합니다.",
    scope:"한 실행에서 단일 리비전과 아티팩트, 직렬 작업 4개를 사용합니다. main 배포만 허용하고 수동 승인 또는 승인 단계 생략을 조작합니다. 예제 재실행 기록은 정해진 모의 정책이며 GitHub Actions의 실행 환경, 권한 규칙, 저장소 설정은 생략합니다.",
    reference:"https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/re-running-workflows-and-jobs",
    presets:[["0","main · 수동 승인"],["1","feature 브랜치"]],
    fields:[field("revision","빌드 대상 리비전",[["r1","r1"],["r2","r2"]]),field("gate","배포 게이트",[["manual","승인 필요"],["none","승인 단계 생략"]]),field("branch","브랜치",[["main","main"],["feature","feature"]])],
    actions:[["apply","다음 실행 설정 적용"],["start","새 파이프라인","primary"],["tick","다음 단계","primary"],["approve","배포 승인"],["fault","테스트 실패 주입·해제","fault"],["deployFault","배포 실패 주입·해제","fault"],["retry","실패 단계 재실행"]],
    initial(p){return {config:{...base,branch:p==="1"?"feature":"main"},snapshot:null,steps:seed(),cursor:null,testFail:false,deployFail:false,artifact:null,deployed:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"다음 실행 설정 적용 완료","진행 중 실행의 리비전·브랜치·승인 요건은 유지됩니다.");
      if(a==="fault"||a==="deployFault"){
        const key=a==="fault"?"testFail":"deployFail";
        return result({...s,[key]:!s[key]},"실패 조건 변경",s[key]?"실패 조건 해제":"다음 해당 단계 실패",s[key]?"good":"bad");
      }
      if(a==="start"){
        if(s.cursor!==null&&s.steps[s.cursor]!=="failed")return result(s,"파이프라인 진행 중","현재 실행을 마치세요.","wait");
        return result({...s,snapshot:{...s.config},steps:["running",...seed().slice(1)],cursor:0,artifact:null},"빌드 실행 중","해당 실행의 리비전을 고정했습니다.");
      }
      if(s.cursor===null)return result(s,"활성 실행 없음","새 파이프라인을 시작하세요.","wait");
      const cursor=s.cursor,steps=[...s.steps],status=steps[cursor];
      if(a==="retry"){
        if(status!=="failed")return result(s,"재실행할 단계 없음","현재 단계가 실패 상태가 아닙니다.","wait");
        steps[cursor]="running";
        return result({...s,steps},"실패 단계 재시도",stages[cursor]+" · 기존 리비전과 아티팩트를 유지합니다.");
      }
      if(a==="approve"){
        if(status!=="waiting")return result(s,"승인 대기 아님","수동 승인 대기 상태가 필요합니다.","wait");
        steps[2]="passed";steps[3]="running";
        return result({...s,steps,cursor:3},"배포 승인 완료","검증된 아티팩트로 배포를 시작합니다.","good");
      }
      if(status==="failed"||status==="waiting")return result(s,status==="failed"?"실패로 중단":"승인 대기","수정·재실행 또는 수동 승인이 필요합니다.","wait");
      if((cursor===1&&s.testFail)||(cursor===3&&s.deployFail)){
        steps[cursor]="failed";
        return result({...s,steps},cursor===1?"테스트 실패 · 후속 중단":"배포 실패 · 이전 버전 유지","실패를 해제한 뒤 이 단계부터 재실행할 수 있습니다.","bad");
      }
      steps[cursor]="passed";
      if(cursor===0){
        steps[1]="running";
        return result({...s,steps,cursor:1,artifact:"artifact-"+s.snapshot.revision},"빌드 완료 · 테스트 시작","빌드 결과를 테스트에 전달합니다.","good");
      }
      if(cursor===3)return result({...s,steps,cursor:null,deployed:s.snapshot.revision},"배포 완료","검증된 "+s.artifact+" 배포 완료","good");
      if(s.snapshot.branch!=="main"){
        steps[2]=steps[3]="skipped";
        return result({...s,steps,cursor:null},"비배포 브랜치 완료","테스트를 통과했고 승인·배포는 건너뛰었습니다.","good");
      }
      if(s.snapshot.gate==="manual"){
        steps[2]="waiting";
        return result({...s,steps,cursor:2},"테스트 완료 · 승인 대기","배포하기 전에 승인해야 합니다.","wait");
      }
      steps[2]="skipped";steps[3]="running";
      return result({...s,steps,cursor:3},"테스트 완료 · 배포 시작","승인 단계 생략 조건이 적용됐습니다.","good");
    },
    view(s){
      return {title:"검증된 아티팩트의 승격 흐름",lanes:[
        {name:"파이프라인",flow:true,active:s.cursor===null?-1:Math.max(0,s.cursor-1),nodes:stages.map((n,i)=>[n,s.steps[i],colors[s.steps[i]]])},
        {name:"지속되는 결과",layout:"slots",nodes:[["진행 리비전",s.snapshot?.revision??"없음","info"],["검증 아티팩트",s.artifact??"없음"],["현재 배포",s.deployed??"없음",s.deployed?"good":"wait"]]}],
        rows:[["다음 실행",s.config.revision+" / "+s.config.branch],["테스트·배포 장애",[s.testFail,s.deployFail].map(x=>x?"주입":"해제").join(" / ")]]};
    },
    example(s){return ["# GitHub Actions 개념 YAML 발췌","jobs:","  build:","    # steps: artifact upload","  test:","    needs: build","  deploy:","    needs: test","    if: github.ref == 'refs/heads/main'",...(s.config.gate==="manual"?["    environment: production","    # 승인자는 저장소 환경 보호 규칙에 설정"]:[])].join("\n");},
    commands:[["gh run view <run-id>",s=>stages.map((name,i)=>name+"  "+s.steps[i]).join("\n")+"\nartifact: "+(s.artifact??"없음")],["gh run rerun <run-id> --failed",s=>s.cursor!==null&&s.steps[s.cursor]==="failed"?"모의 재시도 대상: "+stages[s.cursor]:"모의 실패 단계 없음"]]
  };
});
