"use strict";
window.labModel={
 title:"Volume · Bind Mount",goal:"같은 /data 경로라도 데이터가 어디에 저장되고 컨테이너 제거 후 무엇이 남는지 직접 확인합니다.",visual:"컨테이너 /data와 세 저장 위치",
 scope:"Rootful Linux Docker Engine의 local named volume, 존재하는 호스트 디렉터리의 --mount type=bind와 기본 쓰기 가능 설정을 가정합니다. Desktop 공유, Rootless 저장 경로, 원격 volume driver, 볼륨 초기 복사, SELinux·권한 및 백업은 생략합니다.",
 ref:"https://docs.docker.com/engine/storage/volumes/",commands:["docker inspect demo --format '{{json .Mounts}}'","docker volume inspect demo-data","ls /srv/lab-data"],rel:[1,8],
 presets:[["Named volume",{mount:"volume"}],["Bind mount",{mount:"bind"}],["컨테이너 쓰기 계층",{mount:"layer"}],["없는 호스트 경로",{mount:"missing"}]],
 fields:[["mount","다음 컨테이너의 /data",[["volume","Docker Volume · demo-data"],["bind","Bind · /srv/lab-data"],["missing","Bind · /srv/missing"],["layer","마운트 없음"]]]],
 actions:[["create","모의 컨테이너 연결"],["write","/data에 기록"],["remove","컨테이너 제거"],["prune","named volume 제거"]],
 init(){return {container:null,layer:0,volume:null,host:0,last:"대기"};},
 act(s,k,v){
  const state={...s};const out=(tone,title,body)=>{state.last=title;return {state,msg:[tone,title,body]};};
  if(k==="create"){
   if(s.container)return out("warn","컨테이너가 이미 있음","기존 컨테이너를 제거하고 생성 설정을 적용하세요.");
   if(v.mount==="missing")return out("bad","Bind 원본 경로 없음","이 예시의 --mount bind에는 호스트 쪽 경로가 미리 존재해야 합니다.");
   state.container=v.mount;
   if(v.mount==="volume"&&state.volume===null)state.volume=0;
   return out("good","/data 연결 완료","선택한 저장 위치에서 기존 데이터를 읽습니다.");
  }
  if(k==="prune"){
   if(s.container==="volume")return out("bad","Volume 참조 중","연결된 컨테이너를 제거한 뒤 volume을 제거하세요.");
   if(s.volume===null)return out("warn","제거할 Volume 없음","먼저 named volume을 만드는 실습을 실행하세요.");
   state.volume=null;return out("good","Named volume과 데이터 제거","호스트 Bind 폴더는 별도로 남습니다.");
  }
  if(!s.container)return out("warn","컨테이너 없음","저장 위치를 선택하고 먼저 컨테이너를 연결하세요.");
  if(k==="remove"){state.container=null;state.layer=0;return out("good","컨테이너 제거","쓰기 계층은 사라지고 named volume과 호스트 파일은 보존됩니다.");}
  const field={volume:"volume",bind:"host",layer:"layer"}[s.container];
  state[field]++;return out("good","/data 한 건 기록",field+" 위치의 데이터가 증가했습니다.");
 },
 view(s){return [["tree",[["demo · /data",s.container??"미연결",s.container?"good":"",[
  ["쓰기 계층",s.layer+"건",s.container==="layer"?"good":""],["Docker volume · demo-data",s.volume===null?"없음":s.volume+"건",s.container==="volume"?"good":""],["호스트 /srv/lab-data",s.host+"건",s.container==="bind"?"good":""]
 ]]]],["text",s.last]];},
 probe(s,c){
  if(c.includes("volume inspect"))return s.volume===null?"demo-data: not found":"Name: demo-data\nDriver: local\nMountpoint: <Docker data-root>/volumes/demo-data/_data (모의)\n파일 기록: "+s.volume+"건";
  if(c.startsWith("ls"))return s.host?"host records: "+s.host:"호스트 폴더 비어 있음";
  return s.container===null?"No such container: demo":s.container==="layer"?"Mounts: []":"Mounts: "+s.container+" → /data";
 }
};
