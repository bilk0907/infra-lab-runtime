"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={restore:"b",target:"b"};
  return {
    goal:"EBS의 AZ 배치 제약과 Snapshot의 시점 데이터가 새 볼륨으로 복원되는 과정을 실행합니다.",
    scope:"단일 Region에 두 AZ, quiesced 데이터의 단일 Snapshot과 복원 볼륨을 모의합니다. Snapshot 요청 시 데이터 버전을 고정합니다. 암호화·권한·IO 성능·Fast Snapshot Restore, 실제 초기화 및 다중 볼륨 일관성은 제외합니다.",
    reference:"https://docs.aws.amazon.com/ebs/latest/userguide/ebs-attaching-volume.html",
    presets:[["0","원본 볼륨과 빈 Snapshot 목록"],["1","완료된 Snapshot 보유"]],
    fields:[field("restore","복원 볼륨의 AZ",[["a","AZ-a"],["b","AZ-b"]]),field("target","연결할 EC2의 AZ",[["a","AZ-a"],["b","AZ-b"]])],
    actions:[["apply","배치 초안 적용"],["write","원본에 데이터 쓰기"],["snapshot","Snapshot 요청","primary"],["tick","작업 다음 단계","primary"],["restore","새 볼륨 복원","primary"],["attach","복원 볼륨 연결"]],
    initial(p){return {config:{...base},source:1,snapshot:p==="1"?{data:1,status:"completed"}:null,volume:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft}},"배치 요청 적용","새 복원 요청과 연결 검사에 적용합니다. 이미 생성된 볼륨의 AZ는 유지됩니다.");
      if(a==="write")return result({...s,source:s.source+1},"원본 데이터 변경","원본 v"+(s.source+1)+" · 이전 Snapshot의 시점 데이터는 유지됩니다.");
      if(a==="snapshot"){
        if(s.snapshot?.status==="pending")return result(s,"Snapshot 작업 진행 중","완료 단계까지 기다리세요.","wait");
        return result({...s,snapshot:{data:s.source,status:"pending"}},"Snapshot 생성 대기","요청 당시 원본 v"+s.source+" 데이터를 고정했습니다.","wait");
      }
      if(a==="tick"){
        if(s.snapshot?.status==="pending")return result({...s,snapshot:{...s.snapshot,status:"completed"}},"Snapshot 완료","Region에서 복원 가능한 Snapshot입니다.","good");
        if(s.volume?.status==="creating")return result({...s,volume:{...s.volume,status:"available"}},"복원 볼륨 사용 가능","대상 AZ에서 새 볼륨이 Available 상태가 됐습니다.","good");
        return result(s,"진행 중인 작업 없음","Snapshot 또는 복원 요청을 시작하세요.","wait");
      }
      if(a==="restore"){
        if(s.snapshot?.status!=="completed")return result(s,"복원 가능한 Snapshot 없음","Snapshot 상태가 completed인지 확인하세요.","bad");
        if(s.volume?.status==="creating")return result(s,"복원 작업 진행 중","기존 복원 요청이 완료될 때까지 기다리세요.","wait");
        if(s.volume?.status==="in-use")return result(s,"실습 복원 슬롯 사용 중","이 실습은 복원 볼륨 한 개를 표시합니다. 초기화 후 새 복원을 실행하세요.","wait");
        return result({...s,volume:{data:s.snapshot.data,az:s.config.restore,status:"creating"}},"복원 볼륨 생성 중","복원 위치와 Snapshot 데이터 버전을 요청 시 확정했습니다.","wait");
      }
      if(s.volume?.status!=="available")return result(s,"연결 가능한 볼륨 없음","복원 볼륨이 available이어야 합니다.","bad");
      if(s.volume.az!==s.config.target)return result(s,"AZ 불일치","복원 볼륨과 EC2의 AZ가 일치해야 합니다.","bad");
      return result({...s,volume:{...s.volume,status:"in-use"}},"EC2 연결 성공","EC2가 스냅샷 시점 데이터 v"+s.volume.data+"를 가진 볼륨을 연결했습니다.","good");
    },
    view(s){
      const snap=s.snapshot,v=s.volume;
      return {title:"원본 · Region Snapshot · 새 AZ 볼륨",lanes:[
        {name:"시점 복사와 복원",flow:true,active:snap?.status==="pending"?0:v?.status==="creating"?1:-1,nodes:[["원본 EBS · AZ-a","데이터 v"+s.source,"info"],["Region Snapshot",snap?snap.status+" · 데이터 v"+snap.data:"없음",snap?.status==="pending"?"wait":snap?"good":null],["복원 EBS",v?"AZ-"+v.az+" · "+v.status+" · 데이터 v"+v.data:"없음",v?.status==="creating"?"wait":v?"good":null]]},
        {name:"Attach의 AZ 확인",layout:"slots",nodes:[["볼륨 AZ",v?"AZ-"+v.az:"미생성"],["EC2 AZ","AZ-"+s.config.target,v?.az&&v.az!==s.config.target?"bad":null],["연결 상태",v?.status==="in-use"?"in-use":"미연결",v?.status==="in-use"?"good":"wait"]]}],
        rows:[["다음 복원 요청", "새 볼륨 AZ-"+s.config.restore],["복원 데이터",v?"Snapshot v"+v.data:"대기"]]};
    },
    commands:[["aws ec2 describe-snapshots --owner-ids self",s=>s.snapshot?"snap-demo  "+s.snapshot.status+"  모의 데이터 v"+s.snapshot.data:"Snapshot 없음"],["aws ec2 describe-volumes",s=>"vol-source  AZ-a  in-use"+(s.volume?"\nvol-restore  AZ-"+s.volume.az+"  "+s.volume.status:"")]]
  };
});
