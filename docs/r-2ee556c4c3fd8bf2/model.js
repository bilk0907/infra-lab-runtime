"use strict";
window.labModel={
 title:"프로세스 우선순위",goal:"두 일반 작업의 nice 값을 조절하고 CPU 경쟁에서 배정되는 실행 슬롯을 비교합니다.",visual:"CPU 실행 슬롯과 작업별 점유율",
 scope:"CPU 1개, 같은 스케줄링 그룹의 CPU-bound 일반 작업을 가정합니다. Linux nice 대표 가중치로 가중 순환을 모의합니다. 실제 커널 스케줄러의 내부 순서나 실시간 정책을 재현하지 않습니다. nice를 내리려면 실제로 권한이 필요할 수 있습니다.",
 ref:"https://man7.org/linux/man-pages/man2/setpriority.2.html",commands:["ps -eo pid,ni,pri,pcpu,comm --sort=-pcpu","top"],rel:[5,17],
 presets:[["동일 우선순위",{a:"0",b:"0",mode:"both"}],["A가 높은 가중치",{a:"-5",b:"5",mode:"both"}],["B가 I/O 대기",{a:"10",b:"-5",mode:"sleep"}]],
 fields:[["a","작업 A nice",[["-5","-5"],["0","0"],["5","+5"],["10","+10"]]],["b","작업 B nice",[["-5","-5"],["0","0"],["5","+5"],["10","+10"]]],["mode","작업 B 상태",[["both","CPU 경쟁"],["sleep","I/O 대기"]]]],
 actions:[["run","16슬롯 실행"],["sample","1슬롯 실행"]],
 init(){return {slots:[],a:0,b:0,credit:0,key:"",weights:[1024,1024]};},
 act(old,action,{a,b,mode}){
  const w={"-5":3121,0:1024,5:335,10:110}, wa=w[a], wb=mode==="sleep"?0:w[b], key=[a,b,mode].join("/");
  const state=old.key===key?structuredClone(old):{...this.init(),key,weights:[wa,wb]};
  for(let i=0;i<(action==="run"?16:1);i++){
    state.credit+=wa;
    if(state.credit>=wa+wb){state.slots.push("A");state.credit-=wa+wb;state.a++;}
    else {state.slots.push("B");state.b++;}
  }
  state.slots=state.slots.slice(-32);
  return {state,msg:["good",wb?"CPU 경쟁 샘플":"A만 실행 가능",`A ${state.a}슬롯 · B ${state.b}슬롯. 설정을 바꾸면 새 비교를 시작합니다.`]};
 },
 view(s){const cap=Math.max(1,s.a+s.b);return [["lanes",[["최근 실행 슬롯",s.slots.map(p=>[p,p==="A"?"good":"warn"])]]],["meters",[["작업 A",s.a,cap,""],["작업 B",s.b,cap,""]]],["table",[["가중치 A","가중치 B"],s.weights.map(String)]]];}
};
