"use strict";
window.labModel={
 title:"Bonding",goal:"Active-backup과 802.3ad의 흐름 배치, 링크 단절과 복구, 스위치 설정 불일치를 비교합니다.",visual:"물리 링크와 흐름별 활성 경로",
 scope:"물리 NIC 2개, Active-backup의 고정 우선 포트, 802.3ad의 동일 속도와 대칭 LACP 설정을 가정합니다. 해시는 예시 흐름 ID의 나머지 연산으로 대체합니다. 한 흐름은 한 링크를 사용합니다. LACP 타이머와 실제 송수신 프레임은 생략합니다.",
 ref:"https://docs.kernel.org/networking/bonding.html",commands:["cat /proc/net/bonding/bond0","ip -d link show bond0","ethtool eth0"],rel:[17],
 presets:[["Active-backup",{mode:"backup",lacp:"ok",flow:"0"}],["802.3ad · 두 링크",{mode:"lacp",lacp:"ok",flow:"1"}],["스위치 LACP 미설정",{mode:"lacp",lacp:"bad",flow:"0"}]],
 fields:[["mode","본딩 모드",[["backup","Active-backup"],["lacp","802.3ad"]]],["lacp","스위치 설정",[["ok","LACP 일치"],["bad","LACP 미설정"]]],["flow","모의 흐름",[["0","Flow A"],["1","Flow B"],["2","Flow C"]]]],
 actions:[["send","흐름 보내기"],["toggleA","eth0 링크 전환"],["toggleB","eth1 링크 전환"]],
 init(v){return {links:[true,true],last:null,mode:v.mode,lacp:v.lacp,counts:[0,0]};},
 act(s,action,v){
  const state=structuredClone(s);state.mode=v.mode;state.lacp=v.lacp;
  if(action!=="send"){
    const i=action==="toggleA"?0:1;state.links[i]=!s.links[i];state.last=null;
    return {state,msg:[state.links[i]?"good":"warn","eth"+i+" 상태 변경",state.links[i]?"링크 UP. 다음 흐름에서 경로를 확인하세요.":"링크 DOWN. 다음 흐름의 경로가 바뀔 수 있습니다."]};
  }
  let active=[0,1].filter(i=>s.links[i]);
  if(v.mode==="lacp"&&v.lacp==="bad")active=[];
  if(!active.length){state.last=null;return {state,msg:["bad","전송 경로 없음","사용 가능한 링크 또는 정상 LACP 집계가 없습니다."]};}
  const link=active[v.mode==="backup"?0:Number(v.flow)%active.length];
  state.last=link;state.counts[link]++;
  return {state,msg:["good","eth"+link+"로 전송","Flow "+["A","B","C"][Number(v.flow)]+"가 이 링크 하나를 사용했습니다."]};
 },
 view(s){
  const primary=s.links.indexOf(true);
  const eligible=i=>s.links[i]&&(s.mode!=="lacp"||s.lacp==="ok");
  return [["lanes",[["논리 bond0",["Host","→ bond0"]],...[0,1].map(i=>["eth"+i,[["NIC "+i,eligible(i)?"good":"bad"],[!s.links[i]?"DOWN":!eligible(i)?"LACP 불일치":s.mode==="backup"&&i!==primary?"Standby":"Active",s.last===i?"good":"warn"],"스위치 포트 "+(i+1)]])]],["meters",s.counts.map((v,i)=>["eth"+i+" 전송",v,Math.max(1,s.counts[0]+s.counts[1]),""])]];
 }
};
