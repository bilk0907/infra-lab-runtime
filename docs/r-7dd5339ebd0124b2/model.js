"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AwsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const decisions=[["allow","요청에 Allow 일치"],["none","일치 규칙 없음"],["deny","요청에 명시적 Deny"]];
  const constraints=[["allow","이 요청 허용"],["limit","설정됨 · 일치 Allow 없음"],["deny","명시적 Deny"]];
  const base={principal:"role",action:"read",identity:"allow",resource:"none",boundary:"allow",session:"allow",scp:"allow",rcp:"allow"};
  const direct = c => (c.resource==="user"&&c.principal==="user")||(c.resource==="session"&&c.principal==="role");
  const applies = c => direct(c)||(c.resource==="role"&&c.principal==="role");
  function evaluate(c){
    const rows=[
      ["Identity policy",c.identity],
      ["Resource policy",c.resource==="deny"?"deny":applies(c)?"allow":"none"],
      ["Permissions boundary",c.boundary],
      ["Session policy",c.principal==="role"?c.session:"allow"],
      ["SCP",c.scp],
      ["RCP",c.rcp]
    ];
    const deny=rows.find(([,value])=>value==="deny");
    if(deny)return {title:"명시적 Deny",why:deny[0]+"의 일치 Deny가 요청 전체를 거부합니다.",rows,allow:false};
    const org=rows.slice(4).find(([,value])=>value==="limit");
    if(org)return {title:"조직 정책 허용 범위 밖",why:org[0]+" 허용 범위에 요청이 포함되지 않았습니다.",rows,allow:false};
    if(direct(c))return {title:"리소스 정책 직접 허용",why:"같은 계정의 사용자 또는 세션 ARN에 대한 직접 허용입니다. 경계 등의 암묵적 제한은 이 허용을 차단하지 않습니다.",rows,allow:true};
    const cap=rows.slice(2,4).find(([,value])=>value==="limit");
    if(cap)return {title:"권한 제한에 의한 거부",why:cap[0]+"의 허용 범위 밖입니다.",rows,allow:false};
    if(c.identity==="allow"||applies(c))return {title:"요청 허용",why:applies(c)?"리소스 정책의 역할 ARN 허용이 권한 제한 범위와 교차합니다.":"Identity policy의 허용이 권한 제한 범위와 교차합니다.",rows,allow:true};
    return {title:"암묵적 거부",why:"이 요청에 일치하는 Identity·Resource policy 허용이 없습니다.",rows,allow:false};
  }
  return {
    evaluate,
    goal:"같은 AWS 계정에서 IAM 사용자, 역할과 역할 세션의 권한이 정책·경계·조직 제한과 어떻게 결합되는지 비교합니다.",
    scope:"일반 IAM 사용자와 AssumeRole 세션, 같은 계정의 모의 S3 객체 요청입니다. 입력은 Action·Resource·Condition을 이미 매치한 결과입니다. IAM Access Analyzer·Policy Simulator의 완전한 구현과 교차 계정, NotPrincipal, 루트·서비스 연결 역할, 서비스별 예외는 제외합니다.",
    reference:"https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html",
    presets:[["0","Identity policy에서 허용"],["1","역할 ARN 허용 · 경계 제한"]],
    fields:[field("principal","호출 주체",[["role","AssumeRole 세션"],["user","IAM 사용자"]]),field("action","요청 Action",[["read","s3:GetObject"],["write","s3:PutObject"]]),field("identity","Identity policy",decisions),field("resource","Resource policy",[["none","일치 규칙 없음"],["role","역할 ARN에 Allow"],["session","세션 ARN으로 직접 Allow"],["user","사용자 ARN으로 직접 Allow"],["deny","요청에 명시적 Deny"]]),field("boundary","Permissions boundary",constraints),field("session","STS 세션 정책",constraints),field("scp","조직 SCP",constraints),field("rcp","리소스 RCP",constraints)],
    actions:[["apply","정책 초안 적용"],["test","요청 정책 평가","primary"]],
    initial(p){return {config:p==="1"?{...base,identity:"none",resource:"role",boundary:"limit"}:{...base},last:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},last:null},"정책 조합 적용","각 설정은 선택한 단일 요청에 대한 평가 입력입니다.");
      const last=evaluate(s.config);
      return result({...s,last},last.title,last.why,last.allow?"good":"bad");
    },
    view(s){
      const c=s.config;
      const rows=s.last?.rows??evaluate(c).rows;
      const format={allow:"Allow 일치",deny:"명시적 Deny",none:"일치하지 않음",limit:"허용 범위 밖"};
      return {title:"요청 승인과 제한 계층",lanes:[
        {name:"요청과 리소스",flow:true,nodes:[[c.principal==="role"?"역할 세션":"IAM 사용자","호출 주체","info"],[c.action==="read"?"s3:GetObject":"s3:PutObject","객체 요청"],["demo-bucket/report.txt",s.last?.title??"평가 대기",s.last?s.last.allow?"good":"bad":"wait"]]},
        {name:"해당 요청의 정책 매치",layout:"rules",nodes:rows.map(([label,v])=>[label,label==="Session policy"&&c.principal==="user"?"적용 대상 아님":format[v],v==="deny"?"bad":v==="allow"?"good":"wait"])}],
        rows:[["Resource policy의 지정 대상",c.resource],["결과",s.last?.why??"정책 평가 전"]]};},
    commands:[["aws iam get-policy-version --policy-arn <lab-policy-arn> --version-id v1",s=>"현재 예제 정책 매치: "+s.config.identity+"\nAWS CLI 실제 정책 버전 조회 명령 예시"],["aws sts get-caller-identity",s=>"Account: 111122223333\nArn 유형: "+(s.config.principal==="role"?"assumed-role 세션":"IAM 사용자")]]
  };
});
