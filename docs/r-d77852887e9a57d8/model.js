"use strict";
window.labModel={
 title:"컴퓨트 노드 장애 대응",goal:"서비스 heartbeat, 실제 VM과 관리 상태를 비교하고 격리 이후 명시적으로 Evacuation합니다.",visual:"장애 전후 노드와 인스턴스 위치",
 scope:"Nova Compute API ≥ 2.95 동작과 읽을 수 있는 공유 디스크를 가정합니다. 대상은 Evacuation 후 SHUTOFF로 남아 별도로 시작합니다. 로컬 디스크 재생성·Masakari·자동 재시작 및 Placement의 출발지 할당 청소는 다루지 않습니다.",
 ref:"https://docs.openstack.org/nova/latest/admin/evacuate.html",commands:["openstack compute service list","openstack server show demo-vm"],rel:[2,8,12],
 presets:[["출발 노드 정상",{storage:"yes",capacity:"yes"}],["공유 디스크 접근 장애",{storage:"no",capacity:"yes"}]],
 fields:[["storage","대상에서 부팅 디스크 접근",[["yes","가능"],["no","불가능"]]],["capacity","대상 Compute 자원",[["yes","여유"],["no","부족"]]]],
 actions:[["interrupt","출발 노드 전원 장애"],["fence","출발 노드 격리 확인"],["evacuate","관리자 Evacuate"],["start","대상 VM 시작"]],
 init(){return {source:true,fenced:false,host:"compute-a",api:"ACTIVE",guest:"실행"};},
 act(s,k,v){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="interrupt"){state.source=false;if(s.host==="compute-a")state.guest="중단";return out("warn","출발 노드 중단 · 자동 이전 없음","heartbeat가 끊겼습니다. 관리 화면의 마지막 ACTIVE 값은 실제 VM 상태를 보장하지 않습니다.");}
  if(k==="fence"){if(s.source)return out("bad","출발 노드가 정상","장애를 확인한 뒤 격리하세요.");state.fenced=true;return out("good","출발 노드 격리 확인","같은 디스크를 두 호스트에서 동시에 실행하지 않도록 조치했습니다.");}
  if(k==="evacuate"){
   if(s.host!=="compute-a")return out("warn","이미 대상에 있음","대상에서 인스턴스 상태를 확인하세요.");
   if(s.source||!s.fenced)return out("bad","Evacuation 전 격리 필요","원본 노드가 중단됐고 재실행하지 않음을 확인해야 합니다.");
   if(v.storage==="no"||v.capacity==="no")return out("bad","대상에서 복구 불가",v.storage==="no"?"대상에서 공유 디스크를 읽지 못합니다.":"대상 가용 자원이 부족합니다.");
   Object.assign(state,{host:"compute-b",api:"SHUTOFF",guest:"종료"});
   return out("good","대상 배치 · SHUTOFF","명시적 Evacuation이 대상을 재구성했습니다. 검증 뒤 시작하세요.");
  }
  if(s.host!=="compute-b"||s.api!=="SHUTOFF")return out("warn","대상 시작 조건 없음","대상에 배치되고 SHUTOFF인 인스턴스를 시작할 수 있습니다.");
  state.api="ACTIVE";state.guest="실행";return out("good","대상에서 게스트 실행","메모리 실행 상태를 옮긴 Live Migration과는 다른 복구입니다.");
 },
 view(s){return [["tiles",[["Compute A",s.source?"UP":s.fenced?"DOWN · 격리":"DOWN",s.source?"good":"bad"],["Compute B","UP","good"],["VM 위치",s.host],["게스트 관측",s.guest,s.guest==="실행"?"good":"bad"]]],["timeline",[["관리 API",s.api],["작업 요구",s.fenced?"격리 확인":"격리 미확인"],["대상",s.host==="compute-b"?"배치됨":"배치 없음"]]]];},
 probe(s,c){return c.includes("service list")?"nova-compute compute-a "+(s.source?"up":"down")+"\nnova-compute compute-b up":"OS-EXT-SRV-ATTR:host: "+s.host+"\nstatus: "+s.api+"\n[별도 게스트 관측] "+s.guest;}
};
