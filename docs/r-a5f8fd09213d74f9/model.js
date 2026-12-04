"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={path:"unc",request:"read",share:"read",ntfs:"modify"};
  const grants={none:[],read:["read"],modify:["read","write"]};
  function evaluate(c, up) {
    const remote=c.path==="unc";
    if(remote&&!up)return {passed:false,title:"SMB 연결 실패",detail:"서버 서비스가 중단되어 공유 권한 평가에 도달하지 못했습니다.",point:"transport"};
    if(remote&&!grants[c.share].includes(c.request))return {passed:false,title:"공유 권한 차단",detail:"공유의 허용 목록에 요청 권한이 없습니다.",point:"share"};
    if(!grants[c.ntfs].includes(c.request))return {passed:false,title:"NTFS 권한 차단",detail:"파일의 유효 NTFS 권한이 요청을 허용하지 않습니다.",point:"file"};
    return {passed:true,title:"파일 접근 허용",detail:remote?"공유와 NTFS에서 모두 요청 권한을 허용했습니다.":"로컬 경로는 파일의 NTFS 권한으로 검사합니다.",point:"file"};
  }
  return {
    evaluate,
    goal:"같은 파일에서 SMB 공유 권한, 유효 NTFS 권한과 서비스 상태를 분리해 접근 거부를 진단합니다.",
    scope:"한 사용자에 대한 읽기와 쓰기, 간소화한 유효 권한 비트를 사용합니다. 공유 Read/Change 등 Windows ACL의 일부를 표현합니다. 기존 세션, 서명·암호화, DFS 및 자격 증명 오류는 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/powershell/module/smbshare/get-smbshareaccess",
    presets:[["0","공유 Read · NTFS Modify"],["1","공유 Change · NTFS Read"]],
    fields:[field("path","접근 경로",[["unc","SMB · \\\\FS1\\Lab"],["local","로컬 · C:\\Lab"]]),field("request","파일 요청",[["read","읽기"],["write","쓰기"]]),field("share","유효 공유 권한",[["read","Read"],["modify","Change"],["none","접근 없음"]]),field("ntfs","유효 NTFS 권한",[["modify","Modify"],["read","Read"],["none","접근 없음"]])],
    actions:[["apply","접근 설정 적용"],["test","새 파일 접근 검사","primary"],["fault","SMB 서버 장애·복구","fault"]],
    initial(preset){return {config:preset==="1"?{...base,share:"modify",ntfs:"read"}:{...base},up:true,last:null};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft},last:null},"편집 내용 적용","다음 신규 파일 접근부터 적용한 상태를 사용합니다.");
      if(action==="fault")return result({...s,up:!s.up,last:null},"SMB 서비스 상태 변경",s.up?"LanmanServer 중단":"LanmanServer 시작",s.up?"bad":"good");
      const last=evaluate(s.config,s.up);
      return result({...s,last},last.title,last.detail,last.passed?"good":"bad");
    },
    view(s){
      const c=s.config;
      const remote=c.path==="unc";
      const fail=s.last&&!s.last.passed?s.last.point:null;
      const checkFile=["NTFS · report.txt",c.ntfs,fail==="file"?"bad":s.last?.passed?"good":null];
      return {title:"공유 경로와 로컬 경로",lanes:[
        {name:remote?"원격 SMB 흐름":"서버 로컬 접근",flow:true,nodes:[["lab-user",c.request==="read"?"Read 요청":"Write 요청","info"],...(remote?[["TCP 445 / SMB",s.up?"서비스 실행 중":"서비스 중단",fail==="transport"||!s.up?"bad":"good"],["공유 ACL · Lab",c.share==="modify"?"Change":c.share,fail==="share"?"bad":s.last?.passed?"good":null]]:[]),checkFile]},
        {name:"같은 파일의 두 경로",nodes:[["UNC","\\\\FS1\\Lab\\report.txt",remote?"info":null],["로컬","C:\\Lab\\report.txt",remote?null:"info"]]}],
        rows:[["마지막 검사",s.last?.title??"미실행"],["SMB 서비스",s.up?"실행 중":"중단"]]};
    },
    commands:[["Get-SmbShareAccess -Name Lab",s=>"Name: Lab  AccountName: CONTOSO\\lab-user\nAccessRight: "+(s.config.share==="modify"?"Change":s.config.share)],["icacls C:\\Lab\\report.txt",s=>"CONTOSO\\lab-user · "+s.config.ntfs],["Get-Service LanmanServer",s=>"LanmanServer  "+(s.up?"Running":"Stopped")]]
  };
});
