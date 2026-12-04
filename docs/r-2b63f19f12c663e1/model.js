"use strict";
window.labModel={
 title:"메모리 · Swap · OOM",goal:"새 요청은 RAM에 들어가고 기존 익명 페이지만 Swap으로 이동합니다. 6 GiB와 7 GiB 요청을 비교하세요.",visual:"RAM·페이지 캐시·Swap 점유",
 scope:"8 GiB RAM, 2 GiB 고정 시스템 메모리, 정리 가능한 3 GiB 캐시, 익명 메모리 작업 하나를 가정합니다. Swap은 최대 4 GiB입니다. 새 요청 전체를 한 번에 RAM에 배치하며, Swap으로 이동할 수 있는 것은 이미 RAM에 있던 익명 페이지뿐입니다. 따라서 초기 상태에서 6 GiB는 성공하지만 7 GiB 요청은 시스템 예약분을 뺀 RAM의 상한을 넘으므로 Swap에 빈 공간이 남아도 모의 OOM이 발생합니다. RAM과 Swap의 단순 합계만으로 판정할 수 없습니다. 회수 순서는 학습용이며 실제 커널의 reclaim, overcommit·cgroup과 OOM 점수는 재현하지 않습니다.",
 ref:"https://docs.kernel.org/mm/oom.html",commands:["free -m","vmstat 1","swapon --show","journalctl -k -b | grep -i oom"],rel:[5,17],
 presets:[["Swap 사용 가능",{swap:"on",amount:2}],["Swap 없음 · OOM",{swap:"off",amount:3}]],
 fields:[["swap","Swap 장치",[["on","4 GiB 사용 가능"],["off","사용 안 함"]]],["amount","추가 익명 메모리 (GiB)",{min:1,max:10}]],
 actions:[["allocate","작업 메모리 할당"],["release","작업 종료"]],
 init(v){return {cache:3,anon:1,swap:0,limit:v.swap==="on"?4:0,oom:0,steps:[]};},
 act(old,action,{swap,amount}){
  const state=structuredClone(old);state.steps=[];
  const out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="release"){state.anon=0;state.swap=0;state.limit=swap==="on"?4:0;return out("good","작업 메모리 해제","프로세스의 RAM 및 Swap 점유가 사라졌습니다.");}
  if(!Number.isInteger(amount)||amount<1||amount>10)throw Error("1–10 GiB 사이의 정수를 입력하세요.");
  if(swap==="off" && state.swap>0)return out("bad","Swap에 남은 페이지 있음","이 모델은 라이브 swapoff를 처리하지 않습니다. 작업을 종료한 뒤 다시 시도하세요.");
  state.limit=swap==="on"?4:0;
  const free=()=>8-2-state.cache-state.anon;
  let need=Math.max(0,amount-free());
  const reclaim=Math.min(need,state.cache);state.cache-=reclaim;need-=reclaim;
  if(reclaim)state.steps.push("캐시 "+reclaim+" GiB 회수");
  const moved=Math.min(need,state.anon,state.limit-state.swap);
  state.anon-=moved;state.swap+=moved;need-=moved;
  if(moved)state.steps.push("익명 페이지 "+moved+" GiB → Swap");
  if(need){state.oom++;state.anon=0;state.swap=0;state.steps.push("메모리 작업 종료");return out("bad","모의 OOM 발생","캐시를 회수하고 기존 익명 페이지를 Swap으로 옮긴 뒤에도 새 요청 전체를 배치할 RAM이 부족했습니다.");}
  state.anon+=amount;state.steps.push(amount+" GiB 할당");
  return out("good",moved?"Swap 이동 후 할당":reclaim?"캐시 회수 후 할당":"메모리 할당","RAM의 익명 메모리·캐시와 Swap 변화를 비교하세요.");
 },
 view(s){
  const cells=(label,n,tone)=>Array.from({length:n},()=>[label,tone]);
  const free=8-2-s.cache-s.anon;
  return [["lanes",[["RAM 8 GiB",[
   ...cells("SYS",2,""),...cells("APP",s.anon,"good"),...cells("CACHE",s.cache,"warn"),...cells("FREE",free,"")
  ]],["Swap "+s.limit+" GiB",[...cells("APP",s.swap,"warn"),...cells("FREE",s.limit-s.swap,"")]]]],["timeline",s.steps.map(step=>[step,""])],["text","모의 OOM 횟수 "+s.oom+" · 셀 하나 = 1 GiB"]];
 }
};
