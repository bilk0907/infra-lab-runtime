"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const defaultLinks = {site:"on",domain:"normal",ou:"on",block:"off",filter:"allow",target:"computer"};
  function evaluate(c) {
    const rows=[
      {name:"Local",value:"15분",eligible:true},
      {name:"Site",value:"10분",eligible:c.site==="on"&&c.block==="off"},
      {name:"Domain",value:"5분",eligible:c.domain==="enforced"||(c.domain==="normal"&&c.block==="off")},
      {name:"OU",value:"20분",eligible:c.ou==="on"&&c.filter==="allow"}
    ];
    if(c.target==="user")return {winner:"미구성",value:"사용자 범위 설정 없음",rows:rows.map(row=>({...row,eligible:false}))};
    const winner=c.domain==="enforced"?rows[2]:rows.filter(x=>x.eligible).at(-1);
    return {winner:winner.name,value:winner.value,rows};
  }
  return {
    evaluate,
    goal:"LSDOU 우선순위, 상속 차단, Enforced 및 보안 필터가 클라이언트의 결과 정책에 주는 영향을 비교합니다.",
    scope:"컴퓨터의 동일 단일 설정 충돌, 계층별 링크 하나, OU 보안 필터(Read 및 Apply)만 모델링합니다. 다른 설정의 병합, 링크 다수, 루프백, WMI 필터, 설정별 로그온·재부팅과 다중 DC는 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/group-policy/group-policy-processing",
    presets:[["0","Local → Site → Domain → OU"],["1","OU 상속 차단 + Domain Enforced"]],
    fields:[field("site","Site 링크",[["on","사용"],["off","해제"]]),field("domain","Domain 링크",[["normal","일반"],["enforced","Enforced"],["off","해제"]]),field("ou","OU 링크",[["on","사용"],["off","해제"]]),field("block","OU Block Inheritance",[["off","해제"],["on","차단"]]),field("filter","OU Read + Apply 권한",[["allow","보안 필터 통과"],["deny","보안 필터 제외"]]),field("target","RSoP 대상",[["computer","컴퓨터"],["user","사용자"]])],
    actions:[["apply","서버 초안 게시"],["refresh","클라이언트 정책 갱신","primary"],["fault","클라이언트 연결 전환","fault"]],
    initial(preset){
      const config=preset==="1"?{...defaultLinks,domain:"enforced",block:"on"}:{...defaultLinks};
      return {config,rev:1,applied:1,online:true,client:evaluate(config)};
    },
    step(s,action,draft){
      if(action==="apply"){
        if(Object.keys(s.config).every(key=>s.config[key]===draft[key]))return result(s,"게시할 변경 없음","서버와 초안의 설정이 같습니다.");
        return result({...s,rev:s.rev+1,config:{...draft}},"서버 GPO 변경 게시","클라이언트는 다음 성공한 갱신 전까지 기존 결과를 사용합니다.");
      }
      if(action==="fault")return result({...s,online:!s.online},"클라이언트 연결 변경",s.online?"DC·SYSVOL 응답을 모의 차단했습니다.":"DC·SYSVOL 연결을 되살렸습니다.",s.online?"bad":"good");
      if(!s.online)return result(s,"정책 갱신 실패","DC·SYSVOL에 연결할 수 없어 마지막 적용 값을 유지합니다.","bad");
      const client=evaluate(s.config);
      return result({...s,applied:s.rev,client},"클라이언트 정책 적용",client.winner+" · "+client.value,"good");
    },
    view(s){
      const planned=evaluate(s.config);
      return {title:"정책 처리 순서와 적용 세대",lanes:[
        {name:"서버 · 후보와 우선순위",flow:true,nodes:planned.rows.map(x=>[x.name,x.eligible?x.value+(x.name===planned.winner?" · 우선 적용":""):"평가 제외",x.name===planned.winner?"good":x.eligible?"info":"wait"])},
        {name:"클라이언트 반영",flow:true,nodes:[["AD·SYSVOL","게시 버전 "+s.rev,"info"],["정책 갱신",s.online?"연결 가능":"오프라인",s.online?"good":"bad"],["결과 정책",s.client.winner+" · "+s.client.value,s.applied===s.rev?"good":"wait"]]}],
        rows:[["서버 버전 / 클라이언트 버전",s.rev+" / "+s.applied],["서버 후보 계산",planned.winner+" · "+planned.value]]};
    },
    commands:[["gpresult /r",s=>"마지막 클라이언트 결과 · v"+s.applied+"\n"+s.client.winner+" · "+s.client.value],["Get-GPInheritance -Target 'OU=Lab,DC=contoso,DC=example'",s=>"GpoInheritanceBlocked : "+(s.config.block==="on")+"\nDomain link: "+s.config.domain]]
  };
});
