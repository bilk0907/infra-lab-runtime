"use strict";
const steps=["FROM base@digest","COPY deps.lock","RUN install-deps","COPY src/","RUN build-app"];
window.labModel={
 title:"Docker 이미지 레이어",goal:"어떤 빌드 입력이 바뀌었는지에 따라 캐시 적중과 다시 실행되는 단계를 구분합니다.",visual:"Dockerfile 단계와 BuildKit 캐시",
 scope:"Linux BuildKit 단일 선형 스테이지와 고정된 base digest를 가정합니다. warm 빌드 이력은 하나의 이전 스냅샷입니다. 실제 다단계 독립 그래프, 외부 캐시, 비밀 데이터, 메타데이터 전용 명령과 바이트 단위 레이어 크기는 생략합니다.",
 ref:"https://docs.docker.com/build/cache/invalidation/",commands:["docker build --progress=plain .","docker image history demo:build"],rel:[1,5],
 presets:[["기존 빌드 캐시 있음",{change:"none",cache:"yes"}],["앱 소스만 변경",{change:"src",cache:"yes"}],["lockfile 변경",{change:"deps",cache:"yes"}]],
 fields:[["change","빌드 입력",[["none","변경 없음"],["src","src/ 내용 변경"],["deps","deps.lock 내용 변경"]]],["cache","빌드 캐시",[["yes","캐시 사용"],["no","--no-cache 예시"]]]],
 actions:[["build","현재 입력으로 빌드"],["cold","모의 캐시 비우기"]],
 init(){return {previous:"none",flags:[],count:0};},
 act(s,k,v){
  const state={...s,flags:[]},out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="cold"){state.previous=null;return out("warn","빌드 캐시 비움","보존 중인 이전 빌드 스냅샷을 초기화했습니다.");}
  let start=5;
  if(s.previous===null||v.cache==="no")start=1;
  else if(s.previous!==v.change)start=s.previous==="deps"||v.change==="deps"?1:3;
  state.flags=steps.map((_,i)=>i===0?"고정 base":i<start?"CACHED":"실행");
  state.previous=v.change;
  state.count++;
  const changed=state.flags.filter(x=>x==="실행").length;
  return out("good",changed?"변경된 단계부터 재실행":"캐시 적중",changed+"개 단계 실행. FROM은 고정 digest로 유지합니다.");
 },
 view(s){return [["timeline",steps.map((label,i)=>[label,s.flags[i]??"빌드 대기",s.flags[i]==="CACHED"?"good":s.flags[i]==="실행"?"warn":""])]];},
 probe(s,c){if(!s.flags.length)return "아직 현재 빌드 결과가 없습니다.";
  return steps.map((x,i)=>(c.includes("history")?"demo:build ":"#"+(i+1)+" ")+x+"  "+s.flags[i]).join("\n");
 }
};
