"use strict";

const SpecialModel = (() => {
  const P=typeof module!=="undefined" ? require("./permissions.js") : Perm;
  const users = {
    alice:{uid:1000,gid:1000,groups:[1000,2000]},bob:{uid:1001,gid:1001,groups:[1001,2000]},
    carol:{uid:1002,gid:1002,groups:[1002]},operator:{uid:1003,gid:1003,groups:[1003],ownerPrivilege:true},
    root:{uid:0,gid:0,groups:[0]}
  };
  function access(mode,owner,group,actor,required) {
    const user=users[actor];
    const category=owner===actor ? ["Owner",6] : user.groups.includes(group) ? ["Group",3] : ["Other",0];
    return {className:category[0],ok:(((mode>>category[1])&7)&required)===required};
  }
  function check(config,required,label) {
    const result=access(config.mode,config.owner,config.group,config.actor,required);
    return {...result,note:result.className+" 권한 검사 · "+label+(result.ok ? " 있음" : " 부족")};
  }
  function execute(c) {
    const user=users[c.actor];
    const before={uid:user.uid,gid:user.gid};
    if(c.kind!=="binary") return {ok:false,before,reason:"이 실습은 일반 실행 바이너리만 실행합니다.",trace:["대상 유형 확인 · 바이너리 필요"]};
    const t=check(c,1,"실행(x)");
    if(!t.ok) return {ok:false,before,reason:"선택한 사용자의 실행(x) 권한이 없습니다.",trace:[t.note]};
    const suid=Boolean(c.mode&0o4000);
    const sgid=(c.mode&0o2010)===0o2010;
    const after={uid:suid ? users[c.owner].uid : before.uid,gid:sgid ? c.group : before.gid};
    return {ok:true,before,after,reason:"바이너리를 실행했습니다. 실제 UID와 GID는 그대로입니다.",trace:[t.note,
      suid ? "SUID · 유효 UID를 파일 소유자로 설정" : "SUID 효과 없음 · 기존 유효 UID 유지",
      sgid ? "SGID 및 그룹 x · 유효 GID를 파일 그룹으로 설정"
        : c.mode&0o2000 ? "SGID는 있지만 그룹 x가 없어 유효 GID 유지" : "SGID 없음 · 기존 유효 GID 유지"]};
  }
  function create(c) {
    const t=check(c,3,"부모 디렉터리 w+x");
    if(!t.ok) return {ok:false,reason:"부모 디렉터리에 쓰기(w)와 탐색(x)이 필요합니다.",trace:[t.note]};
    const inherited=Boolean(c.mode&0o2000);
    const group=inherited ? c.group : users[c.actor].gid;
    return {ok:true,uid:users[c.actor].uid,group,mode:0o644,reason:"새 파일의 그룹 GID "+group+" · 권한 "+P.octal(0o644),trace:[t.note,
      inherited ? "SGID 디렉터리 · 부모 그룹 상속" : "SGID 없음 · 생성자의 유효 GID 사용",
      "예제 요청 0666과 umask 0022의 결과는 0644입니다. 그룹 쓰기는 부여되지 않습니다."]};
  }
  function remove(c) {
    const t=check(c,3,"부모 디렉터리 w+x");
    if(!t.ok) return {ok:false,reason:"부모 디렉터리에 쓰기(w)와 탐색(x)이 필요합니다.",trace:[t.note]};
    if(!(c.mode&0o1000)) return {ok:true,reason:"부모 디렉터리 권한을 충족해 엔트리를 변경할 수 있습니다.",trace:[t.note,"Sticky Bit 없음"]};
    const user=users[c.actor];
    const exception=c.actor===c.childOwner ? "대상 파일 소유자" : c.actor===c.owner ? "디렉터리 소유자"
      : user.ownerPrivilege ? "적절한 특권(CAP_FOWNER)" : null;
    return {ok:Boolean(exception),reason:exception ? exception+" 예외로 허용했습니다." : "Sticky Bit가 다른 사용자 파일의 삭제·이름 변경을 제한합니다.",
      trace:[t.note,exception ? "Sticky Bit 예외 · "+exception : "Sticky Bit 예외에 해당하지 않음"]};
  }
  return {users,execute,create,remove};
})();
if(typeof module!=="undefined") module.exports=SpecialModel;
