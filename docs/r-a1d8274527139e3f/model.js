"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const profileLabels={domain:"Domain",private:"Private",public:"Public"};
  const base={profile:"domain",direction:"in",port:"445",ruleProfile:"domain",ruleDirection:"in",rulePort:"445",allow:"yes",block:"no",outbound:"allow",inbound:"block"};
  function verdict(c, service){
    const match=(c.ruleProfile==="any"||c.ruleProfile===c.profile)&&c.ruleDirection===c.direction&&c.rulePort===c.port;
    if(match&&c.block==="yes")return ["명시적 차단","활성 프로파일에서 일치하는 Block이 Allow보다 우선합니다.","bad"];
    if(!(match&&c.allow==="yes")&&(c.direction==="in"?c.inbound:c.outbound)==="block")return ["기본 정책 차단","일치하는 허용 규칙 없이 기본 정책이 차단합니다.","bad"];
    if(c.direction==="in"&&!service)return ["방화벽 통과 · 서비스 중단","대상 모의 TCP 리스너가 응답할 수 없습니다.","wait"];
    return ["연결 성공",match&&c.allow==="yes"?"활성 프로파일의 명시적 Allow 적용":"활성 프로파일의 기본 정책 허용","good"];
  }
  return {
    verdict,
    goal:"Windows Defender 방화벽의 활성 프로파일, 방향별 기본값 및 일치 규칙에 따라 새 TCP 연결을 추적합니다.",
    scope:"단일 호스트·활성 인터페이스·신규 TCP 흐름입니다. Domain은 Windows가 도메인을 인증한 상태의 모의 관측값입니다. 보안 연결 우회, IPsec, GPO 병합, 앱 경로와 상태 추적은 생략합니다.",
    reference:"https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/rules",
    presets:[["0","도메인 SMB 인바운드 허용"],["1","공용 프로파일 전환"]],
    fields:[field("profile","활성 프로파일 관측",[["domain","Domain"],["private","Private"],["public","Public"]]),field("direction","새 연결 방향",[["in","인바운드"],["out","아웃바운드"]]),field("port","대상 TCP 포트",[["445","445"],["443","443"]]),field("ruleProfile","규칙 프로파일",[["domain","Domain"],["private","Private"],["public","Public"],["any","모두"]]),field("ruleDirection","규칙 방향",[["in","인바운드 · 로컬 포트"],["out","아웃바운드 · 원격 포트"]]),field("rulePort","규칙 TCP 포트",[["445","445"],["443","443"]]),field("allow","일치 Allow 규칙",[["yes","활성"],["no","비활성"]]),field("block","일치 Block 규칙",[["no","비활성"],["yes","활성"]]),field("inbound","인바운드 기본값",[["block","Block"],["allow","Allow"]]),field("outbound","아웃바운드 기본값",[["allow","Allow"],["block","Block"]])],
    actions:[["apply","정책 초안 적용"],["test","새 연결 검사","primary"],["service","로컬 리스너 장애·복구","fault"]],
    initial(preset){return {config:{...base,profile:preset==="1"?"public":"domain"},service:true,checked:null};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft},checked:null},"정책 적용 완료","다음 새 연결에서 적용한 프로파일과 규칙을 사용합니다.");
      if(action==="service")return result({...s,service:!s.service,checked:null},"로컬 리스너 상태 변경",s.service?"리스너 중단":"리스너 재개",s.service?"bad":"good");
      const checked=verdict(s.config,s.service);
      return result({...s,checked},...checked);
    },
    view(s){
      const c=s.config;
      const endpoint=["Windows 리스너",s.service?"실행 중":"중단",s.service?"good":"bad"];
      const outside=["원격 장치","TCP "+c.port,"info"];
      return {title:"Windows Defender 방화벽 처리 지점",lanes:[
        {name:c.direction==="in"?"수신 경로":"송신 경로",flow:true,nodes:[c.direction==="in"?outside:endpoint,["방화벽 · "+profileLabels[c.profile],s.checked?.[0]??"새 연결 대기",s.checked?.[2]??"wait"],c.direction==="in"?endpoint:outside]},
        {name:"적용 규칙",nodes:[["프로파일",c.ruleProfile==="any"?"모두":profileLabels[c.ruleProfile]],["방향 / 포트",(c.ruleDirection==="in"?"Inbound · Local":"Outbound · Remote")+" "+c.rulePort],["조치","Allow "+c.allow+" / Block "+c.block]]}],
        rows:[["기본 Inbound / Outbound",c.inbound+" / "+c.outbound]]};
    },
    commands:[["Get-NetFirewallProfile -PolicyStore ActiveStore",s=>"Name: "+profileLabels[s.config.profile]+"\nDefaultInboundAction: "+s.config.inbound+"\nDefaultOutboundAction: "+s.config.outbound],["Get-NetFirewallRule -PolicyStore ActiveStore -DisplayName 'Lab*'",s=>"Lab Allow : "+s.config.allow+"\nLab Block : "+s.config.block+"\nDirection : "+s.config.ruleDirection+"\nProfile : "+s.config.ruleProfile],["Test-NetConnection fs1.contoso.example -Port 445",s=>s.checked?"마지막 모의 새 연결: "+s.checked[0]:"새 연결 검사 미실행"]]
  };
});
