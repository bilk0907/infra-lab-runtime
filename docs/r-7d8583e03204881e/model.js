"use strict";
window.labModel={
 title:"사용자 · 그룹 · ACL",goal:"사용자, 여러 그룹과 ACL 마스크를 바꿔 파일의 최종 권한이 정해지는 순서를 확인합니다.",visual:"ACL 엔트리와 유효 권한 판정",
 scope:"단일 일반 파일의 접근 ACL을 평가합니다. 소유자·지정 사용자·일치 그룹 합집합·other 순서입니다. 마스크는 지정 사용자와 그룹 클래스에 적용합니다. 기본 ACL 상속, 디렉터리 탐색과 관리자 특권은 생략합니다.",
 ref:"https://man7.org/linux/man-pages/man5/acl.5.html",commands:["id","getfacl /srv/lab/report","stat -c '%A %U %G' /srv/lab/report"],rel:[1,2,3],
 presets:[["지정 사용자 쓰기 제한",{who:"named",mask:"4",op:"2"}],["두 그룹의 권한 합집합",{who:"group",mask:"6",op:"2"}],["소유자는 마스크 밖",{who:"owner",mask:"0",op:"2"}]],
 fields:[["who","요청 신원",[["owner","alex · 소유자"],["named","bea · 지정 사용자 (ops에도 소속)"],["group","casey · ops 및 dev 그룹"],["other","drew · 기타"]]],["mask","ACL mask",[["0","---"],["4","r--"],["5","r-x"],["6","rw-"],["7","rwx"]]],["op","요청 권한",[["4","읽기"],["2","쓰기"],["1","실행"]]]],
 actions:[["check","권한 평가"]],
 init(v){return {mask:Number(v.mask),row:"대기",raw:null,effective:null,allowed:null};},
 act(s,action,{who,mask,op}){
  const kind=who,bits=Number(mask);
  const modes={owner:6,named:6,group:4|2,other:0};
  const row={owner:"소유자",named:"지정 사용자",group:"ops ∪ dev",other:"other"}[kind];
  const raw=modes[kind];
  const effective=(kind==="named"||kind==="group")?raw&bits:raw;
  const allowed=(effective&Number(op))!==0;
  return {state:{mask:bits,row,effective,raw,allowed},msg:[allowed?"good":"bad",allowed?"접근 허용":"접근 거부",row+" 항목을 적용했습니다. 선택한 엔트리가 요청을 거부하면 다음 클래스의 권한으로 넘어가지 않습니다."]};
 },
 view(s){
  const perms=n=>n==null?"—":[4,2,1].map((b,i)=>n&b?"rwx"[i]:"-").join("");
  return [["table",[["getfacl 항목","대상","유효 권한"],["user::rw-","소유자 alex","rw-"],["user:bea:rw-","bea",perms(6&s.mask)],["group::r--","소유 그룹 ops",perms(4&s.mask)],["group:dev:-w-","dev",perms(2&s.mask)],["mask::"+perms(s.mask),"상한","—"],["other::---","기타","---"]]],["tiles",[[s.row,"원래 "+perms(s.raw)+" → 유효 "+perms(s.effective),s.allowed==null?"":s.allowed?"good":"bad"]]]];
 }
};
