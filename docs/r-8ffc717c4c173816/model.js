"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const names={learner:"lab-user",guest:"guest"};
  const bits={read:["Read"],write:["Write"],both:["Read","Write"]};
  const fmt = rights => rights.join(" + ");
  function aces(config) {
    const explicit=config.explicit==="none"?[]:[{
      subject:"lab-user",allow:config.explicit!=="deny",rights:[config.explicit==="read"?"Read":"Write"],source:"파일 · 명시적"
    }];
    const inherited=config.inherit==="on"?[
      {subject:"LabUsers",allow:config.parent==="allow",rights:["Write"],source:"부모 폴더 · 상속"},
      {subject:"LabUsers",allow:true,rights:["Read"],source:"부모 폴더 · 상속"},
      {subject:"LabUsers",allow:true,rights:["Write"],source:"상위 폴더 · 상속"}
    ]:[];
    return [...explicit,...inherited];
  }
  function check(config) {
    const groups=config.principal==="learner"?["lab-user","LabUsers"]:["guest"];
    let remaining=[...bits[config.request]];
    const trace=[];
    for (const ace of aces(config)) {
      const relevant=remaining.filter(right=>ace.rights.includes(right));
      if(!groups.includes(ace.subject)||!relevant.length){
        trace.push([ace.source,"건너뜀 · 토큰 또는 남은 권한과 불일치"]);
        continue;
      }
      if(!ace.allow){
        trace.push([ace.source,"Deny · "+fmt(relevant)]);
        return {granted:false,why:"남은 요청 권한을 일치하는 Deny ACE가 거부했습니다.",trace};
      }
      remaining=remaining.filter(right=>!relevant.includes(right));
      trace.push([ace.source,"Allow · "+fmt(relevant)]);
      if(!remaining.length)return {granted:true,why:"요청된 권한을 모두 허용했습니다.",trace};
    }
    return {granted:false,why:"허용 ACE를 평가한 뒤에도 요청 권한이 남았습니다.",trace};
  }
  return {
    check,
    goal:"사용자 및 그룹 SID와 DACL의 ACE 순서를 따라 유효 읽기·쓰기 결과를 계산합니다.",
    scope:"정규 순서 DACL과 두 권한 비트를 모델링합니다. 상속 차단은 현재 파일의 기존 상속 ACE 제거로 고정합니다. 소유자 특권, NULL DACL, 감사 및 고급 권한은 제외합니다.",
    reference:"https://learn.microsoft.com/en-us/windows/win32/secauthz/order-of-aces-in-a-dacl",
    presets:[["0","명시적 Write Allow + 부모 Write Deny"],["1","파일에 명시적 Write Deny"]],
    fields:[field("principal","접근 토큰",[["learner","lab-user · LabUsers 소속"],["guest","guest · LabUsers 미소속"]]),field("request","요청 권한",[["both","읽기 + 쓰기"],["read","읽기"],["write","쓰기"]]),field("explicit","파일 명시적 ACE",[["write","lab-user Write Allow"],["deny","lab-user Write Deny"],["read","lab-user Read Allow"],["none","없음"]]),field("inherit","부모 권한 상속",[["on","유지"],["off","차단 · 상속 ACE 제거"]]),field("parent","부모 Write ACE",[["deny","LabUsers Write Deny"],["allow","LabUsers Write Allow"]])],
    actions:[["apply","ACL 초안 적용"],["check","유효 접근 검사","primary"]],
    initial(preset){return {config:{principal:"learner",request:"both",explicit:preset==="1"?"deny":"write",inherit:"on",parent:"deny"},checked:null};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft},checked:null},"ACL 설정 적용","파일의 정규 DACL을 재구성했습니다.");
      const checked=check(s.config);
      return result({...s,checked},checked.granted?"NTFS 허용":"NTFS 거부",checked.why,checked.granted?"good":"bad");
    },
    view(s){const acl=aces(s.config);return {title:"토큰 · DACL · 요청권한",lanes:[
      {name:"접근 검사",flow:true,nodes:[[names[s.config.principal],"유효 SID 토큰","info"],["report.txt",fmt(bits[s.config.request]),"wait"],["AccessCheck",s.checked?(s.checked.granted?"허용":"거부"):"검사 대기",s.checked?(s.checked.granted?"good":"bad"):null]]},
      {name:"정규 ACE 순서",nodes:acl.length?acl.map((x,i)=>[String(i+1)+". "+x.source,x.subject+" · "+(x.allow?"Allow":"Deny")+" "+fmt(x.rights),x.allow?"good":"bad"]):[["ACE 없음","모의 DACL에 허용 항목 없음","wait"]]}],
      rows:s.checked?.trace??[["동작","초안 적용 후 검사 버튼을 눌러 ACE별 처리를 확인합니다."]]};},
    commands:[["whoami /groups",s=>s.config.principal==="learner"?"CONTOSO\\LabUsers (Enabled)":"LabUsers 소속 없음"],["icacls C:\\Lab\\report.txt",s=>aces(s.config).map(a=>a.subject+" "+(a.allow?"ALLOW":"DENY")+" "+fmt(a.rights)+" · "+a.source).join("\n")||"ACE 없음"]]
  };
});
