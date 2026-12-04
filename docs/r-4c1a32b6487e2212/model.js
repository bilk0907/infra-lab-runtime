"use strict";
window.labModel={
 title:"컨테이너 생명주기",goal:"컨테이너와 실행 프로세스, 쓰기 계층과 Volume이 각각 언제 유지되거나 사라지는지 비교합니다.",visual:"생명주기 상태, 인스턴스 ID, 데이터 수명",
 scope:"Linux Docker Engine의 단일 컨테이너와 local named volume을 가정합니다. 정상적인 stop·restart 동작을 모의하고 --rm, force 제거, restart 정책, 컨테이너 프로세스의 종료 시그널과 Desktop·Rootless 저장 차이는 생략합니다.",
 ref:"https://docs.docker.com/reference/cli/docker/container/",commands:["docker ps -a","docker inspect demo --format '{{.State.Status}}'","docker volume ls"],rel:[1,5,7],
 presets:[["컨테이너가 없는 초기 상태",{}],["실행 중 · 두 저장소에 파일",{seed:true}]],
 fields:[],
 actions:[["create","컨테이너 생성"],["start","시작"],["write","두 저장소에 기록"],["stop","중지"],["restart","재시작"],["remove","컨테이너 제거"]],
 init(v){return {status:v.seed?"running":"없음",id:v.seed?1:null,next:v.seed?2:1,layer:v.seed?1:0,volume:v.seed?1:0,volumeExists:!!v.seed,process:v.seed?1:0};},
 act(s,k){
  const state={...s},out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="create"){
   if(s.id!==null)return out("bad","기존 컨테이너가 있음","같은 이름의 이전 컨테이너를 먼저 제거하세요.");
   state.id=state.next++;state.status="created";state.volumeExists=true;
   return out("good","컨테이너 생성됨","새 쓰기 계층을 만들고 기존 named volume을 연결합니다.");
  }
  if(s.id===null)return out("bad","컨테이너 없음","먼저 컨테이너를 생성하세요.");
  if(k==="write"){
   if(s.status!=="running")return out("bad","실행 중인 프로세스 없음","시작한 뒤 파일을 기록하세요.");
   state.layer++;state.volume++;return out("good","두 저장소에 기록","이 모델은 각 위치에 하나의 레코드를 기록합니다.");
  }
  if(k==="stop"){
   if(s.status!=="running")return out("warn","이미 실행 중이 아님","쓰기 계층과 Volume은 유지됩니다.");
   state.status="exited";return out("warn","중지 · 데이터 유지","프로세스만 끝나고 컨테이너 ID와 두 저장 위치는 유지됩니다.");
  }
  if(k==="remove"){
   if(s.status==="running")return out("bad","실행 중에는 일반 제거 불가","먼저 컨테이너를 중지하세요.");
   state.status="없음";state.id=null;state.layer=0;return out("good","제거 · 쓰기 계층 삭제","named volume과 그 데이터는 별도로 남습니다.");
  }
  if(k==="start"&&s.status==="running")return out("warn","이미 실행 중","동일한 실행을 계속합니다.");
  state.status="running";state.process++;
  return out("good",k==="restart"?"같은 컨테이너 재시작":"컨테이너 시작","프로세스를 새로 시작하며 컨테이너 ID와 두 저장 위치는 유지됩니다.");
 },
 view(s){return [["timeline",[["생성","created",s.status==="created"?"good":""],["실행","running",s.status==="running"?"good":""],["중지","exited",s.status==="exited"?"warn":""],["제거","없음",s.id===null?"warn":""]]],["tiles",[["컨테이너 ID",s.id===null?"—":"demo-"+s.id],["실행 프로세스",s.status==="running"?"실행 세대 "+s.process:"없음"],["쓰기 계층",s.id===null?"없음":s.layer+"건"],["Named volume",s.volumeExists?s.volume+"건":"없음"]]]];},
 probe(s,c){if(c.includes("volume"))return s.volumeExists?"local  demo-data":"named volume 없음";
  return s.id===null?"No such container: demo":"demo-"+s.id+" "+s.status+"\nlayer_records: "+s.layer+"\nvolume_records: "+s.volume;
 }
};
