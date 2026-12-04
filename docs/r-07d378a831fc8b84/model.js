"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  return {
    goal:"DNS의 SRV 조회부터 DC 선택과 신규 도메인 로그인까지 어느 단계에서 중단되는지 확인합니다.",
    scope:"새 온라인 로그인을 가정합니다. 캐시된 로그온, 사이트별 SRV 선택과 우선순위, 실제 승격·FSMO 및 자동 DC Locator 구현은 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/dc-locator",
    presets:[["0","DNS 및 DC 2대 정상"],["1","AD DNS 설정 오류"]],
    fields:[field("dns","클라이언트 DNS",[["ad","AD DNS · 192.0.2.10"],["external","외부 DNS · 203.0.113.53"]]),field("candidate","먼저 조회할 DC",[["a","DC-A"],["b","DC-B"]])],
    actions:[["apply","DNS 초안 적용"],["locate","SRV 조회·DC 선택","primary"],["auth","신규 온라인 로그인","primary"],["a","DC-A 장애·복구","fault"],["b","DC-B 장애·복구","fault"],["srv","SRV 누락·복구","fault"]],
    initial(preset){return {config:{dns:preset==="1"?"external":"ad",candidate:"a"},up:{a:true,b:true},srv:true,selected:null,logged:false};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft},selected:null,logged:false},"DNS 초안 적용 완료","새 DC 조회부터 갱신된 DNS를 사용합니다.");
      if(action==="a"||action==="b")return result({...s,up:{...s.up,[action]:!s.up[action]},logged:false},"DC 상태 변경","대상 DC의 응답 가능 여부가 바뀌었습니다.",s.up[action]?"bad":"good");
      if(action==="srv")return result({...s,srv:!s.srv,selected:null,logged:false},"SRV 상태 변경",s.srv?"모의 DNS에서 SRV 레코드가 빠졌습니다.":"SRV 레코드를 복구했습니다.",s.srv?"bad":"good");
      if(action==="locate"){
        const state={...s,selected:null,logged:false};
        if(s.config.dns!=="ad"||!s.srv)return result(state,"SRV 조회 실패","_ldap._tcp.dc._msdcs.contoso.example 해석을 확인하세요.","bad");
        const first=s.config.candidate;
        const backup=first==="a"?"b":"a";
        const selected=s.up[first]?first:s.up[backup]?backup:null;
        if(!selected)return result(state,"응답하는 DC 없음","SRV 응답은 있지만 모의 후보가 모두 중단됐습니다.","bad");
        return result({...state,selected},"DC 검색 성공",selected===first?"우선 후보를 선택했습니다.":"우선 후보 중단으로 백업 후보를 선택했습니다.","good");
      }
      if(!s.selected||!s.up[s.selected])return result({...s,logged:false},"온라인 로그인 실패","도메인 컨트롤러를 다시 탐색하세요.","bad");
      return result({...s,logged:true},"온라인 로그인 성공","선택한 DC에서 새 로그인이 처리됐습니다.","good");
    },
    view(s){return {title:"클라이언트 · DNS · 인증 경로",lanes:[
      {name:"DC Locator",flow:true,nodes:[["LAB-PC01",s.logged?"새 로그인 성공":"새 로그인 대기",s.logged?"good":null],["DNS SRV",s.config.dns==="ad"&&s.srv?"AD SRV 응답 가능":"SRV 응답 없음",s.config.dns==="ad"&&s.srv?"info":"bad"],["선택된 DC",s.selected?"DC-"+s.selected.toUpperCase():"미선택",s.selected?"info":"wait"]]},
      {name:"도메인 컨트롤러 가용성",nodes:Object.entries(s.up).map(([id,on])=>["DC-"+id.toUpperCase(),on?"응답 가능":"중단",on?"good":"bad"])}],
      rows:[["DNS 설정",s.config.dns==="ad"?"192.0.2.10":"203.0.113.53"],["조회 대상","_ldap._tcp.dc._msdcs.contoso.example"]]};},
    commands:[["Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.contoso.example",s=>s.config.dns==="ad"&&s.srv?"SRV · dc-a.contoso.example · Port 389\nSRV · dc-b.contoso.example · Port 389":"DNS name does not exist."],["nltest /dsgetdc:contoso.example",s=>s.selected&&s.up[s.selected]?"DC: \\\\DC-"+s.selected.toUpperCase()+"\nDom Name: contoso.example":"DC 검색 필요 또는 응답 없음"]]
  };
});
