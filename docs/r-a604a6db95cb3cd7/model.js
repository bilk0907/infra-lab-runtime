"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={versioning:"off",actor:"role",bucket:"private",publicBlock:"on",data:"B"};
  function authorize(c,action){
    if(c.bucket==="deny")return false;
    if(c.actor==="role")return true;
    return action==="get"&&c.bucket==="public"&&c.publicBlock==="off";
  }
  const object = (id,data) => ({id,data,marker:false});
  return {
    authorize,
    goal:"S3 객체 키, 버전과 삭제 마커를 추적하며 Bucket Policy와 Public Access Block의 영향을 확인합니다.",
    scope:"하나의 버킷과 report.txt 키, 버전 관리 미사용 또는 활성 상태를 모의합니다. 활성화 전 객체의 version ID는 null입니다. 공개 차단은 RestrictPublicBuckets 효과, ACL은 사용하지 않는 Bucket owner enforced를 가정합니다. Suspended·MFA Delete·Object Lock·동시 요청·수명 주기 규칙은 제외합니다.",
    reference:"https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeleteMarker.html",
    presets:[["0","활성 버전 관리"],["1","버전 관리 미사용"]],
    fields:[field("versioning","버전 관리",[["on","활성"],["off","미사용"]]),field("actor","요청 주체",[["role","동일 계정의 허용된 역할"],["anonymous","익명"]]),field("bucket","Bucket Policy",[["private","공개 Allow 없음"],["public","읽기 공개 Allow"],["deny","이 키의 요청에 명시적 Deny"]]),field("publicBlock","공개 접근 제한",[["on","켜짐"],["off","꺼짐"]]),field("data","새 객체 내용",[["B","본문 B"],["C","본문 C"]])],
    actions:[["apply","버킷 초안 적용"],["put","PutObject","primary"],["get","GetObject","primary"],["delete","키 삭제","fault"],["getVersion","과거 데이터 버전 조회"],["removeMarker","최신 삭제 마커 제거"]],
    initial(p){
      const enabled=p!=="1";
      return {config:{...base,versioning:enabled?"on":"off"},versions:[object(enabled?"v1":"null","A")],next:1};
    },
    step(s,a,draft){
      if(a==="apply"){
        if(s.config.versioning==="on"&&draft.versioning==="off")return result(s,"활성 버전 관리 유지","활성화한 버킷은 미사용 상태로 되돌릴 수 없습니다. Suspended는 이 실습의 범위에서 제외합니다.","bad");
        return result({...s,config:{...draft}},"버킷 설정 적용","요청 주체와 정책은 다음 요청부터 유효합니다.");
      }
      if(!authorize(s.config,a))return result(s,"403 AccessDenied","요청에 필요한 권한, 명시적 Deny 또는 공개 접근 제한을 확인하세요.","bad");
      const current=s.versions[0], enabled=s.config.versioning==="on";
      if(a==="get"){
        if(current?.marker)return result(s,"404 · 최신 삭제 마커","키 조회에서는 삭제 마커를 만나며 이전 버전 데이터는 남아 있습니다.","bad");
        return current?result(s,"200 · 객체 조회","본문 "+current.data+" · version "+current.id,"good"):result(s,"404 · 객체 없음","해당 키의 데이터가 없습니다.","bad");
      }
      if(a==="getVersion"){
        const old=s.versions.slice(1).find(v=>!v.marker);
        return old?result(s,"200 · 과거 버전 조회","본문 "+old.data+" · version "+old.id,"good"):result(s,"과거 데이터 버전 없음","최신 항목 이전에 저장된 데이터 버전이 없습니다.","wait");
      }
      if(a==="removeMarker"){
        if(!current?.marker)return result(s,"제거할 최신 마커 없음","먼저 버전 관리가 활성화된 키를 삭제하세요.","wait");
        return result({...s,versions:s.versions.slice(1)},"삭제 마커 제거","지정 version ID의 삭제 마커를 삭제했습니다.","good");
      }
      if(a==="delete"&&!enabled)return result({...s,versions:[]},"객체 제거","미사용 버킷에서 현재 데이터를 제거했습니다.","good");
      const next=s.next+1;
      const v=a==="put"?object(enabled?"v"+next:"null",s.config.data):{id:"v"+next,data:null,marker:true};
      return result({...s,next,versions:enabled?[v,...s.versions]:[v]},a==="put"?"객체 저장":"삭제 마커 생성",a==="put"?"새 본문 "+v.data+" · version "+v.id:"마커 "+v.id+"가 최신 항목이 됐습니다.","good");
    },
    view(s){
      const latest=s.versions[0],c=s.config;
      return {title:"Bucket → 객체 키 → 버전 목록",lanes:[
        {name:"객체 조회 경로",flow:true,nodes:[["요청 주체",c.actor==="anonymous"?"익명":"IAM 역할","info"],["demo-bucket","Policy "+c.bucket+" · Public Block "+c.publicBlock],["report.txt",latest?.marker?"최신 항목이 삭제 마커":latest?"현재 본문 "+latest.data:"객체 없음",latest?.marker?"bad":latest?"good":"wait"]]},
        {name:"최신 순 버전",layout:"versions",nodes:s.versions.length?s.versions.slice(0,6).map((v,i)=>[v.id+(i===0?" · 최신":""),v.marker?"Delete marker":"본문 "+v.data,v.marker?"bad":"good"]):[["버전 없음","키의 저장 항목이 비어 있습니다."]]}],
        rows:[["버전 관리",c.versioning==="on"?"Enabled":"미사용"],["객체·마커 수",String(s.versions.length)]]};
    },
    commands:[["aws s3api get-bucket-versioning --bucket demo-bucket",s=>s.config.versioning==="on"?"Status: Enabled":"(Status 없음)"],["aws s3api list-object-versions --bucket demo-bucket --prefix report.txt",s=>s.versions.map((v,i)=>"Key=report.txt VersionId="+v.id+" IsLatest="+(i===0)+" "+(v.marker?"DeleteMarkers":"Versions")).join("\n")||"빈 결과"],["aws s3api get-public-access-block --bucket demo-bucket",s=>"RestrictPublicBuckets: "+(s.config.publicBlock==="on")]]
  };
});
