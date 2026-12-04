"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={method:"copy",desired:"ready"};
  function execute(s){
    const {method,desired}=s.config;
    if(s.failure)return {state:s,status:"failed",detail:"대상 파일 쓰기 권한 오류"};
    if(method==="copy"){
      return s.actual===desired?{state:s,status:"ok",detail:"원하는 본문과 현재 본문이 일치"}:{state:{...s,actual:desired},status:"changed",detail:"copy가 목표 본문으로 조정"};
    }
    if(method==="creates"&&s.actual!==null)return {state:s,status:"ok",detail:"creates 경로 존재로 건너뜀. 내용은 비교하지 않음."};
    return {state:{...s,actual:s.actual===null?desired:s.actual+"|"+desired},status:"changed",detail:"명령이 행을 추가했습니다."};
  }
  return {
    execute,
    goal:"수렴형 모듈과 반복 명령, creates 가드의 서로 다른 결과를 두 번 이상 실행해 관찰합니다.",
    scope:"파일 본문 한 개와 copy의 내용 수렴, command의 스크립트 호출 및 creates 경로 검사만 모의합니다. 실제 파일 권한·체크섬·check mode·핸들러·changed_when은 생략합니다.",
    reference:"https://docs.ansible.com/ansible/latest/collections/ansible/builtin/command_module.html",
    presets:[["0","수렴형 copy"],["1","반복해서 내용을 추가하는 command"]],
    fields:[field("method","작업 유형",[["copy","copy · 원하는 내용"],["append","command · 행 추가"],["creates","command + creates"]]),field("desired","원하는 파일 본문",[["ready","ready"],["stable","stable"]])],
    actions:[["apply","작업 초안 적용"],["run","같은 작업 실행","primary"],["drift","파일 본문 변경","fault"],["missing","파일 없음 주입","fault"],["fault","쓰기 장애·복구","fault"]],
    initial(p){return {config:{...base,method:p==="1"?"append":"copy"},actual:"old",failure:false,runs:[]};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"작업 초안 적용 완료","파일은 실행할 때 변경됩니다.");
      if(a==="drift")return result({...s,actual:"drift"},"외부 본문 변경","파일의 현재 본문을 drift로 바꿨습니다.","bad");
      if(a==="missing")return result({...s,actual:null},"파일 없음","대상 파일을 삭제한 상태를 모의합니다.","bad");
      if(a==="fault")return result({...s,failure:!s.failure},"쓰기 권한 상태 변경",s.failure?"쓰기 가능":"쓰기 실패 주입",s.failure?"good":"bad");
      const {state,status,detail}=execute(s);
      const count=(s.runs.at(-1)?.count??0)+1;
      const runs=[...s.runs,{count,status,detail}].slice(-8);
      return result({...state,runs},"작업 결과 "+status,detail,status==="failed"?"bad":status==="changed"?"info":"good");
    },
    view(s){
      const actual=s.actual===null?"파일 없음":s.actual.split("|").slice(-5).join(" | ");
      return {title:"목표와 실제 본문 및 반복 결과",lanes:[
        {name:"본문 비교",layout:"slots",nodes:[["목표",s.config.desired,"info"],["현재 (최근 최대 5행)",actual,s.actual===s.config.desired?"good":"wait"],["쓰기 조건",s.failure?"거부":"허용",s.failure?"bad":null]]},
        {name:"실행 기록",layout:"rules",nodes:s.runs.length?s.runs.map(r=>["실행 "+r.count,r.status+" · "+r.detail,r.status==="failed"?"bad":r.status==="changed"?"info":"good"]):[["실행 대기","같은 작업을 두 번 눌러 비교하세요."]]}],
        rows:[["현재 행 수",String(s.actual?.split("|").length??0)],["작업",s.config.method]]};
    },
    example(s){
      const start=["- hosts: managed","  tasks:"];
      if(s.config.method==="copy")return [...start,"    - ansible.builtin.copy:","        dest: /tmp/lab-demo.txt","        content: '"+s.config.desired+"'"].join("\n");
      return [...start,"    - ansible.builtin.command:","        argv: [/opt/lab/append-marker, "+s.config.desired+"]",...(s.config.method==="creates"?["        creates: /tmp/lab-demo.txt"]:[]),"# append-marker는 예제에서 행을 추가하는 가상 명령입니다."].join("\n");
    },
    commands:[["ansible-playbook -i inventory.yml converge.yml",s=>s.runs.map(r=>r.count+" · "+r.status+" · "+r.detail).join("\n")||"실행 전"],["ansible-playbook -i inventory.yml converge.yml --syntax-check",()=> "모의 구문 검사: 선택한 예제 작업 형식 사용"]]
  };
});
