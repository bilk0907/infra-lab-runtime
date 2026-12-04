"use strict";
window.labModel={
 title:"이미지와 컨테이너 구조",goal:"같은 이미지로 실행하는 A·B의 쓰기 계층을 독립적으로 변경하고 이미지 원본과 비교합니다.",visual:"읽기 전용 레이어와 A·B의 쓰기 계층",
 scope:"Linux Docker Engine의 읽기 전용 이미지와 가변 컨테이너 계층을 모의합니다. 덮어쓰기와 whiteout은 논리 모형이며 OverlayFS 물리 경로, containerd snapshotter, Desktop·Rootless의 저장 위치와 메타데이터는 생략합니다.",
 ref:"https://docs.docker.com/engine/storage/drivers/",commands:["docker image inspect demo:1","docker container diff demo-a","docker container diff demo-b"],rel:[2,8],
 presets:[["같은 이미지의 두 컨테이너",{name:"a",value:"v2"}]],
 fields:[["name","조작할 컨테이너",[["a","demo-a"],["b","demo-b"]]],["value","파일에 기록할 내용",[["v2","내용 v2"],["v3","내용 v3"]]]],
 actions:[["write","파일 덮어쓰기"],["hide","파일 삭제"],["observe","병합 파일 읽기"],["replace","새 컨테이너로 재생성"]],
 init(){return {upper:{a:null,b:null},selected:"a"};},
 act(s,k,v){
  const state=structuredClone(s);state.selected=v.name;
  const run=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="write"){state.upper[v.name]=v.value;return run("good","선택 컨테이너에 기록",v.value+"가 선택 컨테이너의 쓰기 계층에만 저장됩니다.");}
  if(k==="hide"){state.upper[v.name]="whiteout";return run("warn","선택 컨테이너에서 파일 숨김","삭제 표식으로 이미지의 파일이 이 컨테이너에서 가려집니다.");}
  if(k==="replace"){state.upper[v.name]=null;return run("good","원본 파일 복원","새 컨테이너가 빈 쓰기 계층과 이미지 원본으로 시작합니다.");}
  return run("good","현재 병합 파일 확인",this.read(state,v.name));
 },
 read(s,name){const v=s.upper[name];return v==="whiteout"?"파일 없음":v??"v1 (이미지 원본)";},
 view(s){return [["tree",[["demo:1 · 읽기 전용","Base → Runtime → app/config=v1","",["a","b"].map(name=>["demo-"+name,"쓰기 계층: "+(s.upper[name]??"비어 있음"),name===s.selected?"good":"", [["병합 파일",this.read(s,name),s.upper[name]==="whiteout"?"warn":""]]])]]]];},
 probe(s,c){if(c.includes("image inspect"))return "image: demo:1\nrootfs: [base, runtime, app-v1]\napp/config: v1";
  const upper=s.upper[c.endsWith("-b")?"b":"a"];return upper?"app/config: "+(upper==="whiteout"?"D · whiteout":"C · "+upper):"변경 없음";
 }
};
