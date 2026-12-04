"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const osds=["a","b","c","d"];
  const base={size:"3",min:"2",client:"cached"};
  const fresh=()=>({a:{up:true,copy:1},b:{up:true,copy:1},c:{up:true,copy:1},d:{up:true,copy:0}});
  const quorum=s=>s.mons>=2;
  const hasLatest=(s,id)=>s.osd[id].copy===s.version;
  const readable=(s,id)=>s.osd[id].up&&hasLatest(s,id);
  const members=s=>s.acting.filter(id=>readable(s,id));
  const recoverySources=s=>osds.filter(id=>readable(s,id));
  function dataplane(s){
    if(!s.peered)return "inactive · peering 대기";
    const count=members(s).length;
    if(count<Number(s.config.min))return "inactive · min_size 미달";
    return count<Number(s.config.size)?"active+undersized+degraded":"active+clean";
  }
  return {
    quorum,members,recoverySources,dataplane,
    goal:"Ceph MON 쿼럼과 복제 Pool의 PG 가용성을 분리하여 OSD 장애, Recovery 및 Backfill을 추적합니다.",
    scope:"가상 Ceph Replicated Pool, 하나의 PG, 3개 MON, OSD a·b·c와 대체 d입니다. 단일 PG 버전 번호로 최신 복구 후보를 찾습니다. 새 배치의 peering과 min_size가 I/O를 결정합니다. 기존 Client는 유효한 캐시 맵으로 이미 peering된 PG를 사용하고, 새 인증·remap·peering은 MON 쿼럼이 필요한 것으로 제한합니다. 실제 CRUSH 계산, PG 로그·객체별 복구, OSD 맵 전파·EC는 제외합니다.",
    reference:"https://docs.ceph.com/en/latest/rados/operations/pg-states/",
    presets:[["0","정상 복제 PG"],["1","MON 쿼럼 유실 · PG는 캐시 경로"]],
    fields:[field("size","복제 size",[["3","3"],["2","2"]]),field("min","I/O min_size",[["2","2"],["3","3"]]),field("client","클라이언트 접속",[["cached","기존 · 맵 캐시 유효"],["new","새 연결 · 인증/맵 필요"]])],
    actions:[["apply","Pool·Client 구성 적용"],["mon","MON 수 3↔1","fault"],["a","OSD a 전환","fault"],["b","OSD b 전환","fault"],["c","OSD c 전환","fault"],["read","PG 읽기 시험"],["write","PG 쓰기 시험","primary"],["recover","Recovery 1단계","primary"],["backfill","OSD d로 Backfill","primary"]],
    initial(p){return {config:{...base},osd:fresh(),previous:[],acting:["a","b","c"],version:1,mons:p==="1"?1:3,peered:true,mode:"대기",write:false};},
    step(s,a,draft){
      if(a==="apply"){
        if(Number(draft.min)>Number(draft.size))return result(s,"Pool 설정 거부","min_size는 size 이하여야 합니다.","bad");
        const resized=draft.size!==s.config.size;
        if((resized||draft.min!==s.config.min)&&!quorum(s))return result(s,"MON 쿼럼 필요","Pool 배치 변경에는 쿼럼이 필요합니다.","bad");
        const next={...s,config:{...draft},write:false};
        if(resized){
          const acting=[...s.acting,...osds.filter(id=>!s.acting.includes(id))].slice(0,Number(draft.size));
          Object.assign(next,{previous:s.acting,acting,peered:false,mode:"대기"});
        }
        return result(next,"Pool·Client 설정 적용",resized
          ?"이전 배치의 복제본을 보존했습니다. 새 배치는 Recovery 또는 Backfill에서 peering을 확인합니다."
          :"현재 배치와 진행 중인 복구 단계를 유지합니다.");
      }
      if(a==="mon")return result({...s,mons:quorum(s)?1:3},"MON 쿼럼 상태 변경",quorum(s)?"MON 1/3 · 제어 평면 쿼럼 유실":"MON 3/3 · 제어 평면 복구",quorum(s)?"bad":"good");
      if(osds.slice(0,3).includes(a)){
        const original=s.osd[a],up=!original.up;
        return result({...s,osd:{...s.osd,[a]:{...original,up}},write:false},"OSD 상태 변경","osd."+a+(up?" 복귀 · 상태/버전 확인":" 중단"),up?"wait":"bad");
      }
      if(a==="read"||a==="write"){
        if(s.config.client==="new"&&!quorum(s))return result({...s,write:false},"새 Client 연결 차단","새 인증·맵 갱신에 필요한 MON 쿼럼이 없습니다.","bad");
        const pg=dataplane(s);
        if(pg.startsWith("inactive"))return result({...s,write:false},a==="read"?"PG 읽기 불가":"PG 쓰기 불가",pg,"bad");
        if(a==="read")return result({...s,write:false},"PG 읽기 성공","최신 데이터 v"+s.version+"를 확인했습니다.","good");
        const latest=members(s),version=s.version+1;
        const osd={...s.osd};
        for(const id of latest)osd[id]={...osd[id],copy:version};
        return result({...s,version,osd,write:true},"PG 쓰기 성공","최신 복제본 "+latest.join(", ")+"에 v"+version+" 기록","good");
      }
      if(!quorum(s))return result(s,"MON 쿼럼 필요","이 모의 복구 흐름에서는 배치 재계산에 MON 쿼럼이 필요합니다.","bad");
      const sources=recoverySources(s);
      if(!sources.length){
        const offline=osds.filter(id=>hasLatest(s,id));
        return result(s,"복구 원본 없음",offline.length
          ?"최신 복제본 "+offline.join(", ")+"에 현재 접근할 수 없습니다."
          :"최신 복제본을 찾지 못했습니다.","bad");
      }
      if(a==="recover"){
        if(s.mode==="backfilling")return result(s,"Backfill 완료 대기","대체 OSD로 진행 중인 Backfill을 먼저 완료하세요.","wait");
        const targets=s.acting.filter(id=>s.osd[id].up);
        if(!targets.length)return result(s,"새 배치 준비 대기","복구 원본 "+sources.join(", ")+"에 접근할 수 있지만 새 배치의 OSD가 모두 중단됐습니다.","wait");
        if(s.mode==="recovering"){
          const osd={...s.osd};
          for(const id of targets)osd[id]={...osd[id],copy:s.version};
          return result({...s,osd,peered:true,mode:"대기"},"Recovery 반영 완료","원본 "+sources.join(", ")+"의 최신 데이터를 새 배치의 접근 가능한 OSD에 반영했습니다.","good");
        }
        if(s.peered&&s.acting.every(id=>!s.osd[id].up||s.osd[id].copy===s.version))return result(s,"Recovery 대상 없음","중단된 원본을 복구시키거나 대체 OSD에 Backfill을 실행하세요.","wait");
        return result({...s,mode:"recovering"},"Recovery 진행","최신 원본 후보 "+sources.join(", ")+"에서 접근 가능한 새 배치 OSD로 복구합니다.");
      }
      if(s.mode==="recovering")return result(s,"Recovery 완료 대기","진행 중인 Recovery를 먼저 완료하세요.","wait");
      if(s.mode==="backfilling"){
        return result({...s,osd:{...s.osd,d:{...s.osd.d,copy:s.version}},peered:true,mode:"대기"},"Backfill 반영 완료","원본 "+sources.join(", ")+"의 데이터를 대체 OSD d에 복제했습니다.","good");
      }
      if(s.acting.includes("d")||s.acting.every(id=>s.osd[id].up))return result(s,"Backfill 대상 없음","대체가 필요한 하위 OSD가 없습니다.","wait");
      const down=s.acting.find(id=>!s.osd[id].up);
      return result({...s,previous:s.acting,acting:s.acting.map(id=>id===down?"d":id),mode:"backfilling"},"Backfill 진행","대체 대상으로 d를 배정했습니다. 완료 단계에서 최신 원본을 다시 확인합니다.");
    },
    view(s){
      const pg=dataplane(s),mode=s.mode==="대기"?"":"+"+s.mode;
      const sources=recoverySources(s);
      return {title:"MON 쿼럼과 PG 데이터 경로",lanes:[
        {name:"제어 평면",layout:"slots",nodes:[["MON",s.mons+"/3 · "+(quorum(s)?"quorum":"no quorum"),quorum(s)?"good":"bad"],["MGR","상태·통계, 모의 실행 중","info"],["Pool", "size "+s.config.size+" / min_size "+s.config.min]]},
        {name:"데이터 평면",flow:true,active:s.write?2:-1,nodes:[["Client",s.config.client==="cached"?"캐시 맵":"신규 인증"],["Pool → PG","demo/1.0"],["현재 acting set",s.acting.join(", ")],["PG 상태",pg+mode,pg.startsWith("inactive")?"bad":pg.includes("clean")?"good":"wait"]]},
        {name:"OSD 복제본",layout:"slots",nodes:osds.map(id=>["osd."+id,(s.osd[id].up?"up":"down")+" · "+(s.osd[id].copy?"v"+s.osd[id].copy:"복제본 없음"),!s.acting.includes(id)?null:s.osd[id].up&&s.osd[id].copy===s.version?"good":"bad"])}],
        rows:[["이전 배치",s.previous.join(", ")||"없음"],["최신 복구 원본 후보",sources.join(", ")||"접근 가능한 원본 없음"],
          ["현재 배치의 최신 복제본",members(s).length+" / "+s.config.size],["MON / PG", (quorum(s)?"quorum":"no quorum")+" / "+pg]]};
    },
    example(){return "정상 쿼럼으로도 PG의 최신 복제본이 부족하면 I/O가 막힙니다. 기존 연결이 캐시 맵으로 버티는 상황은 새 인증·새 맵 배포와 구분합니다.";},
    commands:[["ceph quorum_status",s=>"모의 MON 수 "+s.mons+" · quorum "+quorum(s)],["ceph pg stat",s=>"1 PG · "+dataplane(s)+(s.mode==="대기"?"":"+"+s.mode)],["ceph osd tree",s=>osds.map(id=>"osd."+id+" "+(s.osd[id].up?"up":"down")).join("\n")]]
  };
});
