"use strict";
window.labModel={
 title:"Cinder 볼륨 연결",goal:"볼륨 생성·연결·해제와 게스트 장치의 가용 상태를 분리해 점검합니다.",visual:"볼륨 상태와 장치 연결",
 scope:"Nova가 단일 쓰기 가능한 데이터 볼륨을 정상 VM에 연결하는 예시입니다. 예시 os-brick 커넥터 기반의 상태를 압축했습니다. 백엔드, 멀티어태치, 실제 장치명 고정, 데이터 보전과 강제 분리는 재현하지 않습니다.",
 ref:"https://docs.openstack.org/cinder/latest/contributor/attach_detach_conventions.html",commands:["openstack volume show demo-volume","lsblk -o NAME,SIZE,TYPE"],rel:[2,7],
 presets:[["정상 백엔드",{backend:"yes",busy:"no"}],["스토리지 연결 실패",{backend:"no",busy:"no"}]],
 fields:[["backend","스토리지 연결",[["yes","정상"],["no","커넥터 접근 실패"]]],["busy","게스트의 사용 상태",[["no","언마운트 완료"],["yes","마운트 중"]]]],
 actions:[["create","볼륨 요청"],["finish","생성 상태 재조회"],["attach","Nova로 연결"],["detach","안전하게 해제"]],
 init(){return {volume:"없음",device:false,attachment:"—"};},
 act(s,k,v){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="create"&&s.volume==="없음"){state.volume="creating";return out("good","볼륨 생성 요청 접수","8 GiB 볼륨이 creating입니다.");}
  if(k==="finish"&&s.volume==="creating"){state.volume="available";return out("good","볼륨 사용 가능","Cinder에서 생성을 완료했습니다.");}
  if(k==="attach"&&s.volume==="available"){
   if(v.backend==="no")return out("bad","볼륨 연결 실패","스토리지 접근 실패입니다. 예제에서 임시 attachment를 정리합니다.");
   Object.assign(state,{volume:"in-use",device:true,attachment:"att-a"});
   return out("good","게스트 블록 장치 확인","Nova와 Cinder의 연결이 완료되어 게스트에 /dev/vdb가 관측됩니다.");
  }
  if(k==="detach"&&s.volume==="in-use"){
   if(v.busy==="yes")return out("bad","해제 전 게스트 정리 필요","이 실습의 사전 점검이 해제를 막습니다. 게스트에서 사용을 끝낸 뒤 진행하세요.");
   Object.assign(state,{volume:"available",device:false,attachment:"—"});
   return out("good","볼륨 해제 완료","인스턴스에서 장치가 제거되고 볼륨은 available 상태로 남습니다.");
  }
  return out("warn","현재 단계에서 실행 불가","생성 → 상태 재조회 → 연결 또는 해제 순서를 확인하세요.");
 },
 view(s){return [["tree",[["Cinder · demo-volume",s.volume,s.volume==="in-use"?"good":"",[["Nova attachment",s.attachment,"",[["게스트",s.device?"/dev/vdb · 8 GiB":"연결 장치 없음",s.device?"good":""]]]]]]],["timeline",[["생성","creating"],["준비","available"],["연결","in-use"],["해제","available"]]]];},
 probe(s,c){return c.startsWith("lsblk")?"vda  20G disk"+(s.device?"\nvdb  8G  disk":""):"status: "+s.volume+"\nattachments: "+s.attachment;}
};
