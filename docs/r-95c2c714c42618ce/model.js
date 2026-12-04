"use strict";
window.labModel={
 title:"Namespace · cgroups",goal:"PID·네트워크의 가시성을 바꾸고, 별도로 CPU·메모리 한도가 자원 사용에 주는 효과를 확인합니다.",visual:"호스트·컨테이너 가시성과 자원 한도",
 scope:"Rootful Linux Docker Engine, cgroup v2, 공유 Linux 커널을 가정합니다. CPU는 모의 최대량, 메모리는 Swap 없이 hard limit와 컨테이너 내 작업 하나만 모의합니다. OOM 대상 선정·runtime 권한·user namespace, Desktop의 Linux VM과 Rootless 위임 차이는 생략합니다.",
 ref:"https://docs.docker.com/engine/containers/resource_constraints/",commands:["docker top demo","docker stats --no-stream demo","cat /sys/fs/cgroup/memory.max (컨테이너 안)"],rel:[1,8],
 presets:[["격리와 자원 제한",{pid:"private",net:"private",cpu:1,mem:256,request:384}],["가시성 공유 비교",{pid:"host",net:"host",cpu:2,mem:512,request:384}]],
 fields:[["pid","PID Namespace",[["private","독립 PID 보기"],["host","호스트 PID 보기"]]],["net","Network Namespace",[["private","독립 IP·인터페이스"],["host","호스트 네트워크 보기"]]],["cpu","CPU 한도 (CPU)",{min:1,max:4}],["mem","메모리 한도 (MiB)",{min:64,max:2048}],["request","작업 사용량 (MiB)",{min:1,max:4096}]],
 actions:[["config","모의 컨테이너 설정 적용"],["work","CPU 4개·메모리 요청 실행"]],
 init(v){return {v:{...v},cpu:0,mem:0,oom:false};},
 act(s,k,v){
  if(k==="config")return {state:this.init(v),msg:["good","가시성과 한도 설정","Namespace 선택과 cgroups 한도가 독립적으로 적용됐습니다."]};
  const state={...s,cpu:Math.min(4,s.v.cpu),oom:v.request>s.v.mem,mem:v.request>s.v.mem?0:v.request};
  return {state,msg:[state.oom?"bad":"good",state.oom?"모의 cgroup OOM":"작업 실행 성공",state.oom?"메모리 한도를 넘겨 모형의 작업이 종료됐습니다.":"요청량과 CPU·메모리 한도를 비교하세요."]};
 },
 view(s){return [["text","아래는 적용된 설정입니다. 입력을 변경한 뒤 ‘모의 컨테이너 설정 적용’을 눌러 반영하세요."],["lanes",[["적용된 Namespace · 공통 Linux 커널",["Host kernel","컨테이너와 공유"]],["PID 가시성",[s.v.pid==="host"?"호스트 PID를 봄":"격리된 PID 1"]],["네트워크 가시성",[s.v.net==="host"?"호스트 인터페이스":"eth0 · 독립 주소"]]]],["meters",[["CPU 사용",s.cpu,4,""],["메모리 (MiB)",s.mem,s.v.mem,""]]],["tiles",[["CPU 한도",s.v.cpu+" CPU"],["메모리 상태",s.oom?"OOM · 작업 종료":"한도 "+s.v.mem+" MiB",s.oom?"bad":""]]]];},
 probe(s,c){if(c.includes("memory.max"))return String(s.v.mem*1024*1024);
  if(c.includes("stats"))return "CPU (모의): "+s.cpu+" CPU\nMEM: "+s.mem+" / "+s.v.mem+" MiB"+(s.oom?"\n모의 cgroup OOM":"");
  return "Host PID    COMMAND\n2042        demo-app\n컨테이너에서 보이는 PID: "+(s.v.pid==="host"?"2042":"1");
 }
};
