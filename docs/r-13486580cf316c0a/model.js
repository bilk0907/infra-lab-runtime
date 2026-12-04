"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const ips=["192.0.2.50","192.0.2.51","192.0.2.52"];
  const scope="192.0.2.0";
  return {
    goal:"DNS 관리자의 존·A 레코드와 DHCP 관리자의 권한 부여, 범위, 제외, 임대를 점검합니다.",
    scope:"AD 도메인의 DHCP 권한 부여와 단일 IPv4 범위를 모의합니다. 활성 임대 유지는 별도 동작, 모의 시간은 3틱 임대입니다. DORA 패킷, DNS 캐시·동적 등록 및 DHCP Failover는 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows-server/networking/technologies/dhcp/dhcp-deploy-wps",
    presets:[["0","정상 존·활성 범위"],["1","누락 레코드·DHCP 미승인"]],
    fields:[field("zone","DNS 존",[["active","contoso.example 활성"],["off","존 미구성"]]),field("record","web A 레코드",[["yes","192.0.2.80"],["no","레코드 없음"]]),field("scope","DHCP 범위",[["active","활성"],["off","비활성"]]),field("exclude","제외 범위",[["middle","192.0.2.51"],["none","없음"],["all","50~52 전체"]]),field("client","클라이언트",[["pc1","LAB-PC01"],["pc2","LAB-PC02"],["pc3","LAB-PC03"]])],
    actions:[["apply","서버 초안 적용"],["resolve","DNS 레코드 조회","primary"],["lease","주소 요청·갱신","primary"],["auth","DHCP 권한 전환","fault"],["tick","임대 시간 +1"]],
    initial(preset){return {config:{zone:"active",record:preset==="1"?"no":"yes",scope:"active",exclude:"middle",client:"pc1"},authorized:preset!=="1",leases:{},time:0};},
    step(s,action,draft){
      const cfg=s.config;
      if(action==="apply")return result({...s,config:{...draft}},"서버 설정 반영","기존 임대 기록은 유지하고 이후 할당부터 범위와 제외를 평가합니다.");
      if(action==="auth")return result({...s,authorized:!s.authorized},"DHCP 권한 상태 변경",s.authorized?"AD 권한 부여 취소":"AD 권한 부여 정상",s.authorized?"bad":"good");
      if(action==="resolve"){
        if(cfg.zone==="off")return result(s,"DNS 존 없음","대상 서버가 해당 이름의 권한 있는 존을 제공하지 않습니다.","bad");
        if(cfg.record==="no")return result(s,"A 레코드 없음","권한 있는 존에 web 이름이 등록되지 않았습니다.","bad");
        return result(s,"A 레코드 확인","web.contoso.example → 192.0.2.80","good");
      }
      if(action==="tick"){
        const time=s.time+1;
        const leases=Object.fromEntries(Object.entries(s.leases).filter(([,lease])=>lease.end>time));
        return result({...s,time,leases},"임대 시간 진행","만료된 주소는 풀에 반환됩니다.");
      }
      if(!s.authorized||cfg.scope==="off")return result(s,"새 임대·갱신 불가",!s.authorized?"이 AD 환경에서 DHCP 서버가 승인되지 않았습니다.":"DHCP 범위가 비활성입니다.","bad");
      const previous=s.leases[cfg.client];
      const pool=ips.filter((_,i)=>cfg.exclude!=="all"&&(cfg.exclude!=="middle"||i!==1));
      const ip=previous?.ip??pool.find(ip=>!Object.values(s.leases).some(entry=>entry.ip===ip));
      if(!ip)return result(s,"할당 가능 주소 없음","제외 주소와 활성 임대 상태를 확인하세요.","bad");
      return result({...s,leases:{...s.leases,[cfg.client]:{ip,end:s.time+3}}},previous?"임대 갱신":"새 임대 할당",cfg.client+" · "+ip,"good");
    },
    view(s){return {title:"Windows 서버 역할 관리",lanes:[
      {name:"DNS 서버 관리자",flow:true,nodes:[["권한 있는 존",s.config.zone==="active"?"contoso.example":"존 없음",s.config.zone==="active"?"good":"bad"],["web A 레코드",s.config.zone==="active"&&s.config.record==="yes"?"192.0.2.80":"미등록",s.config.zone==="active"&&s.config.record==="yes"?"good":"wait"]]},
      {name:"DHCP Scope · 192.0.2.0/24",nodes:ips.map((ip,i)=>{const lease=Object.entries(s.leases).find(([,l])=>l.ip===ip);const excluded=s.config.exclude==="all"||(s.config.exclude==="middle"&&i===1);return [ip,lease?lease[0]+" · 만료 "+lease[1]+"틱":excluded?"제외":"미할당",lease?"good":excluded?"wait":null];})}],
      rows:[["DHCP 권한 / 범위",(s.authorized?"승인":"미승인")+" / "+(s.config.scope==="active"?"활성":"비활성")],["시간",s.time+"틱"]]};},
    commands:[["Get-DnsServerResourceRecord -ZoneName contoso.example -Name web -RRType A",s=>s.config.zone==="active"&&s.config.record==="yes"?"web   A   192.0.2.80":"존 또는 레코드를 찾을 수 없습니다."],["Get-DhcpServerv4Scope",s=>"ScopeId: "+scope+"  State: "+(s.config.scope==="active"?"Active":"Inactive")],["Get-DhcpServerv4Lease -ScopeId "+scope,s=>Object.entries(s.leases).map(([id,x])=>x.ip+"  "+id+"  모의 만료 "+x.end+"틱").join("\n")||"활성 임대 없음"]]
  };
});
