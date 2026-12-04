"use strict";
window.labModel={
 title:"systemd 서비스 관리",goal:"Requires·Wants와 After를 비교하고 서비스 장애를 고친 뒤 다시 시작합니다.",visual:"유닛 의존 관계와 활성화 상태",
 scope:"app.service와 db.service의 예시입니다. 모드 전환은 단순화된 유닛 설정 교체를 의미합니다. 실제 병렬 실행, Type= 세부 동작, StartLimit 및 종료 전파는 생략합니다.",
 ref:"https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html",commands:["systemctl status app.service","systemctl list-dependencies app.service","journalctl -u app.service -b"],rel:[5,14,16],
 presets:[["필수 DB 시작 실패",{mode:"requires",fault:"bad"}],["Wants · 선택 유닛 실패",{mode:"wants",fault:"bad"}],["After만 지정",{mode:"after",fault:"ok"}]],
 fields:[["mode","관계",[["requires","Requires + After"],["wants","Wants + After"],["after","After만"]]],["fault","DB 설정",[["bad","DB 구성 오류"],["ok","정상"]]]],
 actions:[["start","app.service 시작"],["db","db.service 시작"],["stop","app.service 중지"],["restart","app.service 재시작"],["enable","부팅 시 활성화 토글"]],
 init(){return {app:"inactive",db:"inactive",relation:"미적용",enabled:false};},
 act(s,action,{mode,fault}){
  const state={...s};const out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="enable"){state.enabled=!s.enabled;return out("good",state.enabled?"부팅 시 활성화 설정":"부팅 시 활성화 해제","enable 상태만 바뀌며 현재 서비스 실행 상태는 유지됩니다.");}
  if(action==="stop"){state.app="inactive";return out("good","app 중지","의존 유닛을 자동 중지하지 않는 예시입니다.");}
  if(action==="db"){state.db=fault==="bad"?"failed":"active";return state.db==="active"?out("good","DB 시작 성공","db.service가 active 상태입니다."):out("bad","DB 시작 실패","모의 서비스 설정 오류입니다.");}
  if(action==="start"&&s.app==="active")return out("warn","app이 이미 active","새로 시작하려면 재시작을 선택하세요.");
  state.relation={requires:"Requires + After",wants:"Wants + After",after:"After만"}[mode];
  if(mode!=="after"&&s.db!=="active")state.db=fault==="bad"?"failed":"active";
  if(mode==="requires"&&state.db==="failed"){state.app="inactive";return out("bad","필수 의존 유닛 실패","After로 순서가 정해진 필수 DB가 시작에 실패해 app 시작 작업도 실패했습니다.");}
  state.app="active";
  return out("good","app 시작 성공",mode==="after"?"After는 순서만 지정하므로 이 작업에서 DB를 함께 시작하지 않습니다.":state.db==="failed"?"Wants 대상의 실패는 이 예제 app 시작을 막지 않습니다.":"DB 시작 이후 app이 active 상태가 됩니다.");
 },
 view(s){const tone=x=>x==="active"?"good":x==="failed"?"bad":"warn";return [["tree",[["app.service",s.app,tone(s.app),[["db.service",s.db+" · "+s.relation,tone(s.db)]]]]],["timeline",[["관계 구성",s.relation],["DB 상태",s.db,tone(s.db)],["app 상태",s.app,tone(s.app)],["부팅 등록",s.enabled?"enabled":"disabled"]]]];}
};
