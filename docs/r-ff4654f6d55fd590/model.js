"use strict";
window.labModel = {
  title:"TCP · UDP 통신",
  goal:"같은 데이터 손실 조건에서 TCP의 SEQ·ACK·재전송과 UDP의 데이터그램을 비교합니다.",
  scope:"TCP 상대 시퀀스 대신 설명용 번호를 사용합니다. 한 번에 데이터 세그먼트 하나를 보내고 첫 전송만 손실시킵니다. TCP 혼잡 제어, 빠른 재전송, 흐름 제어 및 연결 종료는 생략합니다. UDP 앱 자체 재시도는 구성하지 않습니다.",
  refs:[["RFC 9293 · TCP","https://www.rfc-editor.org/rfc/rfc9293"],["RFC 768 · UDP","https://www.rfc-editor.org/rfc/rfc768"]],
  narrow:{"c":[130,42],"n":[130,140],"s":[130,238]},
  nodes:[["c",65,125,"Client","192.0.2.10"],["n",240,125,"링크","손실 지점"],["s",415,125,"Server","198.51.100.20"]],
  links:[["c","n","출발"],["n","s","수신"]],
  fields:[["protocol","전송 계층",[["tcp","TCP"],["udp","UDP"]]],["fault","첫 데이터 전송",[["ok","전달"],["drop","링크에서 손실"]]],["bytes","애플리케이션 데이터(B)",{min:1,max:1200}]],
  scenarios:[
    ["TCP 정상",{protocol:"tcp",fault:"ok",bytes:100}],
    ["TCP 손실과 재전송",{protocol:"tcp",fault:"drop",bytes:100}],
    ["UDP 정상",{protocol:"udp",fault:"ok",bytes:100}],
    ["UDP 데이터그램 손실",{protocol:"udp",fault:"drop",bytes:100}]
  ],
  run({protocol,fault,bytes}) {
    if (!Number.isInteger(bytes) || bytes<1 || bytes>1200) throw new Error("데이터는 1–1200바이트입니다.");
    const tcp = protocol === "tcp";
    const frames = [{title:"전송 준비",body:tcp?"TCP 연결부터 시작합니다.":"UDP는 연결 수립 없이 시작합니다.",facts:{"포트":tcp?"49152 → 443":"49152 → 5000","데이터":bytes+" B"}}];
    const emit = (title,body,direction,token,facts) => {
      const [from,to] = direction ? ["c","s"] : ["s","c"];
      for (const move of [from+"-n","n-"+to]) frames.push({title,body,move,token,facts});
    };
    const data = tcp ? {"SEQ":1001,"ACK":5001,"길이":bytes+" B"} : {"UDP 길이":bytes+8+" B","포트":"49152 → 5000"};
    if (tcp) {
      emit("SYN","Client가 초기 시퀀스를 알립니다.",true,"SYN",{"SEQ":1000});
      emit("SYN + ACK","Server가 응답하고 자신의 초기 시퀀스를 보냅니다.",false,"SYN+ACK",{"SEQ":5000,"ACK":1001});
      emit("ACK","Client가 Server의 SYN을 확인합니다.",true,"ACK",{"SEQ":1001,"ACK":5001});
    }
    if (fault === "drop") {
      frames.push({title:"첫 데이터 손실",body:"패킷이 링크에서 사라져 Server에 전달되지 않습니다.",tone:"bad",move:"c-n",token:tcp?"TCP DATA":"UDP",nodes:{n:["bad","DROP"]},edges:{"n-s":"bad"},facts:data});
      if (!tcp) {
        frames.push({title:"UDP 전달 실패",body:"UDP 계층에는 ACK나 자동 재전송이 없습니다.",tone:"bad",facts:{"수신":0}});
        return frames;
      }
      emit("RTO 만료 후 재전송","Client가 같은 SEQ로 같은 데이터를 다시 전송합니다.",true,"재전송",data);
    } else {
      emit(tcp?"TCP 데이터":"UDP 데이터그램",tcp?"TCP 세그먼트에 데이터를 담아 보냅니다.":"UDP 길이에는 8바이트 헤더가 포함됩니다.",true,tcp?"TCP DATA":"UDP",data);
    }
    if (tcp) emit("수신 ACK","Server는 다음으로 기대하는 바이트의 시퀀스를 확인합니다.",false,"ACK",{"SEQ":5001,"ACK":1001+bytes});
    frames.push({title:"데이터 전달 완료",body:tcp?"데이터에 대한 수신 ACK를 확인했습니다.":"UDP 데이터그램을 받았습니다. 전송 계층의 응답은 없습니다.",tone:"good",nodes:{s:["good","수신"]},facts:{"수신":bytes+" B"}});
    return frames;
  }
};
