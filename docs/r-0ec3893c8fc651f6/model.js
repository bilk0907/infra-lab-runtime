"use strict";
const chain=[
 ["UEFI","부팅 장치 선택"],
 ["부트로더","커널·initramfs 로드"],
 ["커널","장치 및 메모리 초기화"],
 ["initramfs","루트 장치 탐색"],
 ["rootfs 전환","실제 루트 파일시스템으로 전환"],
 ["systemd","서비스와 target 활성화"],
 ["로그인","multi-user.target 도달"]
];
const issues={
 loader:[1,"부트 항목 없음","UEFI 부트 항목과 올바른 커널 경로를 확인하세요."],
 root:[3,"루트 장치를 찾지 못함","root= 식별자와 initramfs의 스토리지 드라이버를 확인하세요."],
 unit:[5,"필수 마운트 실패","fstab 항목을 점검하고 정확한 파일시스템 식별자를 설정하세요."]
};
window.labModel={
 title:"Linux 부팅 과정",goal:"UEFI에서 로그인에 이르는 타임라인을 따라가고 장애가 멈춘 단계를 좁힙니다.",visual:"부팅 단계와 중단 지점",
 scope:"UEFI와 initramfs를 사용하는 예시입니다. root 전환 후 systemd가 시스템 target을 구성하는 경로를 순서로 단순화합니다. UEFI 서명, 암호화 볼륨, 병렬 유닛 실행은 생략합니다.",
 ref:"https://www.freedesktop.org/software/systemd/man/latest/bootup.html",commands:["journalctl -b -p warning","systemctl --failed","cat /proc/cmdline","lsblk -f"],rel:[7,10,16],
 presets:[["정상 부팅",{fault:"none"}],["부트로더 문제",{fault:"loader"}],["initramfs에서 루트 장치 누락",{fault:"root"}],["systemd 필수 마운트 실패",{fault:"unit"}]],
 fields:[["fault","장애 조건",[["none","없음"],["loader","부트 항목 누락"],["root","루트 장치 누락"],["unit","필수 마운트 실패"]]]],
 actions:[["next","다음 부팅 단계"],["run","완료 또는 장애까지 실행"],["retry","재부팅"]],
 init(){return {idx:-1,halt:false};},
 act(old,action,{fault}){
  const state={...old}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="retry"){state.idx=-1;state.halt=false;return out("good","부팅 다시 시작","장애 설정을 고친 뒤 부팅 단계를 진행하세요.");}
  if(old.halt)return out("bad","부팅 중단 상태","장애 조건을 고치고 재부팅을 누르세요.");
  if(old.idx===chain.length-1)return out("good","부팅 완료","로그인할 수 있습니다.");
  const through=action==="next"?old.idx+1:chain.length-1;
  const bad=issues[fault];
  if(bad&&bad[0]>old.idx&&bad[0]<=through){state.idx=bad[0];state.halt=true;return out("bad",bad[1],bad[2]);}
  state.idx=through;
  return through===chain.length-1?out("good","로그인 준비 완료","요청한 부팅 target에 도달했습니다."):out("good",chain[through][0]+" 완료",chain[through][1]);
 },
 view(s){return [["timeline",chain.map(([name,description],i)=>[name,i===s.idx&&s.halt?"중단 · "+description:i<=s.idx?"통과 · "+description:"대기 · "+description,i===s.idx&&s.halt?"bad":i<=s.idx?"good":""])]];}
};
