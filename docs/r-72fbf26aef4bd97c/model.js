"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={kind:"block",mode:"file",key:"report"};
  const names={block:"Block",file:"File",object:"Object"};
  function inspect(s,c){
    if(!s.up[c.kind])return ["스토리지 연결 실패","선택한 저장소의 경로가 중단됐습니다.","bad"];
    if(c.kind==="block"){
      if(c.mode==="raw")return ["블록 I/O 성공","파일시스템 없이도 블록 장치에 오프셋 단위 I/O가 가능합니다.","good"];
      if(!s.formatted)return ["파일시스템 없음","장치는 보이지만 파일 경로에 필요한 파일시스템이 없습니다.","bad"];
      if(!s.mount.block)return ["블록 파일시스템 미마운트","파일시스템을 로컬 디렉터리 경로에 연결하세요.","bad"];
      return ["마운트 경로 읽기 성공","블록 장치 위 파일시스템에서 파일 경로를 해석했습니다.","good"];
    }
    if(c.kind==="file")return s.mount.file?["공유 파일 읽기 성공","서버의 공유 파일을 로컬 마운트 경로에서 읽었습니다.","good"]:["파일 공유 미마운트","NFS Export와 로컬 마운트 지점을 확인하세요.","bad"];
    return c.key==="report"?["객체 GET 성공","버킷과 정확한 객체 키로 데이터 및 메타데이터를 조회했습니다.","good"]:["객체 키 없음","접두사가 유사해도 다른 키에는 데이터가 없습니다.","bad"];
  }
  return {
    inspect,
    goal:"블록 오프셋, 파일 경로, 객체 키로 같은 데이터를 접근하며 필요한 계층과 장애 지점을 비교합니다.",
    scope:"가상 블록 장치, NFS 파일 공유, S3형 객체 API를 비교합니다. 객체 Fuse 마운트, 권한·동시성·캐시·네트워크 프로토콜 상세는 생략합니다. 포맷 버튼은 브라우저의 빈 가상 장치에서만 상태를 바꿉니다.",
    reference:"https://docs.aws.amazon.com/whitepapers/latest/aws-overview/storage.html",
    presets:[["0","블록 장치 연결 · 미포맷"],["1","객체 스토리지"]],
    fields:[field("kind","저장 방식",[["block","Block"],["file","File / NFS"],["object","Object / API"]]),field("mode","블록 접근 단위",[["file","마운트된 파일 경로"],["raw","블록 오프셋"]]),field("key","객체 키",[["report","logs/report.txt"],["missing","logs/missing.txt"]])],
    actions:[["apply","접근 경로 적용"],["format","모의 파일시스템 구성"],["mount","마운트 시도"],["send","읽기 요청","primary"],["fault","대상 연결 장애·복구","fault"]],
    initial(p){return {config:{...base,kind:p==="1"?"object":"block"},formatted:false,mount:{block:false,file:false},up:{block:true,file:true,object:true},last:null};},
    step(s,a,draft){
      const c=s.config;
      if(a==="apply")return result({...s,config:{...draft},last:null},"접근 경로 설정 완료","기존 장치·마운트 상태는 유지합니다.");
      if(a==="fault")return result({...s,up:{...s.up,[c.kind]:!s.up[c.kind]},last:null},"연결 상태 변경",names[c.kind]+(s.up[c.kind]?" 중단":" 복구"),s.up[c.kind]?"bad":"good");
      if(a==="format"){
        if(c.kind!=="block"||!s.up.block||s.mount.block)return result(s,"파일시스템 구성 불가","연결된 미마운트 블록 장치를 선택하세요.","bad");
        if(s.formatted)return result(s,"파일시스템 이미 존재","모의 재포맷을 하지 않습니다.","wait");
        return result({...s,formatted:true},"파일시스템 구성 완료","블록 장치에 모의 파일시스템을 구성했습니다.","good");
      }
      if(a==="mount"){
        if(c.kind==="object")return result(s,"객체는 API로 접근","버킷과 키로 GET을 실행하세요.","wait");
        if(!s.up[c.kind]||(c.kind==="block"&&!s.formatted))return result(s,"마운트 실패","연결과 파일시스템 또는 Export를 확인하세요.","bad");
        return result({...s,mount:{...s.mount,[c.kind]:true}},"마운트 완료",c.kind==="block"?"/mnt/block 연결":"/mnt/share 연결","good");
      }
      const last=inspect(s,c);
      return result({...s,last},...last);
    },
    view(s){
      const c=s.config;
      const paths={
        block:[["Block 장치","/dev/vdb",s.up.block?"info":"bad"],["파일시스템",s.formatted?"구성 완료":"없음"],["Mount",s.mount.block?"/mnt/block":"미마운트"]],
        file:[["NFS 서버","공유 파일시스템",s.up.file?"info":"bad"],["Export","/export/lab"],["Mount",s.mount.file?"/mnt/share":"미마운트"]],
        object:[["API Endpoint","HTTPS GET",s.up.object?"info":"bad"],["Bucket","demo-bucket"],["Key","logs/"+(c.key==="report"?"report.txt":"missing.txt")]]
      };
      const current=c.kind==="block"&&c.mode==="raw"?[["Block 장치","/dev/vdb",s.up.block?"info":"bad"],["Block 오프셋","4096 바이트"]]:paths[c.kind];
      return {title:"접근 단위와 경로",lanes:[
        {name:names[c.kind]+" 요청 경로",flow:true,active:s.last?.[2]==="good"?current.length-2:-1,nodes:[...current,["읽기 결과",s.last?.[0]??"대기",s.last?.[2]??"wait"]]},
        {name:"저장소별 접근 단위",layout:"rules",nodes:[["Block","장치 + 블록 주소"],["File","디렉터리 + 파일 경로"],["Object","버킷 + 전체 객체 키"]]}],
        rows:[["선택 경로",names[c.kind]],["연결",s.up[c.kind]?"가용":"중단"]]};
    },
    example(){return "Block: /dev/vdb 또는 /mnt/block/report.txt\nFile: /mnt/share/report.txt\nObject: demo-bucket / logs/report.txt";},
    commands:[["lsblk -f",s=>"vdb "+(s.up.block?(s.formatted?"ext4":"(filesystem 없음)"):"(연결 끊김)")],["findmnt",s=>[s.mount.block?"/mnt/block /dev/vdb ext4":"",s.mount.file?"/mnt/share storage.example:/export/lab nfs":""].filter(Boolean).join("\n")||"모의 마운트 없음"],["aws s3api head-object --bucket demo-bucket --key logs/report.txt",s=>s.up.object?"모의 예제 키 확인":"모의 Endpoint 연결 실패"]]
  };
});
