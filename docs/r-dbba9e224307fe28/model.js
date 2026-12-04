"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={rpo:"2",rto:"5",target:"latest"};
  const job=(type,point,parent=null)=>({type,point,parent,damaged:false});
  function chain(backups,target){
    const path=[];
    for(let item=backups.find(b=>b.point===target);item;item=backups.find(b=>b.point===item.parent)){
      path.unshift(item);
      if(item.type==="full")return path;
    }
    return null;
  }
  return {
    chain,
    goal:"전체·증분 백업 체인과 Snapshot의 장애 영역을 비교하고 복원·검증·서비스 재개를 분리합니다.",
    scope:"독립 저장소에 한 모의 백업 세트를 보관합니다. Snapshot은 같은 원본 스토리지의 종속 스냅샷으로 제한합니다. 별도 복제 스냅샷, 델타 최적화, 애플리케이션 일관성 절차·암호화·외부 DR은 생략합니다. 한 틱은 모의 시간입니다. restic 명령은 저장소 점검 예시이며 이 체인이 restic의 내부 복원 방식이라는 뜻은 아닙니다.",
    reference:"https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-is-different-in-the-cloud.html",
    presets:[["0","전체 + 증분 체인 정상"],["1","최신 증분이 저장 후 손상"]],
    fields:[field("rpo","목표 RPO",[["2","2틱"],["4","4틱"]]),field("rto","목표 RTO",[["3","3틱"],["5","5틱"],["8","8틱"]]),field("target","복구 원본",[["latest","최신 독립 백업"],["full","기존 전체 백업"],["snapshot","같은 저장소 Snapshot"]])],
    actions:[["apply","DR 목표·원본 적용"],["tick","운영 시간 +1","primary"],["snapshot","종속 Snapshot 생성"],["full","전체 백업"],["inc","증분 백업"],["damage","최신 백업 손상 전환","fault"],["outage","원본 저장소 상실","fault"],["restore","복구 단계 실행","primary"],["verify","복구 데이터 검증","primary"],["resume","서비스 재개","primary"]],
    initial(p){return {config:{...base},time:4,backups:[job("full",1),{...job("inc",3,1),damaged:p==="1"}],snapshot:null,outage:null,service:true,recovery:null,restored:null,verified:false,rto:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"DR 설정 적용","복구를 시작한 뒤에는 선택한 원본과 체인을 고정합니다.");
      if(a==="tick")return result({...s,time:s.time+1},"운영 시간 진행","현재 T+"+(s.time+1));
      if(a==="outage"){
        if(s.outage!==null)return result(s,"이미 원본 장애 상태","원본 저장소 상실은 한 실습 세션에 한 번 발생합니다.","wait");
        return result({...s,outage:s.time,service:false},"원본 저장소 상실","원본 데이터와 그 저장소에 의존하는 Snapshot에 접근할 수 없습니다.","bad");
      }
      if(a==="damage"){
        const latest=s.backups.at(-1);
        if(!latest)return result(s,"손상시킬 백업 없음","백업을 먼저 생성하세요.","wait");
        return result({...s,backups:[...s.backups.slice(0,-1),{...latest,damaged:!latest.damaged}]},"백업 매체 변경",latest.damaged?"최신 백업 손상 해제":"백업 작업은 성공했으나 저장본이 이후 손상됐습니다.",latest.damaged?"good":"bad");
      }
      if(a==="full"||a==="inc"||a==="snapshot"){
        if(s.outage!==null)return result(s,"원본 백업 불가","장애가 난 원본 저장소에서 새 백업을 만들 수 없습니다.","bad");
        if(a==="snapshot")return result({...s,snapshot:s.time},"종속 Snapshot 생성 완료","별도 장애 영역으로 복사하지 않았습니다.","good");
        if(s.backups.at(-1)?.point===s.time)return result(s,"같은 시점 백업 존재","시간을 진행한 뒤 새 작업을 수행하세요.","wait");
        if(a==="inc"&&!s.backups.length)return result(s,"전체 백업 선행 필요","이 예제에서 증분은 앞선 백업을 참조합니다.","bad");
        const next=job(a,s.time,a==="inc"?s.backups.at(-1).point:null);
        return result({...s,backups:[...s.backups,next]},"독립 백업 작업 성공","복구 가능 여부는 실제 복원과 데이터 검증으로 확인합니다.","good");
      }
      if(s.outage===null)return result(s,"DR 장애 시작 필요","원본 저장소 상실 상황을 주입하세요.","wait");
      if(s.service)return result(s,"서비스 이미 재개","완료된 서비스의 측정값을 유지합니다.","wait");
      if(a==="verify"){
        if(s.restored===null)return result(s,"검증할 복원 데이터 없음","먼저 복구 체인을 끝까지 복원하세요.","bad");
        return result({...s,verified:true,time:s.time+1},"복원 데이터 검증 성공","모의 체크섬과 대상 시점 데이터가 일치합니다.","good");
      }
      if(a==="resume"){
        if(!s.verified)return result(s,"서비스 재개 보류","복원 상태와 데이터 검증을 먼저 확인하세요.","bad");
        const time=s.time+1,rto=time-s.outage,rpo=s.outage-s.restored;
        return result({...s,time,rto,service:true},"서비스 재개 완료","관측 RPO "+rpo+"틱 / RTO "+rto+"틱","good");
      }
      if(s.restored!==null)return result(s,"복구 데이터 준비됨","검증 후 서비스 재개를 진행하세요.","wait");
      let recovery=s.recovery;
      if(!recovery){
        if(s.config.target==="snapshot")return result({...s,time:s.time+1},"Snapshot에 접근 불가",s.snapshot===null?"선택한 Snapshot이 없습니다.":"같은 저장소 장애 영역의 Snapshot을 읽지 못했습니다.","bad");
        const target=s.config.target==="latest"?s.backups.at(-1)?.point:s.backups.find(b=>b.type==="full")?.point;
        const path=chain(s.backups,target);
        if(!path)return result({...s,time:s.time+1},"복구 체인 불완전","전체 백업까지 이어지는 증분 체인이 없습니다.","bad");
        recovery={points:path.map(b=>b.point),index:0};
      }
      const point=recovery.points[recovery.index],backup=s.backups.find(b=>b.point===point),time=s.time+1;
      if(backup.damaged)return result({...s,time,recovery:null},"복구 실패 · 백업 손상","대체 원본을 선택하거나 모의 손상을 해제하세요.","bad");
      const index=recovery.index+1;
      if(index===recovery.points.length)return result({...s,time,recovery:null,restored:point},"데이터 복원 완료","T+"+point+" 데이터 복원 · 검증 및 서비스 재개 대기","good");
      return result({...s,time,recovery:{...recovery,index}},"복구 체인 진행","T+"+point+" 적용 · 증분 대기");
    },
    view(s){
      const loss=s.restored===null?"미확정":(s.outage-s.restored)+"틱 / "+(s.outage-s.restored<=Number(s.config.rpo)?"목표 충족":"목표 초과");
      return {title:"백업 시점과 서비스 정상화",lanes:[
        {name:"독립 복구 체인 · 이전 → 최신",layout:"timeline",flow:true,nodes:s.backups.slice(-4).map(b=>["T+"+b.point,b.type+" · 작업 성공"+(b.damaged?" / 저장본 손상":""),b.damaged?"bad":"good"])},
        {name:"복구 상태",layout:"slots",nodes:[["원본",s.outage===null?"가용":"상실 T+"+s.outage,s.outage===null?"good":"bad"],["Snapshot",s.snapshot===null?"없음":"T+"+s.snapshot+" · 원본과 같은 장애 영역",s.outage===null?null:"bad"],["새 데이터",s.restored===null?"복원 대기":"T+"+s.restored+(s.verified?" · 검증 성공":" · 미검증"),s.verified?"good":"wait"],["서비스",s.service?"응답 가능":"중단",s.service?"good":"bad"]]}],
        rows:[["현재 모의 시간",s.time+"틱"],["실제 RPO / 목표",loss+" / "+s.config.rpo+"틱"],["실제 RTO / 목표",(s.rto===null?"미확정":s.rto+"틱 · "+(s.rto<=Number(s.config.rto)?"목표 충족":"목표 초과"))+" / "+s.config.rto+"틱"]]};
    },
    example(){return "RPO: 장애 시점과 복구 데이터 시점의 차이. RTO: 장애부터 검증 후 서비스 재개까지 소요 시간. 백업 목록의 성공 표시와 복구 가능성은 별도입니다.";},
    commands:[["restic snapshots",s=>s.backups.map(b=>"T+"+b.point+" "+b.type+" · 모의 백업").join("\n")],["restic check --read-data",s=>s.backups.some(b=>b.damaged)?"모의 검증: 손상된 백업 데이터가 있습니다.":"모의 검증: 현재 저장본 이상 없음"],["curl -f https://recovery.example/health",s=>s.service?"모의 HTTP 200":"모의 서비스 응답 없음"]]
  };
});
