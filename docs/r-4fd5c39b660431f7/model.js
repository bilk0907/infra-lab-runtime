"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const hosts=["node-a","node-b","node-c","node-d"];
  const base={ssh:"ok",auth:"ok",python:"ok",sudo:"ok",module:"ok"};
  const initialHosts=()=>hosts.map(id=>({id,status:"pending",reason:"실행 대기",done:id==="node-b"}));
  const labels=["대기","SSH 연결","SSH 인증","권한 상승","Python 모듈 실행","완료"];
  function processHost(h,c,stage){
    if(h.status!=="pending")return h;
    if(stage===1&&h.id==="node-c"&&c.ssh==="fail")return {...h,status:"unreachable",reason:"TCP 22 연결 실패"};
    if(stage===2&&h.id==="node-c"&&c.auth==="fail")return {...h,status:"unreachable",reason:"SSH 인증 실패"};
    if(stage===3&&h.id==="node-d"&&c.sudo==="fail")return {...h,status:"failed",reason:"become 권한 부족"};
    if(stage===4){
      if(h.id==="node-d"&&c.python==="fail")return {...h,status:"failed",reason:"원격 Python 인터프리터 없음"};
      if(h.id==="node-d"&&c.module==="fail")return {...h,status:"failed",reason:"모듈 작업 오류"};
      return {...h,status:h.done?"ok":"changed",reason:h.done?"이미 목표 상태":"목표 상태로 변경",done:true};
    }
    return {...h,reason:labels[stage]+" 정상"};
  }
  return {
    goal:"Control Node에서 SSH 연결·인증·become·모듈 실행을 단계별로 진행해 호스트별 결과를 진단합니다.",
    scope:"Linux SSH 및 원격 Python이 필요한 일반 모듈입니다. Agentless이지만 SSH 접근·인증·지원 Python(모듈에 따라 다름)과 권한 상승 설정이 필요합니다. raw 예외, Windows 연결, 플러그인 차이, 실제 원격 접속은 제외합니다.",
    reference:"https://docs.ansible.com/ansible/latest/installation_guide/intro_installation.html",
    presets:[["0","모든 호스트 연결 가능"],["1","연결·권한 장애 혼합"]],
    fields:[field("ssh","node-c TCP 22",[["ok","접근 가능"],["fail","연결 차단"]]),field("auth","node-c SSH 키",[["ok","인증 성공"],["fail","인증 실패"]]),field("sudo","node-d become",[["ok","허용"],["fail","거부"]]),field("python","node-d Python",[["ok","설치됨"],["fail","미설치"]]),field("module","node-d 모듈",[["ok","정상"],["fail","작업 실패"]])],
    actions:[["apply","접속 초안 적용"],["start","새 배치 시작","primary"],["tick","원격 실행 다음 단계","primary"],["fault","실행 중 node-c SSH 전환","fault"]],
    initial(p){return {config:p==="1"?{...base,ssh:"fail",sudo:"fail"}:{...base},hosts:initialHosts(),stage:0,latched:null,linkOverride:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"접속 설정 적용","진행 중 배치는 접수한 설정을 유지합니다.");
      if(a==="fault"){
        const current=s.linkOverride??(s.latched||s.config).ssh;
        const next=current==="ok"?"fail":"ok";
        return result({...s,linkOverride:next},"node-c 연결 상태 변경","진행 배치에서 아직 수행하지 않은 SSH 연결 단계에 적용합니다.",next==="fail"?"bad":"good");
      }
      if(a==="start"){
        if(s.stage>0&&s.stage<5)return result(s,"배치 진행 중","먼저 현재 배치를 완료하세요.","wait");
        return result({...s,stage:1,latched:{...s.config},linkOverride:null,hosts:s.hosts.map(h=>({...h,status:"pending",reason:"연결 대기"}))},"SSH 연결 대기","접속 옵션을 배치에 고정했습니다.");
      }
      if(s.stage<1||s.stage>4)return result(s,"실행 중인 배치 없음","새 배치를 시작하세요.","wait");
      const cfg={...s.latched,ssh:s.linkOverride??s.latched.ssh};
      const next={...s,stage:s.stage+1,hosts:s.hosts.map(h=>processHost(h,cfg,s.stage))};
      return result(next,next.stage===5?"호스트별 실행 결과 집계":labels[s.stage]+" 처리 완료",next.stage===5?"ok·changed·failed·unreachable을 호스트별로 확인하세요.":labels[next.stage]+" 대기",next.stage===5?"good":"info");
    },
    view(s){
      const color={ok:"good",changed:"info",unreachable:"bad",failed:"bad",pending:"wait"};
      return {title:"원격 실행 연결과 호스트별 판정",lanes:[
        {name:"Control Node → 원격 모듈",flow:true,active:Math.min(s.stage-1,2),nodes:[["Control Node","SSH client"],["SSH","TCP 22 / 키 인증"],["become","OS 사용자와 상승 권한"],["Managed Node","Python / 모듈"]]},
        {name:"호스트별 recap",layout:"slots",nodes:s.hosts.map(h=>[h.id,h.status+" · "+h.reason,color[h.status]])}],
        rows:[["현재 단계",labels[s.stage]],["실시간 SSH 장애",s.linkOverride??"배치 접수 시 설정"]]};
    },
    example(){return ["- hosts: managed","  become: true","  tasks:","    - name: Ensure a lab directory exists","      ansible.builtin.file:","        path: /var/tmp/infra-lab","        state: directory","        mode: '0755'"].join("\n");},
    commands:[["ansible-playbook -i inventory.yml remote.yml -vv",s=>s.hosts.map(h=>h.id+" : "+h.status+" · "+h.reason).join("\n")],["ansible managed -i inventory.yml -m ansible.builtin.ping",s=>"모의 접속 진행: "+labels[s.stage]+"\nAnsible ping은 SSH 및 Python 기반의 모듈 검사입니다."]]
  };
});
