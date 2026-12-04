"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={dc:"b",clock:"0",spn:"known"};
  return {
    goal:"Kerberos의 TGT·서비스 티켓과 DC 간 AD 개체 변경 복제를 두 독립 흐름으로 추적합니다.",
    scope:"두 쓰기 가능한 DC, 신규 티켓, 기본 5분 시간 허용차, 단일 AD 개체 속성을 가정합니다. DNS·RPC가 모두 복제에 필요하며 티켓 캐시, 암호 변경·PDC 처리, NTLM 폴백 및 복제 충돌은 제외합니다.",
    reference:"https://learn.microsoft.com/en-us/troubleshoot/windows-server/active-directory/diagnose-replication-failures",
    presets:[["0","두 DC와 복제 경로 정상"],["1","DC-B의 복제 RPC 중단"]],
    fields:[field("dc","인증에 사용할 KDC",[["b","DC-B"],["a","DC-A"]]),field("clock","클라이언트 시계 편차",[["0","0분"],["5","+5분"],["6","+6분"]]),field("spn","서비스 SPN",[["known","cifs/fs1.contoso.example 등록"],["missing","SPN 미등록"]])],
    actions:[["apply","인증 초안 적용"],["tgt","TGT 요청","primary"],["service","서비스 티켓 요청","primary"],["write","DC-A에서 속성 변경"],["replicate","DC-B가 복제 요청","primary"],["rpc","복제 RPC 장애·복구","fault"],["dns","파트너 DNS 장애·복구","fault"]],
    initial(preset){return {config:{...base},revA:1,revB:1,rpc:preset!=="1",dns:true,ticket:"none",replica:"대기"};},
    step(s,action,draft){
      if(action==="apply")return result({...s,config:{...draft},ticket:"none"},"인증 설정 적용","새 티켓을 요청하세요. DC의 복제 상태는 별도로 유지됩니다.");
      if(action==="rpc"||action==="dns"){
        const isRPC=action==="rpc", label=isRPC?"RPC":"파트너 DNS";
        return result({...s,[action]:!s[action]},"복제 경로 변경",label+(s[action]?" 중단":" 복구"),s[action]?"bad":"good");
      }
      if(action==="write")return result({...s,revA:s.revA+1,replica:"변경 전파 대기"},"DC-A 속성 변경 저장","모의 LabNote 갱신을 저장했습니다. DC-B까지 전파하려면 별도의 복제 단계가 필요합니다.");
      if(action==="replicate"){
        if(!s.dns||!s.rpc){
          const error=s.dns?"1722 RPC server unavailable":"8524 DNS lookup failure";
          return result({...s,replica:error},"AD 복제 실패",error,"bad");
        }
        return result({...s,revB:s.revA,replica:"동기화됨"},"AD 복제 성공","DC-B가 DC-A의 변경을 받아왔습니다.","good");
      }
      if(action==="tgt"){
        if(Number(s.config.clock)>5)return result({...s,ticket:"none"},"TGT 발급 실패","5분을 넘는 시계 편차로 인증이 실패했습니다.","bad");
        return result({...s,ticket:"tgt"},"TGT 발급","KDC의 Authentication Service에서 TGT를 발급했습니다.","good");
      }
      if(s.ticket==="none")return result(s,"서비스 티켓 요청 실패","먼저 TGT를 받아야 합니다.","bad");
      if(s.config.spn==="missing")return result({...s,ticket:"tgt"},"서비스 SPN 조회 실패","TGT는 있지만 대상 서비스 SPN을 찾을 수 없습니다.","bad");
      return result({...s,ticket:"service"},"서비스 티켓 발급","KDC의 Ticket Granting Service가 모의 CIFS 티켓을 발급했습니다.","good");
    },
    view(s){
      const kdc="DC-"+s.config.dc.toUpperCase();
      return {title:"Kerberos와 복제의 서로 다른 요청",lanes:[
        {name:"인증 경로",flow:true,nodes:[["LAB-PC01","시계 편차 "+s.config.clock+"분",Number(s.config.clock)>5?"bad":"info"],[kdc+" / KDC",s.ticket==="none"?"TGT 대기":"TGT 발급",s.ticket==="none"?"wait":"good"],["서비스 티켓",s.ticket==="service"?"CIFS 티켓 발급":"대기",s.ticket==="service"?"good":"wait"]]},
        {name:"복제 경로 · B가 A에서 변경을 가져옴",flow:true,nodes:[["DC-A","LabNote v"+s.revA,"info"],["DNS + RPC",s.replica,!s.dns||!s.rpc?"bad":s.revA!==s.revB?"wait":"good"],["DC-B","LabNote v"+s.revB,s.revA===s.revB?"good":"wait"]]}],
        rows:[["속성 일치",s.revA===s.revB?"동일":"변경 전파 대기"],["복제 실패 시 인증","기존 계정의 KDC 요청은 독립적으로 테스트 가능합니다."]]};
    },
    commands:[["klist",s=>s.ticket==="none"?"Cached Tickets: (0)":s.ticket==="tgt"?"Server: krbtgt/CONTOSO.EXAMPLE":"Server: krbtgt/CONTOSO.EXAMPLE\nServer: cifs/fs1.contoso.example"],["repadmin /showrepl DC-B",s=>"Inbound neighbor: DC-A\nLast attempt: "+s.replica+"\nLabNote 모의 버전 A/B: "+s.revA+"/"+s.revB],["w32tm /query /status",s=>"클라이언트 모의 시계 편차: "+s.config.clock+"분"]]
  };
});
