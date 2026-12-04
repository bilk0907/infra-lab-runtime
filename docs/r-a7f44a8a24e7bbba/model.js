"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const values = n => n.map(x=>[String(x),String(x)]);
  const base={vcpu:"4",ram:"6",demand:"full",guest:"linux"};
  function capacity(s){
    const totalCpu=(s.a?4:0)+(s.b?Number(s.config.vcpu):0);
    const ram=(s.a?6:0)+(s.b?Number(s.config.ram):0);
    const demand=(s.a?4:0)+(s.b?(s.config.demand==="full"?Number(s.config.vcpu):1):0);
    return {totalCpu,ram,demand,pressure:demand>4,share:demand?Math.min(1,4/demand):1};
  }
  return {
    capacity,
    goal:"KVM형 호스트에서 4 pCPU·16 GiB와 VM의 vCPU·가상 메모리, Guest OS의 관계를 비교합니다.",
    scope:"모의 호스트에서 CPU는 동일 가중치로 할당하고 RAM은 VM별로 전량 예약합니다. CPU 오버커밋을 허용하고 메모리 초과 시 VM-B 시작을 거부합니다. SMT·NUMA·CPU pinning·ballooning·swap, 호스트 메모리 오버헤드는 생략합니다.",
    reference:"https://www.libvirt.org/formatdomain.html",
    presets:[["0","VM-A만 실행"],["1","VM-B 메모리 초과 초안"]],
    fields:[field("vcpu","VM-B vCPU",values([2,4,8])),field("ram","VM-B 메모리 GiB",values([2,6,10,12])),field("demand","VM-B CPU 수요",[["full","모든 vCPU 바쁨"],["low","1 vCPU만 바쁨"]]),field("guest","VM-B Guest OS",[["linux","Linux"],["other","다른 게스트 OS"]])],
    actions:[["apply","VM-B 구성 적용"],["boot","VM-B 시작","primary"],["stop","VM-B 종료"],["load","VM-A 수요 제거·복구","fault"],["sample","CPU 샘플 측정","primary"]],
    initial(p){return {config:p==="1"?{...base,ram:"12"}:{...base},a:true,b:false,sample:null};},
    step(s,a,draft){
      if(a==="apply"){
        if(s.b)return result(s,"실행 중 구성 변경 보류","모의 VM-B를 종료한 뒤 구성을 바꿉니다.","wait");
        return result({...s,config:{...draft},sample:null},"VM 구성 적용","VM-B를 시작해 자원 예약을 확인하세요.");
      }
      if(a==="load"&&!s.a&&capacity({...s,a:true}).ram>16)return result(s,"메모리 예약 실패","VM-A를 다시 시작하면 메모리 예약 한도를 초과합니다.","bad");
      if(a==="load")return result({...s,a:!s.a,sample:null},"VM-A 가동 상태 변경",s.a?"VM-A 중지 · 4 vCPU 수요와 6 GiB 예약 해제":"VM-A 기동 · 4 vCPU 수요와 6 GiB 예약",s.a?"wait":"good");
      if(a==="stop")return result({...s,b:false,sample:null},"VM-B 종료","가상 메모리 예약과 CPU 수요를 해제했습니다.");
      if(a==="boot"){
        if(s.b)return result(s,"VM-B 이미 실행 중","중복 시작으로 자원이 늘지 않습니다.","wait");
        if(capacity({...s,b:true}).ram>16)return result(s,"메모리 예약 실패","VM별 예약 합계가 16 GiB를 초과합니다.","bad");
        return result({...s,b:true,sample:null},"VM-B 기동 완료","Guest OS가 VM의 가상 자원을 사용합니다.","good");
      }
      const sample=capacity(s);
      return result({...s,sample},sample.pressure?"CPU 경합 관측":"CPU 여유 또는 균형","실행 수요 "+sample.demand+" / 4 pCPU",sample.pressure?"wait":"good");
    },
    view(s){
      const c=capacity(s);
      return {title:"물리 호스트와 게스트 자원",lanes:[
        {name:"가상화 계층",flow:true,nodes:[["물리 호스트","4 pCPU · 16 GiB"],["KVM형 Hypervisor","vCPU를 pCPU에 스케줄","info"],["VM + Guest OS","가상 하드웨어에서 부팅"]]},
        {name:"CPU·메모리 관측",layout:"metrics",nodes:[["CPU 수요",c.demand+" / 4 pCPU",c.pressure?"wait":"good",Math.min(100,c.demand*25)],["메모리 예약",c.ram+" / 16 GiB","info",c.ram/16*100]]},
        {name:"VM 슬롯",layout:"slots",nodes:[["VM-A",s.a?"Linux · 4 vCPU · 6 GiB":"중지",s.a?"good":null],["VM-B",(s.b?"실행 · ":"중지 · ")+s.config.guest+" · "+s.config.vcpu+" vCPU · "+s.config.ram+" GiB",s.b?"good":"wait"]]}],
        rows:[["할당 비율",c.totalCpu+" vCPU / 4 pCPU"],["샘플 실행 기회",s.sample?Math.round(s.sample.share*100)+"% · 균등 가중치": "측정 대기"]]};
    },
    example(){return "vCPU 수는 할당량, CPU 수요는 실제로 실행할 일의 양입니다. 메모리는 이 실습에서 전량 예약합니다.";},
    commands:[["virsh list --all",s=>"vm-a "+(s.a?"running":"shut off")+"\nvm-b "+(s.b?"running":"shut off")],["virsh dominfo vm-b",s=>"CPU(s): "+s.config.vcpu+"\nMax memory: "+s.config.ram+" GiB"],["virsh domstats --vcpu",s=>"모의 CPU 수요 / pCPU: "+capacity(s).demand+"/4"]]
  };
});
