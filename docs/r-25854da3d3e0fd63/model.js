"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={path:"dynamic",deadline:"2"};
  return {
    goal:"정적 응답과 Reverse Proxy의 동적 요청을 분리하고 502·503·504가 생기는 위치를 추적합니다.",
    scope:"Web은 정적 파일과 Reverse Proxy를 겸합니다. WAS/AP는 애플리케이션 실행을 맡고 실제 배치에서는 같은 프로세스 또는 계층일 수 있습니다. 502는 upstream 연결 실패, 503은 AP 준비 부족, 504는 응답 타임아웃으로 매핑한 예제이며 구현별 매핑·캐시·재시도는 생략합니다.",
    reference:"https://www.rfc-editor.org/rfc/rfc9110.html#name-server-error-5xx",
    presets:[["0","동적 경로 · 모든 계층 정상"],["1","정적 경로 · AP 중단"]],
    fields:[field("path","HTTP 경로",[["dynamic","/api/items"],["static","/static/logo.svg"]]),field("deadline","Proxy 응답 한도",[["2","2틱"],["4","4틱"]])],
    actions:[["apply","요청 초안 적용"],["send","HTTP 요청 시작","primary"],["tick","요청 다음 단계","primary"],["link","Upstream 연결 전환","fault"],["ready","AP 준비 상태 전환","fault"],["db","DB 지연 전환","fault"]],
    initial(p){return {config:{...base,path:p==="1"?"static":"dynamic"},link:p!=="1",ready:true,slow:false,phase:0,ticks:0,request:null,last:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"다음 요청 설정 반영","진행 중인 요청은 접수 시 설정을 유지합니다.");
      if(["link","ready","db"].includes(a)){
        const key=a==="db"?"slow":a;
        return result({...s,[key]:!s[key]},"백엔드 상태 변경",key+" · "+(!s[key]?"ON":"OFF"),"info");
      }
      if(a==="send"){
        if(s.phase>0&&s.phase<4)return result(s,"요청 이미 진행 중","현재 요청을 끝낸 후 다시 전송하세요.","wait");
        return result({...s,phase:1,request:{...s.config},ticks:0,last:null},"Client 요청 출발","Web까지 모의 요청을 보냈습니다.");
      }
      const complete=(code,label,why)=>result({...s,phase:4,last:{code,why}},label,why,code===200?"good":"bad");
      if(s.phase===1&&s.request.path==="static")return complete(200,"200 · Web 정적 응답","정적 요청은 Web에서 처리됐습니다. AP와 DB를 통과하지 않았습니다.");
      if(s.phase===1){
        return result({...s,phase:2},"Reverse Proxy 연결 시도","Web에서 동적 URL을 upstream으로 라우팅합니다.");
      }
      if(s.phase===2){
        if(!s.link)return complete(502,"502 · Upstream 연결 실패","Web Proxy가 AP 소켓에 연결하지 못했습니다.");
        if(!s.ready)return complete(503,"503 · 애플리케이션 준비 안 됨","연결은 성립했지만 WAS/AP가 준비 중 또는 유지보수 상태입니다.");
        return result({...s,phase:3},"WAS/AP가 DB를 조회","AP 응답을 기다립니다.");
      }
      if(s.phase===3){
        const ticks=s.ticks+1;
        if(!s.slow||ticks>=3)return complete(200,"200 · 동적 응답","AP에서 응답을 만들고 Web을 거쳐 Client로 전달했습니다.");
        if(ticks>=Number(s.request.deadline))return complete(504,"504 · Upstream 응답 시간 초과","Web Proxy의 응답 마감까지 upstream 응답이 오지 않았습니다.");
        return result({...s,ticks},"Upstream 응답 대기",ticks+"틱 경과 · 응답 전","wait");
      }
      return result(s,"진행 중인 요청 없음","새 HTTP 요청을 보내세요.","wait");
    },
    view(s){
      return {title:"요청 경로와 실패 지점",lanes:[
        {name:"HTTP 라우팅",flow:true,active:s.phase>0&&s.phase<4?s.phase-1:-1,nodes:[["Client",s.request?.path??s.config.path],["Web / Proxy",s.last?"HTTP "+s.last.code:"경로 분기",s.last?.code>=500?"bad":"info"],["WAS / AP",!s.link?"연결 거부":s.ready?"준비 완료":"준비 안 됨",!s.link||!s.ready?"bad":null],["DB",s.slow?"느린 응답":"정상 응답",s.slow?"wait":null]]},
        {name:"응답 책임",layout:"rules",nodes:[["정적","Web이 파일 응답"],["동적","Proxy → WAS/AP → DB"],["관측",s.last?.why??"아직 HTTP 응답 없음",s.last?.code===200?"good":null]]}],
        rows:[["이 요청의 타임아웃",(s.request??s.config).deadline+"틱"],["응답 대기 경과",s.ticks+"틱"]] };
    },
    example(){return "502: 이 모델에서 upstream 연결 실패\n503: AP 준비 안 됨\n504: Proxy가 upstream의 응답을 기다리다 제한 시간 초과";},
    commands:[["curl -i https://web.example/api/items",s=>s.last?"HTTP/1.1 "+s.last.code+"\n"+s.last.why:"응답 대기"],["ss -ltn",s=>s.link?"LISTEN 0 128 127.0.0.1:8080":"모의 AP 포트에 리스너 없음"],["journalctl -u nginx -n 20",s=>s.last?.code>=500?s.last.why:"모의 Proxy 오류 없음"]]
  };
});
