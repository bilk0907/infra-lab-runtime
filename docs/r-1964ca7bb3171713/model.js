"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={dependency:"manual",app:"auto"};
  const names=["Stopped","StartPending","Running"];
  const startup={auto:"Automatic",manual:"Manual",disabled:"Disabled"};
  function record(state, id, message) {
    return {...state,log:[...state.log,{time:state.time,id,message}].slice(-10)};
  }
  return {
    goal:"서비스 시작 유형과 현재 기동 상태를 구분하고 SCM 로그로 의존성 장애와 회복을 확인합니다.",
    scope:"가상 서비스 LabWorker → LabData의 단일 의존성과 명시적 시작을 사용합니다. Manual 의존성은 SCM에서 요구 시 기동한다고 가정합니다. 실제 Automatic 부팅, 트리거, 복구 정책, 종료 전파 및 서비스별 Event ID 변이는 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows/win32/services/service-startup",
    presets:[["0","Manual 의존성"],["1","Disabled 의존성"]],
    fields:[field("dependency","LabData 시작 유형",[["manual","Manual"],["auto","Automatic"],["disabled","Disabled"]]),field("app","LabWorker 시작 유형",[["auto","Automatic"],["manual","Manual"],["disabled","Disabled"]])],
    actions:[["apply","시작 유형 적용"],["start","LabWorker 시작 요청","primary"],["tick","SCM 다음 단계","primary"],["fault","LabData 기동 오류 전환","fault"],["stop","두 모의 서비스 정지"]],
    initial(preset){return {config:{...base,dependency:preset==="1"?"disabled":"manual"},dep:0,app:0,broken:false,time:0,log:[]};},
    step(s,action,draft){
      const state={...s,time:s.time+1};
      if(action==="apply")return result({...state,config:{...draft}},"시작 유형 변경","현재 실행 상태는 유지합니다. 이후 시작 요청에 적용됩니다.");
      if(action==="fault")return result({...state,broken:!s.broken},"의존성 장애 상태 변경",s.broken?"다음 기동에서 LabData 오류 해제":"다음 기동에 LabData 오류 주입",s.broken?"good":"bad");
      if(action==="stop")return result({...state,dep:0,app:0},"서비스 정지","의존 서비스와 본 서비스를 정지 상태로 되돌렸습니다.");
      if(action==="start"){
        if(s.app!==0)return result(state,"중복 시작 요청","LabWorker는 이미 시작 중이거나 실행 중입니다.","wait");
        if(s.config.app==="disabled")return result(record(state,7000,"LabWorker 사용 안 함"),"서비스 사용 안 함","LabWorker 시작 유형을 확인하세요.","bad");
        return result({...state,app:1},"SCM 시작 접수","LabData 의존성을 먼저 확인합니다.");
      }
      if(s.app!==1)return result(state,"대기 중인 시작 없음","서비스 시작 요청 후 다음 단계를 진행하세요.","wait");
      if(s.dep===2)return result({...state,app:2},"LabWorker 실행","실행 중인 LabData를 확인하고 LabWorker를 시작했습니다.","good");
      if(s.config.dependency==="disabled"||s.broken){
        const cause=s.broken?"LabData 모의 시작 오류":"LabData 사용 안 함";
        const failed=record(record({...state,dep:0,app:0},7000,cause),7001,"LabWorker 의존성 실패");
        return result(failed,"의존 서비스 시작 실패",cause+" · System 로그 7000/7001을 시간순으로 조회하세요.","bad");
      }
      if(s.dep===0)return result({...state,dep:1},"LabData 시작 대기","SCM이 의존성을 시작합니다.");
      return result({...state,dep:2},"LabData 실행","다음 SCM 단계에서 LabWorker가 실행됩니다.","good");
    },
    view(s){return {title:"SCM 의존성 및 이벤트 타임라인",lanes:[
      {name:"LabWorker → LabData 의존 관계",flow:true,nodes:[["Service Control Manager","모의 시간 T+"+s.time,"info"],["LabWorker",names[s.app]+" · "+startup[s.config.app],s.app===2?"good":s.app===1?"wait":null],["LabData",names[s.dep]+" · "+startup[s.config.dependency],s.broken?"bad":s.dep===2?"good":s.dep===1?"wait":null]]},
      {name:"System · Service Control Manager",nodes:s.log.length?s.log.slice(-3).map(e=>["T+"+e.time+" · "+e.id,e.message,"bad"]):[["최근 이벤트","모의 장애 없음"]]}],
      rows:[["기동 장애 주입",s.broken?"LabData 다음 기동 실패":"해제"],["현재 기동 상태",names[s.app]+" / "+names[s.dep]]]};},
    commands:[["Get-Service -Name LabWorker,LabData",s=>"LabWorker  "+names[s.app]+"\nLabData    "+names[s.dep]],["Get-Service LabWorker -RequiredServices",s=>"LabData  "+names[s.dep]],["Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Service Control Manager'; Id=7000,7001} -MaxEvents 10",s=>s.log.slice().reverse().map(e=>"T+"+e.time+"  "+e.id+"  "+e.message).join("\n")||"필터와 일치하는 모의 이벤트 없음"]]
  };
});
