"use strict";
window.labModel={
 title:"Docker Compose",goal:"서비스 이름으로 연결하고, 기동 순서와 DB가 실제 요청을 받을 준비가 된 시점을 비교합니다.",visual:"서비스 의존성, DNS·네트워크, 시작 타임라인",
 scope:"Linux Docker Engine과 Compose v2 프로젝트의 사용자 정의 기본 bridge, DB named volume을 가정합니다. healthcheck 성공을 준비 완료로 간략화합니다. 편집한 구성은 초기 Compose up 또는 Compose 구성 재적용에서 반영됩니다. 재적용 예제는 새 컨테이너의 기동과 named volume 유지에 초점을 둡니다. 실제 healthcheck 시간, 앱 재시도 정책, 프로파일, Desktop·Rootless 차이와 외부 네트워크는 생략합니다.",
 ref:"https://docs.docker.com/compose/how-tos/startup-order/",commands:["docker compose ps","docker compose logs app","docker compose exec app getent hosts db"],rel:[3,5,8],
 presets:[["시작 순서만 보장",{condition:"started",network:"same",host:"db"}],["healthcheck 준비 대기",{condition:"healthy",network:"same",host:"db"}],["DB 호스트 오기",{condition:"healthy",network:"same",host:"localhost"}]],
 fields:[["condition","depends_on 조건",[["started","service_started"],["healthy","service_healthy"]]],["network","서비스 네트워크",[["same","같은 프로젝트 네트워크"],["split","서로 다른 네트워크"]]],["host","App의 DB 주소",[["db","db:5432"],["localhost","localhost:5432"]]]],
 actions:[["up","Compose up"],["apply","Compose 구성 재적용"],["healthy","DB 준비 완료"],["query","App → DB 질의"],["down","Compose down"]],
 init(v){return {app:"없음",db:"없음",v:null,volume:0,last:"대기",events:[]};},
 act(s,k,v){
  const state={...s,events:[...s.events]};const out=(tone,title,body)=>{state.last=title;state.events.push(title);state.events=state.events.slice(-5);return {state,msg:[tone,title,body]};};
  if(k==="up"||k==="apply"){
   if(k==="up"&&s.db!=="없음")return out("warn","이미 서비스가 있음","구성을 바꾼 경우 Compose 구성 재적용을 사용하세요.");
   if(k==="apply"&&s.db==="없음")return out("warn","실행 중인 프로젝트 없음","먼저 Compose up으로 프로젝트를 시작하세요.");
   const unchanged=s.v&&Object.keys(v).every(key=>s.v[key]===v[key]);
   if(k==="apply"&&unchanged)return out("good","적용된 구성과 동일","서비스 상태와 DB 볼륨을 유지합니다.");
   state.v={...v};
   state.db="starting";state.app=v.condition==="healthy"?"대기":"running";
   return v.condition==="healthy"?out("warn","App은 DB healthcheck 대기","DB 컨테이너가 실행 중이어도 아직 준비되지 않았습니다."):out("warn","App 시작 · DB는 초기화 중","service_started는 DB 컨테이너 기동까지만 기다립니다.");
  }
  if(k==="down"){state.db="없음";state.app="없음";state.v=null;return out("good","Compose down · Volume 유지","프로젝트 컨테이너와 네트워크가 제거됐고 DB named volume은 남았습니다.");}
  if(k==="healthy"){
   if(s.db==="없음")return out("bad","DB 컨테이너 없음","먼저 Compose up으로 프로젝트를 시작하세요.");
   state.db="healthy";if(s.app==="대기")state.app="running";
   return out("good","DB 준비 완료","대기 중이던 App은 기동 조건을 충족했습니다.");
  }
  if(s.app!=="running")return out("bad","App이 실행 중이 아님","App 시작 또는 healthcheck를 확인하세요.");
  if(s.v.host==="localhost")return out("bad","localhost는 App 자신","서비스 이름 db를 사용하세요.");
  if(s.v.network==="split")return out("bad","DB 서비스 이름을 해석할 수 없음","두 서비스에 공유 프로젝트 네트워크가 필요합니다.");
  if(s.db!=="healthy")return out("bad","DB 연결은 아직 준비되지 않음","DB 초기화 또는 healthcheck 상태를 확인하세요.");
  state.volume++;return out("good","DB 질의 성공","내부 DNS가 db를 확인했고 DB 볼륨에 모의 레코드를 기록했습니다.");
 },
 view(s){return [["tiles",[["app",s.app,s.app==="running"?"good":"warn"],["db",s.db,s.db==="healthy"?"good":"warn"],["DB named volume",s.volume+"건"],["적용된 프로젝트 네트워크",s.v?(s.v.network==="same"?"이름 db 공유":"분리"):"미적용"],["적용된 DB 주소",s.v?s.v.host+":5432":"미적용"]]],["timeline",s.events.map((e,i)=>[String(i+1),e])]];},
 probe(s,c){if(c.endsWith("ps"))return "NAME  STATE\napp   "+s.app+"\ndb    "+s.db;
  if(c.includes("getent"))return s.app!=="running"?"service app is not running":s.v.network==="same"?"172.30.10.3 db":"공유 네트워크에서 조회 불가";
  return "app: "+s.last;
 }
};
