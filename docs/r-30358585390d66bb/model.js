"use strict";
window.labModel={
 title:"Live Migration",goal:"실행 중인 게스트의 사전 복사와 짧은 전환, 실패 시 원본 유지 과정을 실습합니다.",visual:"원본·대상과 아직 복사할 메모리",
 scope:"정상 KVM/libvirt Compute 두 대, 공유 스토리지, pre-copy만 가정합니다. 디스크 복사·post-copy·실제 시간·릴리스별 취소 제약은 생략합니다. 장애로 원본이 꺼진 경우에는 이 실습의 Live Migration 조건이 성립하지 않습니다.",
 ref:"https://docs.openstack.org/nova/latest/admin/configuring-migrations.html",commands:["openstack server migration list --server demo-vm","openstack server show demo-vm"],rel:[2,7],
 presets:[["사전 복사 정상",{link:"yes",dirty:"low",compat:"yes",source:"yes"}],["Dirty rate가 복사 속도 이상",{link:"yes",dirty:"high",compat:"yes",source:"yes"}],["Compute 호환성 문제",{link:"yes",dirty:"low",compat:"no",source:"yes"}],["원본 Compute 장애",{link:"yes",dirty:"low",compat:"yes",source:"no"}]],
 fields:[["source","원본 호스트",[["yes","운영 중 · 게스트 실행 확인"],["no","중단 · 게스트 확인 불가"]]],["link","마이그레이션 경로",[["yes","정상"],["no","통신 실패"]]],["dirty","메모리 변경량",[["low","10페이지/회"],["high","40페이지/회"]]],["compat","대상 사전 조건",[["yes","호환"],["no","CPU/자원 불일치"]]]],
 actions:[["prepare","사전 점검 및 시작"],["copy","메모리 복사 1회"],["cutover","마지막 복사 및 전환"],["abort","시도 취소"]],
 init(v){return {host:"compute-a",guest:v.source==="no"?"unknown":"running",phase:"idle",left:100,stalls:0};},
 act(s,k,v){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(s.host==="compute-a")state.guest=v.source==="no"?"unknown":"running";
  if(k==="prepare"&&["idle","failed","cancelled"].includes(s.phase)){
   if(v.source==="no"||v.compat==="no"||v.link==="no"){state.phase="failed";return out("bad","사전 점검 실패",v.source==="no"?"원본에서 VM이 실행 중이어야 합니다. 장애 복구 실습에서 Evacuation을 비교하세요.":"대상 호환성 또는 마이그레이션 경로를 확인하세요.");}
   Object.assign(state,{phase:"running",left:100,stalls:0});return out("good","사전 복사 시작","게스트는 아직 원본에서 실행됩니다.");
  }
  if(s.phase!=="running")return out("warn","진행 중인 마이그레이션 없음","사전 점검과 시작부터 진행하세요.");
  if(v.source==="no"){
   state.phase="failed";
   return out("bad","원본 호스트 중단","대상은 활성화되지 않았습니다. 마지막 배치 위치와 별개로 원본 게스트 가용성은 확인이 필요합니다.");
  }
  if(k==="abort"){state.phase="cancelled";return out("warn","마이그레이션 취소 · 원본 유지","대상 전환 전에 취소했습니다. 원본 게스트는 실행 중입니다.");}
  if(v.link==="no"){state.phase="failed";return out("bad","복사 경로 중단","원본 게스트는 실행 중입니다. 이전 경로만 복구한 뒤 다시 시도하세요.");}
  if(k==="copy"){
   const dirty=v.dirty==="high"?40:10;
   state.left=Math.min(100,Math.max(0,s.left-40)+dirty);
   state.stalls=state.left>=s.left?s.stalls+1:0;
   if(state.stalls>=3&&state.left>15){state.phase="failed";return out("bad","사전 복사 미수렴","이 모델은 같은 크기가 3번 반복되면 실패합니다. 쓰기량을 줄여 재시도하세요.");}
   return out("good","사전 복사 진행","남은 페이지 "+state.left+" / 100");
  }
  if(k==="cutover"){
   if(s.left>15)return out("warn","전환 기준 미달","남은 페이지를 15 이하로 줄이세요.");
   Object.assign(state,{host:"compute-b",phase:"completed",guest:"running",left:0});
   return out("good","대상으로 실행 전환","잠시 일시정지해 마지막 페이지를 동기화하고 대상에서 재개했습니다.");
  }
  return out("warn","이미 마이그레이션 중","메모리 복사를 진행하세요.");
 },
 view(s){
  const phaseNames={idle:"대기",running:"사전 복사 중",failed:"실패",cancelled:"취소",completed:"완료"};
  return [["tiles",[
   ["VM 마지막 배치",s.host,s.host==="compute-b"?"good":""],
   ["이 모델에서 관측한 게스트 가용성",s.guest==="unknown"?"확인 불가 · 원본 호스트 중단":"실행 중 · "+s.host,s.guest==="unknown"?"bad":"good"],
   ["마이그레이션 상태",phaseNames[s.phase],s.phase==="failed"?"bad":""]]],
   ["meters",[["남은 페이지",s.left,100,""]]],
   ["timeline",[["사전 점검","연결·CPU·자원"],["Pre-copy","실행 중인 원본에서 복사"],["Cutover","최종 페이지 동기화 후 대상에서 재개",s.phase==="completed"?"good":""]]]];
 },
 probe(s,c){return c.includes("migration list")?"status: "+s.phase+"\nmemory_remaining_pages (모의): "+s.left:"OS-EXT-SRV-ATTR:host: "+s.host+"\n[모의 게스트 관측] "+(s.guest==="unknown"?"확인 불가":"실행 중");}
};
