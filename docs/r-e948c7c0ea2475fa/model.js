"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={backend:"local",desired:"small"};
  const lockable=s=>s.config.backend!=="remote";
  return {
    goal:"선언 구성, State 기록, 실제 인프라 관측을 나누고 State Lock이 동시 작업에 미치는 영향을 확인합니다.",
    scope:"단일 논리 리소스, 두 실행자, 잠금 지원 또는 미지원 모의 백엔드입니다. 잠금은 백엔드 지원 시 state 쓰기 작업에 적용됩니다. 실제 잠금 메커니즘·state import 및 원격 저장·충돌 병합은 제외합니다.",
    reference:"https://opentofu.org/docs/language/state/locking/",
    presets:[["0","잠금 지원 백엔드"],["1","잠금 미지원 백엔드"]],
    fields:[field("backend","백엔드 모델",[["local","잠금 지원"],["remote","잠금 미지원"]]),field("desired","선언 구성의 목표 크기",[["small","small"],["large","large"]])],
    actions:[["apply","구성 초안 게시"],["drift","콘솔 변경 주입","fault"],["observe","실제 상태 조회","primary"],["record","refresh-only 결과 기록"],["a","실행자 A 시작"],["b","실행자 B 시작"],["release","A/B 실행 종료"]],
    initial(p){return {config:{...base,backend:p==="1"?"remote":"local"},actual:"small",state:"small",observed:null,runners:[],lock:null};},
    step(s,a,draft){
      if(a==="apply"){
        if(s.runners.length&&s.config.backend!==draft.backend)return result(s,"실행 중 백엔드 변경 불가","현재 실행을 종료하세요.","wait");
        return result({...s,config:{...draft}},"구성 게시 완료","구성만 변경했습니다. State와 실제는 유지됩니다.");
      }
      if(a==="drift")return result({...s,actual:s.actual==="small"?"large":"small",observed:null},"외부 변경 발생","실제 리소스만 변경했습니다. 조회로 새 상태를 확인하세요.","bad");
      if(a==="observe")return result({...s,observed:s.actual},s.actual!==s.state?"Drift 관측":"State와 관측 일치","실제 크기 "+s.actual+" · 기존 State "+s.state,s.actual!==s.state?"wait":"good");
      if(a==="record"){
        if(s.runners.length)return result(s,"작업 종료 후 기록 가능","모의 refresh-only 기록은 A/B 실행이 없을 때 진행합니다.","wait");
        if(s.observed===null)return result(s,"새 관측 필요","실제 상태를 조회한 뒤 State에 기록하세요.","wait");
        return result({...s,state:s.observed},"State 기록 갱신","refresh-only로 State를 갱신했습니다. 구성과 실제 리소스는 유지됩니다.","good");
      }
      if(a==="release")return result({...s,runners:[],lock:null},"실행 종료 · 잠금 해제","활성 실행과 잠금을 해제했습니다.");
      const actor=a.toUpperCase();
      if(s.runners.includes(actor))return result(s,"이미 실행 중",actor+" 실행이 계속 진행 중입니다.","wait");
      if(s.lock)return result(s,"State Lock 충돌","실행자 "+s.lock+"가 잠금을 보유합니다.","bad");
      const runners=[...s.runners,actor];
      if(!lockable(s)&&runners.length>1)return result({...s,runners},"동시 실행 · 충돌 위험","두 실행이 같은 State를 읽고 쓸 수 있습니다. 잠금 미지원 상태에서 덮어쓰기 위험이 있습니다.","bad");
      return result({...s,runners,lock:lockable(s)?actor:null},"State 작업 시작",lockable(s)?actor+"가 잠금을 획득했습니다.":"백엔드의 잠금 지원이 없어 잠금 없이 실행합니다.");
    },
    view(s){
      return {title:"구성 · State · 실제 리소스",lanes:[
        {name:"세 가지 상태",layout:"slots",nodes:[["구성",s.config.desired,"info"],["State 기록",s.state,s.state===s.actual?"good":"wait"],["실제",s.actual,"info"],["최근 관측",s.observed??"미관측",s.observed&&s.state!==s.observed?"bad":null]]},
        {name:"백엔드와 실행자",flow:true,nodes:[["실행자 A",s.runners.includes("A")?"작업 중":"대기"],["백엔드",s.lock?"보유자 "+s.lock:lockable(s)?"잠금 없음":"잠금 미지원",s.lock?"wait":null],["실행자 B",s.runners.includes("B")?"작업 중":"대기"]]}],
        rows:[["Drift 기준","기록 "+s.state+" / 관측 "+(s.observed??"미관측")],["선언과 실제","목표 "+s.config.desired+" / 현재 "+s.actual]]};
    },
    example(s){return ["# HCL 예시","terraform {","  backend \"local\" {","    path = \"lab.tfstate\"","  }","}","","locals {","  desired_size = \""+s.config.desired+"\"","}","# 예제의 잠금 미지원 백엔드는 포괄적인 모의 유형입니다."].join("\n");},
    commands:[["tofu state show demo_resource.lab",s=>"size = \""+s.state+"\""],["tofu plan -refresh-only",s=>s.observed===null?"모의 관측 없음":"State "+s.state+" → 관측 "+s.observed+"\n원격 리소스 수정 없음"],["tofu state list",s=>"demo_resource.lab\n모의 잠금 보유자: "+(s.lock??"없음")]]
  };
});
