"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const ous = [["work","Workstations"],["servers","Servers"],["archive","Archive"]];
  const labels = Object.fromEntries(ous);
  const names = {user:"lab-user",computer:"LAB-PC01"};
  return {
    goal:"포리스트의 도메인과 OU를 따라 객체 생성·이동·비활성화의 관리 범위를 확인합니다.",
    scope:"contoso.example 포리스트와 두 도메인, 동일 도메인의 OU 이동을 모의합니다. 위임 ACL과 교차 도메인 마이그레이션, AD Recycle Bin은 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/plan/understanding-the-active-directory-logical-model",
    presets:[["0","정상 디렉터리"],["1","대상 OU 삭제 보호"]],
    fields:[field("domain","작업 도메인",[["root","contoso.example"],["child","branch.contoso.example"]]),field("ou","대상 OU",ous),field("kind","객체 유형",[["computer","컴퓨터"],["user","사용자"]])],
    actions:[["apply","초안 적용"],["create","객체 생성","primary"],["move","객체 이동"],["disable","객체 비활성화","fault"],["enable","객체 활성화"],["protect","Archive 보호 전환"],["remove","Archive 삭제 요청"]],
    initial(preset){return {config:{domain:"root",ou:"archive",kind:"computer"},entries:{computer:{ou:"work",active:true}},archive:true,protected:preset==="1"};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft}},"관리 범위 적용","다음 객체 작업부터 새 도메인과 OU를 사용합니다.");
      const {domain,ou,kind}=s.config;
      const item=s.entries[kind];
      if(domain==="child")return result(s,"도메인 경계","이 도구의 관리 권한은 contoso.example에만 위임된 것으로 가정합니다.","bad");
      if(action==="protect"){
        if(!s.archive)return result(s,"OU 없음","Archive가 삭제된 상태입니다.","bad");
        return result({...s,protected:!s.protected},"OU 보호 변경",s.protected?"Archive 보호 해제":"Archive에 실수로 삭제 방지 적용");
      }
      if(action==="remove"){
        if(!s.archive)return result(s,"OU 없음","Archive가 이미 삭제됐습니다.","wait");
        if(s.protected)return result(s,"보호된 OU","실수로 삭제 방지 설정을 확인하세요.","bad");
        if(Object.values(s.entries).some(e=>e.ou==="archive"))return result(s,"비어 있지 않은 OU","모의 실습은 비어 있는 OU만 삭제합니다.","bad");
        return result({...s,archive:false},"OU 삭제 완료","Archive가 포리스트 트리에서 빠졌습니다.","good");
      }
      if((action==="create"||action==="move")&&ou==="archive"&&!s.archive)return result(s,"OU 없음","대상 Archive OU가 없습니다.","bad");
      if(action==="create"&&item)return result(s,"동일 이름의 객체 존재",names[kind]+" 조회 후 이동 또는 상태를 변경하세요.","bad");
      if(action!=="create"&&!item)return result(s,"객체 없음","먼저 선택한 유형의 모의 객체를 생성하세요.","bad");
      const updated=action==="create"?{ou,active:true}:action==="move"?{...item,ou}:{...item,active:action==="enable"};
      const titles={create:"객체 생성 완료",move:"동일 도메인 내 이동",disable:"객체 비활성화",enable:"객체 활성화"};
      return result({...s,entries:{...s.entries,[kind]:updated}},titles[action],names[kind]+" · "+labels[updated.ou],"good");
    },
    view(s){
      const lane = (key) => [labels[key],Object.entries(s.entries).filter(([,v])=>v.ou===key).map(([kind,v])=>names[kind]+(v.active?" · 활성":" · 비활성")).join(", ")||"객체 없음",s.config.domain==="root"&&s.config.ou===key?"info":null];
      return {title:"디렉터리 객체 트리",lanes:[
        {name:"Forest · contoso.example",nodes:[["contoso.example","루트 도메인",s.config.domain==="root"?"info":null],["branch.contoso.example","자식 도메인",s.config.domain==="child"?"wait":null]]},
        {name:"contoso.example / OU",nodes:[lane("work"),lane("servers"),s.archive?lane("archive"):["Archive","삭제됨","bad"]]}],
        rows:[["선택된 작업 대상",s.config.domain+" / "+labels[s.config.ou]],["Archive 삭제 보호",s.archive?(s.protected?"설정됨":"해제"):"OU 없음"]]};
    },
    commands:[["Get-ADForest",()=> "RootDomain      : contoso.example\nDomains         : {contoso.example, branch.contoso.example}"],["Get-ADOrganizationalUnit -LDAPFilter '(objectClass=organizationalUnit)'",s=>["Workstations","Servers",...(s.archive?["Archive"]:[])].map(n=>"OU="+n+",DC=contoso,DC=example").join("\n")],["Get-ADObject -LDAPFilter '(cn=LAB-PC01)'",s=>s.entries.computer?"CN=LAB-PC01,OU="+labels[s.entries.computer.ou]+",DC=contoso,DC=example":"검색 결과 없음"]]
  };
});
