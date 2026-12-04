"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={ca:"yes",intermediate:"yes",hostname:"ok",date:"ok",mtls:"off",client:"none"};
  function serverCheck(c){
    if(c.intermediate==="no")return ["인증서 체인 불완전","서버 Intermediate가 누락됐고 Client에 별도 캐시·AIA 조회가 없다고 가정합니다."];
    if(c.ca==="no")return ["신뢰 앵커 없음","Client trust store에 예제 Root CA가 없습니다."];
    if(c.hostname!=="ok")return ["SAN 호스트명 불일치","접속 호스트가 서버 인증서 dNSName SAN과 일치하지 않습니다."];
    if(c.date!=="ok")return ["인증서 유효기간 오류","현재 시각이 서버 인증서의 유효기간을 벗어났습니다."];
    return null;
  }
  const steps=["대기","ClientHello","ServerHello","서버 인증 검증","Finished / 암호화","실패"];
  return {
    serverCheck,
    goal:"TLS 1.3의 키 합의와 서버 인증, 선택적으로 켠 mTLS를 단계별로 분리해 검증합니다.",
    scope:"서버는 Intermediate와 leaf를 전송하고 Client는 신뢰 저장소의 Root를 사용합니다. SAN의 정확 일치, leaf 시각, 단일 CA 체인, 필수 Client 인증서를 요청하는 mTLS를 모의합니다. 실제 암호 연산·인증서 서명 검증, wildcard·OCSP·AIA·재개·PSK는 생략합니다.",
    reference:"https://www.rfc-editor.org/rfc/rfc8446.html",
    presets:[["0","일방향 서버 인증 정상"],["1","Intermediate 누락"]],
    fields:[field("ca","Client가 Root CA를 신뢰",[["yes","예제 Root 있음"],["no","Root 없음"]]),field("intermediate","서버가 제공하는 Intermediate",[["yes","포함"],["no","누락"]]),field("hostname","접속 호스트 vs SAN",[["ok","api.example 일치"],["wrong","other.example 불일치"]]),field("date","leaf 유효기간",[["ok","유효"],["expired","만료"]]),field("mtls","서버의 Client 인증 모드",[["off","서버 인증만"],["on","mTLS · Client 인증 필수"]]),field("client","Client 인증서",[["none","미제출"],["good","유효 / 신뢰됨"],["bad","신뢰 안 됨"]])],
    actions:[["apply","인증 설정 적용"],["send","새 TLS 연결","primary"],["tick","Handshake 다음 단계","primary"],["data","애플리케이션 데이터 송신"]],
    initial(p){return {config:p==="1"?{...base,intermediate:"no"}:{...base},phase:0,effective:null,error:null,packets:0};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"인증 설정 적용","다음 TLS 연결에 반영합니다. 이미 시작한 세션은 설정을 유지합니다.");
      if(a==="send")return result({...s,phase:1,effective:{...s.config},error:null,packets:0},"ClientHello","지원 버전과 예제 key share를 보냅니다.");
      if(a==="data"){
        if(s.phase!==4)return result(s,"암호화 채널 미수립","Handshake가 성공한 뒤에만 애플리케이션 데이터를 보냅니다.","bad");
        return result({...s,packets:s.packets+1},"암호화 데이터 전달","확립된 연결에서 예제 데이터 프레임을 전달했습니다.","good");
      }
      if(s.phase===1)return result({...s,phase:2},"ServerHello · 키 합의","서버가 버전과 key share를 선택했습니다. Handshake 메시지를 보호할 수 있습니다.");
      if(s.phase===2){
        const failure=serverCheck(s.effective);
        if(failure)return result({...s,phase:5,error:failure[0]},...failure,"bad");
        return result({...s,phase:3},"서버 인증 성공","신뢰 체인·SAN·유효기간을 확인했습니다.","good");
      }
      if(s.phase===3){
        if(s.effective.mtls==="on"&&s.effective.client!=="good")return result({...s,phase:5,error:"Client 인증 실패"},"Client 인증 실패","서버가 요구한 신뢰 가능한 Client 인증서가 필요합니다.","bad");
        return result({...s,phase:4},"TLS Handshake 완료",s.effective.mtls==="on"?"서로의 인증서를 확인한 mTLS 연결입니다.":"서버 신원을 확인한 암호화 연결입니다.","good");
      }
      return result(s,"진행할 Handshake 없음","새 TLS 연결을 시작하세요.","wait");
    },
    view(s){
      const c=s.effective??s.config;
      return {title:"TLS 세션과 인증서 체인",lanes:[
        {name:"신뢰 경로",flow:true,nodes:[["Client trust store",c.ca==="yes"?"Root CA 신뢰":"Root CA 누락",c.ca==="yes"?"good":"bad"],["Intermediate CA",c.intermediate==="yes"?"서버 체인에 포함":"누락",c.intermediate==="yes"?"info":"bad"],["서버 leaf","SAN api.example · "+(c.date==="ok"?"유효":"만료"),c.date==="ok"?"info":"bad"]]},
        {name:"Handshake 타임라인",flow:true,layout:"timeline",active:s.phase>0&&s.phase<4?s.phase-1:-1,nodes:[["ClientHello","버전·key share",s.phase===1?"info":null],["ServerHello","키 합의",s.phase===2?"info":null],["서버·Client 인증",c.mtls==="on"?"양방향 요구":"서버만",s.phase===5?"bad":s.phase===3?"info":null],["Finished","암호화 패킷 "+s.packets,s.phase===4?"good":null]]}],
        rows:[["접속 호스트",c.hostname==="ok"?"api.example":"other.example"],["현재 상태",s.error??steps[s.phase]]]};
    },
    example(){return "leaf → Intermediate → Client가 신뢰하는 Root. SAN과 유효기간을 별도로 검사합니다. mTLS 모드에서는 서버가 Client 인증서도 검증합니다.";},
    commands:[["openssl s_client -connect api.example:443 -servername api.example -verify_hostname api.example -verify_return_error",s=>"모의 세션 단계: "+steps[s.phase]+"\n검증 상태: "+(s.error??(s.phase>=3?"성공":"대기"))],["openssl x509 -in server.pem -noout -dates -ext subjectAltName",s=>"DNS:api.example\n모의 유효기간: "+((s.effective??s.config).date==="ok"?"유효":"만료")]]
  };
});
