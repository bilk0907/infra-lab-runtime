"use strict";
window.labModel={
 title:"RAID",goal:"디스크 열의 데이터·복제·패리티 배치에 장애를 넣고 읽기와 재구축 가능 여부를 비교합니다.",visual:"디스크와 스트라이프 행렬",
 scope:"같은 용량의 디스크 네 개를 사용합니다. RAID 1은 네 방향 미러입니다. RAID 5는 회전 패리티를 사용하고 누락 데이터는 XOR로 복원한다는 개념을 모의합니다. 실제 I/O, 리빌드 시간과 잠복 오류는 생략합니다. RAID는 백업을 대신하지 않습니다.",
 ref:"https://man7.org/linux/man-pages/man4/md.4.html",commands:["cat /proc/mdstat","lsblk -o NAME,SIZE,TYPE","mdadm --detail /dev/md0"],rel:[7,9],
 presets:[["RAID 5 · 회전 패리티",{level:"5",disk:"0"}],["RAID 1 · 네 방향 미러",{level:"1",disk:"0"}],["RAID 0 · 스트라이프",{level:"0",disk:"0"}]],
 fields:[["disk","대상 디스크",[["0","Disk 1"],["1","Disk 2"],["2","Disk 3"],["3","Disk 4"]]]],
 actions:[["fail","디스크 고장"],["read","배열 읽기"],["replace","빈 디스크 교체"],["rebuild","재구축"]],
 init(v){return {level:v.level,disks:Array(4).fill("정상")};},
 act(s,action,{disk}){
  const state=structuredClone(s), idx=Number(disk);
  const out=(tone,title,body)=>({state,msg:[tone,title,body]});
  const unavailable=s.disks.filter(x=>x!=="정상").length;
  const tolerance={0:0,1:3,5:1}[s.level];
  if(action==="fail"){state.disks[idx]="고장";return out("warn","디스크 장애","선택한 디스크의 데이터 열을 사용할 수 없습니다.");}
  if(action==="read")return unavailable>tolerance?out("bad","배열 읽기 실패","현재 중복 정보로 누락을 복원할 수 없습니다."):out("good",unavailable?"저하 상태 읽기":"배열 읽기 성공",unavailable?"남은 복제 또는 패리티로 읽습니다.":"모든 디스크를 사용할 수 있습니다.");
  if(action==="replace"){if(s.disks[idx]!=="고장")return out("bad","고장 디스크를 선택하세요","정상 디스크나 이미 교체한 디스크는 이 모델에서 제거하지 않습니다.");state.disks[idx]="교체됨";return out("warn","빈 디스크 교체","데이터는 재구축이 끝나야 복원됩니다.");}
  if(s.disks[idx]!=="교체됨"||unavailable>tolerance)return out("bad","재구축 불가","교체 전이거나 남은 중복 정보가 부족합니다.");
  state.disks[idx]="정상";return out("good","재구축 완료","누락됐던 스트라이프 열이 다시 정상입니다.");
 },
 view(s){
  const blocks=Array.from({length:4},(_,r)=>Array.from({length:4},(_,d)=>{
    if(s.disks[d]!=="정상")return [s.disks[d],"bad"];
    if(s.level==="1")return ["D"+r,"good"];
    if(s.level==="5"&&d===3-r)return ["P"+r,"warn"];
    return ["D"+r+"."+d,"good"];
  }));
  const preserved={0:4,1:1,5:3}[s.level];
  return [["tiles",s.disks.map((x,i)=>["Disk "+(i+1),x,x==="정상"?"good":"bad"])],["lanes",blocks.map((row,i)=>["Stripe "+i,row])],["text","1 TiB × 4 디스크 · RAID "+s.level+" 가용 용량 "+preserved+" TiB"]];
 }
};
