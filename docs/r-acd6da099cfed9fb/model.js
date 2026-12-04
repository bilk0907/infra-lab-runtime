"use strict";
const inventory=[{host:"compute-a",vcpu:8,ram:8192,reserved:1024,trait:true,used:3},{host:"compute-b",vcpu:16,ram:16384,reserved:2048,trait:false,used:4}];
window.labModel={
 title:"Nova Scheduler · Placement",goal:"리소스 공급자의 재고·사용량과 Trait 조건이 후보 및 최종 할당에 미치는 영향을 계산합니다.",visual:"리소스 공급자와 제외 조건",
 scope:"두 개의 독립 공급자와 VCPU/MEMORY_MB를 가정합니다. 오버커밋 비율은 1이며 예약 RAM을 제외합니다. CUSTOM_FAST_DISK는 가상 Trait입니다. Provider tree, NUMA·PCI·집합과 placement 경쟁 업데이트는 생략합니다.",
 ref:"https://docs.openstack.org/placement/latest/user/index.html",commands:["openstack resource provider list","openstack resource provider allocation show demo-consumer"],rel:[2,7],
 presets:[["기본 자원 요청",{cpus:4,ram:4096,trait:"no",filter:"all"}],["Trait·용량 충돌",{cpus:6,ram:4096,trait:"yes",filter:"all"}],["Scheduler 단계 제외",{cpus:4,ram:4096,trait:"yes",filter:"a"}]],
 fields:[["cpus","VCPU",{min:1,max:24}],["ram","MEMORY_MB",{min:1024,max:32768}],["trait","요구 Trait",[["no","없음"],["yes","CUSTOM_FAST_DISK"]]],["filter","스케줄러 동작",[["all","두 호스트 사용 가능"],["a","Compute A 비활성"]]]],
 actions:[["scan","할당 후보 조회"],["claim","스케줄 및 할당"],["release","할당 반납"]],
 init(v){return {v:{...v},allocation:null,checked:false,last:"대기"};},
 evaluate(v,a){
  return inventory.map(r=>{
   const used=r.used+(a?.host===r.host?a.cpus:0);
   const ram=r.ram-r.reserved-(a?.host===r.host?a.ram:0);
   const why=v.cpus>r.vcpu-used?"VCPU 부족":v.ram>ram?"MEMORY_MB 부족":v.trait==="yes"&&!r.trait?"Trait 불일치":"후보";
   return {host:r.host,why,cpus:r.vcpu-used,ram,total:r.vcpu};
  });
 },
 act(s,k,v){
  const state={...s,v:{...v},checked:true},out=(tone,title,body)=>{state.last=title;return {state,msg:[tone,title,body]};};
  if(k==="release"){state.allocation=null;return out("good","할당 반납","Consumer의 모의 자원을 반납했습니다.");}
  if(k==="claim"&&s.allocation)return out("warn","이미 할당됨","현재 Consumer 할당을 반납한 후 새로 요청하세요.");
  const placement=this.evaluate(v,s.allocation).filter(r=>r.why==="후보");
  if(!placement.length)return out("bad","Placement 후보 없음","용량이나 Trait에서 탈락한 이유를 보세요.");
  if(k==="scan")return out("good","Placement 후보 확인",placement.map(x=>x.host).join(", "));
  const filtered=placement.filter(x=>!(v.filter==="a"&&x.host==="compute-a"));
  if(!filtered.length)return out("bad","Scheduler 후보 없음","Placement에서 제안한 호스트가 스케줄러 조건에서 제외됐습니다.");
  filtered.sort((a,b)=>b.cpus-a.cpus);
  state.allocation={host:filtered[0].host,cpus:v.cpus,ram:v.ram};
  return out("good","Placement 할당 완료",state.allocation.host+"가 이 모델의 여유 VCPU 기준으로 선택됐습니다.");
 },
 view(s){return [["table",[["공급자","가용 VCPU / RAM","Placement 평가"],...this.evaluate(s.v,s.allocation).map(r=>[r.host,r.cpus+" / "+r.ram+" MB",s.checked?r.why:"대기"])]],["tiles",[["Consumer",s.allocation?s.allocation.host+" · "+s.allocation.cpus+" VCPU":"미할당",s.allocation?"good":""],["스케줄링",s.last]]]];},
 probe(s,c){return c.includes("provider list")?"compute-a | VCPU, MEMORY_MB | CUSTOM_FAST_DISK\ncompute-b | VCPU, MEMORY_MB":"allocations: "+(s.allocation?JSON.stringify(s.allocation):"{}");}
};
