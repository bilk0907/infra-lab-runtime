"use strict";
function lab(config) {
  window.labModel={
    ...config,
    scope:"Kubernetes v1.34의 표준 API를 가정합니다. "+config.scope,
    actions:[["apply","설정 초안 적용"],...config.actions],
    init(spec) {
      return {spec:{...spec},...config.seed(spec)};
    },
    act(old,key,values) {
      const state=structuredClone(old);
      const msg=(tone,title,body)=>({state,msg:[tone,title,body]});
      if(key==="apply"){
        for(const [name,label,options] of config.fields){
          const value=values[name];
          if(Array.isArray(options)?!options.some(([v])=>v===value):!Number.isInteger(value)||value<options.min||value>options.max)
            throw Error(label+" 값이 범위를 벗어났습니다.");
        }
        state.spec={...values};
        if(config.apply)return config.apply(state,old,msg);
        return msg("good","설정 적용 완료","새 설정이 저장됐습니다. 관측 상태는 다음 단계에서 확인하세요.");
      }
      return config.step(state,key,msg);
    }
  };
}
const choice=(key,title,...options)=>[key,title,options];
const range=(key,title,min,max)=>[key,title,{min,max}];
const normal=["on","정상"], off=["off","장애"];
const yes=["yes","예"], no=["no","아니요"];

lab({
 title:"Liveness · Readiness · Startup Probe",goal:"세 Probe의 결과가 기동 게이트, 서비스 트래픽, 재시작에 주는 효과를 분리해 봅니다.",visual:"Startup 게이트와 Ready·Restart 상태",
 scope:"한 컨테이너와 failureThreshold를 모의합니다. Startup 성공 전에는 Liveness·Readiness 검사를 진행하지 않습니다. 기간, backoff, terminationGracePeriodSeconds와 초기 Delay는 생략합니다.",
 ref:"https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/",commands:["kubectl describe pod demo","kubectl get endpointslice -l kubernetes.io/service-name=demo"],rel:[2,3,6],
 notes:"시작 실패 상태로 검사를 진행한 뒤 Startup을 정상으로 바꾸세요. Readiness만 실패했을 때 재시작하지 않는지 확인하고 Liveness 실패를 반복해 재시작을 확인하세요.",
 presets:[["시작 준비 중",{threshold:2}]],fields:[range("threshold","Startup/Liveness 실패 임계값",1,4)],
 actions:[["tick","Probe 한 번 실행"],["start","Startup 응답 ON/OFF"],["read","Readiness 응답 ON/OFF"],["live","Liveness 응답 ON/OFF"]],
 seed(){return {startup:false,ready:false,signal:{start:false,read:true,live:true},fail:0,restart:0,last:"대기"};},
 step(s,k,out){
  if(k!=="tick"){s.signal[k]=!s.signal[k];return out("warn","Probe 응답 변경",k+" · "+(s.signal[k]?"성공":"실패"));}
  if(!s.startup&&s.signal.start){s.startup=true;s.fail=0;s.last="Startup 성공";return out("good",s.last,"다음 검사부터 나머지 Probe를 실행합니다.");}
  const bad=s.startup?!s.signal.live:!s.signal.start;
  if(s.startup)s.ready=s.signal.read;
  s.fail=bad?s.fail+1:0;
  if(s.fail>=s.spec.threshold){s.startup=s.ready=false;s.restart++;s.fail=0;s.last="컨테이너 재시작";return out("bad",s.last,"Startup 또는 Liveness 실패 임계값에 도달했습니다.");}
  s.last=!s.startup?"Startup 검사 대기":!s.ready?"트래픽 대상 제외":"트래픽 대상 Ready";
  return out(s.ready?"good":"warn",s.last,"누적 재시작 "+s.restart+" · 연속 실패 "+s.fail);
 },
 view(s){return [["flow",[["Startup",s.startup?"게이트 통과":"대기",s.startup?"good":"warn"],["Readiness",s.startup?(s.ready?"트래픽 포함":"트래픽 제외"):"검사 보류",s.ready?"good":""],["Liveness",s.startup?(s.signal.live?"성공 예정":"실패 주입"):"검사 보류"]]],["tiles",[["재시작",String(s.restart)],["연속 실패",String(s.fail)]]]];},
 probe(s,c){return c.includes("endpointslice")?"[모의] endpoint.ready="+s.ready:"Ready: "+s.ready+"\nRestart Count: "+s.restart+"\n[모의] "+s.last;}
});
