"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OpsLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const base={metric:"cpu",threshold:"75",duration:"2"};
  const metricNames={cpu:"CPU",mem:"메모리",disk:"디스크",net:"네트워크"};
  const metricKeys=Object.keys(metricNames);
  const normal={cpu:30,mem:48,disk:37,net:22};
  function nextAlert(s,value,t){
    if(value===null||value<=Number(s.config.threshold))return value===null?"No data":s.alert==="Firing"?"Resolved":"Inactive";
    const since=s.since??t;
    return t-since>=Number(s.config.duration)?"Firing":"Pending";
  }
  return {
    nextAlert,
    goal:"수집기·시계열·알림 전달의 상태를 나누고 임계값 지속과 수집 불능의 차이를 확인합니다.",
    scope:"Prometheus 계열의 1틱 평가를 모의합니다. 예제 규칙은 임계값 초과 상태가 지정 틱 동안 연속 유지될 때 Firing입니다. 누락 시 pending을 리셋합니다. 실서비스 probe 별도 경로, 지표 0–100% 예시입니다. PromQL 창·staleness 내부, 실제 Alertmanager 그룹화·라우팅은 제외합니다.",
    reference:"https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/",
    presets:[["0","Exporter와 서비스 정상"],["1","Exporter 중단 · 서비스는 응답"]],
    fields:[field("metric","평가 지표",[["cpu","CPU"],["mem","메모리"],["disk","디스크"],["net","네트워크"]]),field("threshold","초과 임계값",[["75","75%"],["90","90%"]]),field("duration","연속 지속 시간",[["2","2틱"],["3","3틱"]])],
    actions:[["apply","알림 규칙 적용"],["load","선택 지표 부하 전환","fault"],["exporter","Exporter 장애·복구","fault"],["service","서비스 장애·복구","fault"],["tick","수집·평가 다음 틱","primary"],["notify","알림 전달"]],
    initial(p){return {config:{...base},metrics:{...normal},exporter:p!=="1",service:true,t:0,since:null,series:[],alert:"Inactive",delivered:null};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},since:null,alert:"Inactive",delivered:null},"규칙 적용 완료","새 규칙으로 다음 수집부터 평가합니다.");
      if(a==="load"){
        const key=s.config.metric,high=s.metrics[key]===95;
        return result({...s,metrics:{...s.metrics,[key]:high?normal[key]:95}},"부하 상태 변경",metricNames[key]+(high?" 정상 범위":" 95%"),high?"good":"wait");
      }
      if(a==="exporter"||a==="service")return result({...s,[a]:!s[a]},a==="exporter"?"Exporter 상태 변경":"서비스 상태 변경",s[a]?"중단":"복구",s[a]?"bad":"good");
      if(a==="notify"){
        if(s.alert!=="Firing"&&s.alert!=="Resolved")return result(s,"전달할 알림 없음","Firing 또는 Resolved 상태를 기다립니다.","wait");
        if(s.delivered===s.alert)return result(s,"같은 알림 이미 전달","현재 상태의 모의 메시지를 중복 발송하지 않습니다.","wait");
        return result({...s,delivered:s.alert},"알림 전달 완료",s.alert+" · 모의 수신 채널","good");
      }
      const t=s.t+1,value=s.exporter?s.metrics[s.config.metric]:null;
      const alert=nextAlert(s,value,t);
      const since=value!==null&&value>Number(s.config.threshold)?s.since??t:null;
      const series=[...s.series,{t,samples:s.exporter?{...s.metrics}:null,probe:s.service}].slice(-8);
      return result({...s,t,series,alert,since,delivered:s.alert===alert?s.delivered:null},alert==="No data"?"수집 실패 · 지표 미확인":"평가 "+alert,(value===null?"샘플 없음":metricNames[s.config.metric]+" "+value+"%")+" · 독립 서비스 probe "+(s.service?"성공":"실패"),alert==="Firing"||alert==="No data"?"bad":alert==="Pending"?"wait":"good");
    },
    view(s){
      const latest=s.series.at(-1);
      return {title:"수집 경로와 시계열 평가",lanes:[
        {name:"운영 신호",flow:true,nodes:[["Exporter",s.exporter?"응답 가능":"수집 불가",s.exporter?"good":"bad"],["Collector / TSDB","최근 "+s.series.length+"틱"],["Alert rule",s.alert,s.alert==="Firing"||s.alert==="No data"?"bad":"info"],["전달",s.delivered??"없음"]]},
        {name:"마지막 수집 지표",layout:"metrics",nodes:metricKeys.map(k=>[metricNames[k],latest?.samples?latest.samples[k]+"%":"샘플 없음",k===s.config.metric?"info":null,latest?.samples?.[k]])},
        {name:"시간 흐름 · 최근 선택 지표",layout:"timeline",nodes:s.series.length?s.series.map(k=>["T+"+k.t,k.samples?(k.samples[s.config.metric]+"%"):"누락",k.samples?"info":"bad"]):[["시계열","수집을 시작하세요."]]}],
        rows:[["독립 서비스 probe",latest?latest.probe?"성공":"실패":"대기"],["조건 지속",s.since===null?"없음":(s.t-s.since)+"틱"]] };
    },
    example(){return "수집 up=0은 Exporter 스크레이프 실패입니다. 별도 서비스 probe와 함께 해석하세요. 누락 지표는 0%로 대체하지 않습니다.";},
    commands:[["promtool check rules lab-alerts.yml",()=> "모의 검사: rule·threshold·for 설정"],["curl -G http://prometheus.example:9090/api/v1/query --data-urlencode 'query=up'",s=>"모의 up 값: "+(s.series.length?s.series.at(-1).samples?1:0:"미수집")],["curl http://prometheus.example:9090/api/v1/alerts",s=>"모의 Alert 상태: "+s.alert+"\n전달: "+(s.delivered??"대기")]]
  };
});
