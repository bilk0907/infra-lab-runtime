"use strict";
window.labModel={
 title:"LVM",goal:"PV를 VG에 넣고 LV와 파일시스템을 따로 확장하여 용량이 변하는 층을 확인합니다.",visual:"PV → VG → LV → 파일시스템 용량",
 scope:"4 GiB PV 2개, 1 GiB 단위 선형 할당을 가정합니다. PV 이동, thin, 스냅샷과 파일시스템 축소는 생략합니다. 실제 환경에서는 파일시스템 종류에 따라 확장 명령이 다릅니다.",
 ref:"https://man7.org/linux/man-pages/man8/lvextend.8.html",commands:["pvs","vgs","lvs -o +devices","findmnt /srv/lab"],rel:[7,8],
 presets:[["첫 PV와 2 GiB LV",{more:3}]],
 fields:[["more","LV 확장량 (GiB)",{min:1,max:8}]],
 actions:[["extend","LV 확장"],["pv","두 번째 PV 추가"],["grow","파일시스템 확장"]],
 init(){return {pvs:1,lv:2,fs:2};},
 act(s,action,{more}){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(action==="pv"){if(s.pvs===2)return out("warn","이미 VG에 포함","두 번째 PV는 한 번만 추가할 수 있습니다.");state.pvs=2;return out("good","VG 용량 증가","PV 2개가 각각 4 GiB를 제공합니다.");}
  if(action==="grow"){if(s.fs===s.lv)return out("warn","확장할 공간 없음","먼저 LV를 확장하세요.");state.fs=s.lv;return out("good","파일시스템 확장 완료","파일시스템이 LV의 확장 공간을 사용할 수 있습니다.");}
  if(!Number.isInteger(more)||more<1||more>8)throw Error("1–8 GiB 사이의 정수를 입력하세요.");
  if(s.lv+more>s.pvs*4)return out("bad","VG 여유 용량 부족","할당량을 줄이거나 두 번째 PV를 추가하세요.");
  state.lv+=more;return out("good","LV 확장 완료","LV 크기만 늘었습니다. 파일시스템 확장을 별도로 적용해 비교하세요.");
 },
 view(s){return [["tiles",[["PV A","4 GiB · VG 포함","good"],["PV B",s.pvs===2?"4 GiB · VG 포함":"4 GiB · 미등록",s.pvs===2?"good":"warn"],["VG lab",s.pvs*4-s.lv+" GiB 여유"],["LV data",s.lv+" GiB"],["파일시스템",s.fs+" GiB · 사용 가능 크기"]]],["meters",[["PV 제공",s.pvs*4,8," GiB"],["LV 할당",s.lv,s.pvs*4," GiB"],["파일시스템",s.fs,s.lv," GiB"]]]];}
};
