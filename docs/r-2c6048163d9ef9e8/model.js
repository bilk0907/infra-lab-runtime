"use strict";
window.labModel={
 title:"파일시스템 및 Mount",goal:"장치와 디렉터리를 연결하고 마운트에 가려진 원래 파일과 busy 조건을 확인합니다.",visual:"장치 연결과 보이는 경로",
 scope:"단일 마운트 네임스페이스를 쓰며 /mnt/lab을 이미 만들어 둡니다. 검사 실패는 잘못 선택한 파일시스템 종류로 모의합니다. 실제 장치를 마운트하거나 파일을 바꾸지 않습니다.",
 ref:"https://man7.org/linux/man-pages/man8/mount.8.html",commands:["lsblk -f","findmnt /mnt/lab","fuser -vm /mnt/lab"],rel:[4,8,9],
 presets:[["기존 파일이 있는 마운트 지점",{device:"ext4",type:"ext4"}],["파일시스템 종류 불일치",{device:"xfs",type:"ext4"}]],
 fields:[["device","장치",[["ext4","/dev/vdb1 · ext4"],["xfs","/dev/vdc1 · XFS"]]],["type","지정한 파일시스템",[["ext4","ext4"],["xfs","xfs"]]]],
 actions:[["mount","마운트"],["open","열린 참조 설정"],["close","열린 참조 해제"],["unmount","언마운트"]],
 init(){return {mounted:null,busy:false};},
 act(s,action,v){
  let state={...s};const out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="mount"){if(s.mounted)return out("bad","이미 마운트됨","먼저 현재 마운트 연결을 해제하세요.");if(v.device!==v.type)return out("bad","파일시스템 불일치","장치 종류와 mount -t 값을 맞춰 주세요.");state.mounted=v.device;return out("good","마운트 완료","기존 dir-note는 가려지고 장치의 volume-data가 보입니다.");}
  if(!s.mounted)return out("bad","마운트가 없음","장치를 연결한 다음 조작하세요.");
  if(action==="open"){state.busy=true;return out("warn","프로세스가 참조 중","열린 참조가 있으면 일반 umount가 실패합니다.");}
  if(action==="close"){state.busy=false;return out("good","참조 해제","이제 umount를 다시 시도할 수 있습니다.");}
  if(s.busy)return out("bad","target is busy","열린 참조를 해제한 뒤 언마운트하세요.");
  state.mounted=null;return out("good","언마운트 완료","원래 디렉터리의 dir-note가 다시 나타납니다.");
 },
 view(s){return [["tiles",[["/dev/vdb1","ext4 · "+(s.mounted==="ext4"?"연결됨":"미연결"),s.mounted==="ext4"?"good":""],["/dev/vdc1","XFS · "+(s.mounted==="xfs"?"연결됨":"미연결"),s.mounted==="xfs"?"good":""]]],["tree",[["/","루트","",[["/mnt/lab",s.mounted?"→ "+s.mounted+(s.busy?" · 참조 중":""):"원래 디렉터리",s.busy?"warn":"",[ [s.mounted?"volume-data":"dir-note","이 경로에 표시됨"] ]]]]]]];}
};
