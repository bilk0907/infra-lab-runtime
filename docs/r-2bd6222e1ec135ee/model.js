"use strict";
window.labModel={
 title:"Keystone 인증 및 권한",goal:"인증, Project 범위 토큰과 API 정책의 서로 다른 실패 지점을 확인합니다.",visual:"신원 → 역할 할당 → 범위 토큰 → API 정책",
 scope:"Project A의 member와 reader 역할을 가진 가상 사용자입니다. VM 조회는 두 역할, VM 생성은 member에 허용되는 예시 정책입니다. 실제 서비스별 기본 정책·역할 상속·Fernet 형식 및 토큰 서명, 자격 증명 입력은 생략합니다.",
 ref:"https://docs.openstack.org/keystone/latest/admin/tokens-overview.html",commands:["openstack token issue","openstack role assignment list --names"],rel:[1,2],
 presets:[["Project A · member",{identity:"ok",role:"member",scope:"a",request:"create"}],["Project A · reader",{identity:"ok",role:"reader",scope:"a",request:"create"}],["할당 없는 프로젝트",{identity:"ok",role:"member",scope:"b",request:"list"}]],
 fields:[["identity","가상 인증 결과",[["ok","인증 성공"],["bad","인증 거부"]]],["role","Project A의 역할",[["member","member"],["reader","reader"]]],["scope","토큰 요청 범위",[["a","Project A"],["b","Project B"],["none","Unscoped"]]],["request","Project A의 API 작업",[["create","서버 생성"],["list","서버 조회"]]]],
 actions:[["issue","토큰 요청"],["expire","만료 처리"],["api","API 호출"]],
 init(){return {token:null,last:"대기",auth:"—"};},
 act(s,k,v){
  const state={...s}, out=(tone,title,body)=>{state.last=title;return {state,msg:[tone,title,body]};};
  if(k==="issue"){
   state.token=null;state.auth=v.identity==="ok"?"성공":"실패";
   if(v.identity==="bad")return out("bad","401 인증 실패","신원이 검증되지 않아 토큰을 발급하지 않았습니다.");
   if(v.scope==="b")return out("bad","Project B 범위 발급 거부","이 모델에서는 Project B에 역할이 할당되지 않았습니다.");
   state.token={scope:v.scope,role:v.scope==="a"?v.role:null,valid:true};
   return out("good","모의 토큰 발급","요청한 scope를 토큰에 고정했습니다.");
  }
  if(k==="expire"){
   if(!s.token)return out("warn","발급된 토큰 없음","먼저 토큰을 요청하세요.");
   state.token={...s.token,valid:false};return out("warn","토큰 만료됨","API에서 인증 거부를 확인하세요.");
  }
  if(!s.token?.valid)return out("bad","401 유효한 토큰 없음","발급 또는 갱신 후 API를 호출하세요.");
  if(s.token.scope!=="a"||(v.request==="create"&&s.token.role!=="member"))return out("bad","403 정책 거부","유효한 토큰이지만 요청의 프로젝트 범위 또는 역할 조건을 충족하지 않습니다.");
  return out("good",v.request==="create"?"202 생성 요청 접수":"200 조회 성공","해당 Project의 예시 정책을 통과했습니다.");
 },
 view(s){return [["flow",[["신원 인증",s.auth],["토큰",s.token?(s.token.scope==="none"?"unscoped":"Project A · "+s.token.role):"없음",s.token?.valid?"good":""],["API 정책",s.last,/^40/.test(s.last)?"bad":""]]],["table",[["예시 작업","필요 역할"],["서버 조회","reader 또는 member"],["서버 생성","member"]]]];},
 probe(s,c){return c.includes("token issue")?(s.token?"id: (모의 식별자)\nproject: "+s.token.scope+"\nrole: "+(s.token.role??"—")+"\nvalid: "+s.token.valid:"token: None"):"project-a: "+(s.token?.role??"토큰에서 확인되지 않음")+"\nAPI 결과: "+s.last;}
};
