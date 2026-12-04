"use strict";
const build=[["API 접수","BUILD"],["Placement 할당","BUILD · scheduling"],["Neutron 포트","BUILD · networking"],["Glance 이미지 및 spawn","BUILD · spawning"],["인스턴스 실행","ACTIVE"]];
window.labModel={
 title:"VM 생성 과정",goal:"이미지·Flavor·네트워크를 바꿔 VM 생성의 상태 전이와 실패 후 자원 정리를 확인합니다.",visual:"VM 상태 전이와 자원 연결",
 scope:"이미지 기반 단일 VM과 Nova의 스케줄링·네트워킹·spawn 흐름을 단순화합니다. 실제 재시도, 생성 중 상태 이름의 표시 차이와 볼륨 부팅은 생략합니다. Flavor는 API 접수 시 고정합니다. 네트워크와 이미지 항목은 서비스 장애를 주입하는 설정입니다. 실패한 빌드의 임시 할당과 포트는 정리합니다.",
 ref:"https://docs.openstack.org/nova/latest/user/launch-instance-from-image.html",commands:["openstack server show demo-vm","openstack port list --server demo-vm"],rel:[1,3,10],
 presets:[["정상 빌드",{flavor:"small",network:"ready",image:"ready"}],["큰 Flavor",{flavor:"large",network:"ready",image:"ready"}],["포트 바인딩 문제",{flavor:"small",network:"bad",image:"ready"}],["부팅 이미지 읽기 실패",{flavor:"small",network:"ready",image:"bad"}]],
 fields:[["flavor","요청 Flavor",[["small","2 vCPU · 4 GiB"],["large","8 vCPU · 16 GiB"]]],["network","Neutron 연결 장애 주입",[["ready","정상"],["bad","포트 바인딩 실패"]]],["image","Glance 이미지 접근 장애 주입",[["ready","읽기 가능"],["bad","읽기 실패"]]]],
 actions:[["next","다음 단계"],["run","빌드 실행"],["retry","다시 제출 준비"]],
 init(){return {step:-1,status:"대기",flavor:null,allocation:false,port:false,error:""};},
 act(s,k,v){
  const state={...s}, out=(tone,title,body)=>({state,msg:[tone,title,body]});
  if(k==="retry"){Object.assign(state,this.init());return out("good","다시 제출 준비","요청 설정을 확인하고 새 빌드를 시작하세요.");}
  if(s.status==="ERROR")return out("bad","빌드 실패 상태","오류를 점검한 뒤 다시 제출 준비를 누르세요.");
  const through=k==="run"?4:Math.min(4,s.step+1);
  for(let i=s.step+1;i<=through;i++){
   state.step=i;
   if(i===0)state.flavor=v.flavor;
   const reason=i===1&&state.flavor==="large"?"NoValidHost":i===2&&v.network==="bad"?"Port binding failed":i===3&&v.image==="bad"?"Image download failed":"";
   if(reason){Object.assign(state,{status:"ERROR",error:reason,allocation:false,port:false});return out("bad",reason,"실패 지점을 표시하고 이 예제에서 만든 임시 리소스를 정리했습니다.");}
   if(i===1)state.allocation=true;
   if(i===2)state.port=true;
   state.status=build[i][1];
  }
  return state.step===4?out("good","VM ACTIVE","부팅 이미지로 Compute의 게스트가 시작됐습니다."):out("good",build[state.step][0],state.status);
 },
 view(s){return [["timeline",build.map(([title,status],i)=>[title,status,i===s.step?s.error?"bad":"good":""])],["tiles",[["접수된 Flavor",s.flavor===null?"접수 대기":s.flavor==="small"?"2 vCPU · 4 GiB":"8 vCPU · 16 GiB"],["Placement",s.allocation?"compute-a 할당":"미할당"],["Neutron",s.port?"포트 연결":"연결 없음"],["Nova 상태",s.status,s.error?"bad":""]]]];},
 probe(s,c){return c.includes("port list")?(s.port?"ID       Fixed IP       Status\nport-a   192.0.2.10     ACTIVE":"연결된 포트 없음"):"status: "+s.status+"\nfault: "+(s.error||"—")+"\nplacement: "+(s.allocation?"compute-a":"—");}
};
