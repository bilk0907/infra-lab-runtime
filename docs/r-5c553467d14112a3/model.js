"use strict";
window.labModel = {
  title:"MTU · 패킷 단편화",
  goal:"경로 병목에서 IPv4의 DF와 8바이트 단편 오프셋을 확인하고 IPv6 Packet Too Big 및 PMTU 탐색과 비교합니다.",
  scope:"IP 옵션, IPv6 확장 헤더 및 실제 전송 계층의 세그먼트 분할은 생략합니다. 입력은 IP 페이로드이고 IPv4 헤더는 20 B, IPv6는 40 B입니다. 모의 터널 오버헤드는 병목 MTU에서 뺍니다. PMTU가 IPv6 최소 MTU 1280 B 미만인 링크는 실습 대상에서 제외합니다.",
  refs:[["RFC 1191 · IPv4 Path MTU Discovery","https://www.rfc-editor.org/rfc/rfc1191"],["RFC 8200 · IPv6","https://www.rfc-editor.org/rfc/rfc8200"],["RFC 8201 · IPv6 Path MTU Discovery","https://www.rfc-editor.org/rfc/rfc8201"]],
  narrow:{"h":[130,42],"r":[130,140],"s":[130,238]},
  nodes:[["h",56,122,"송신 Host","원본 패킷"],["r",224,122,"Router","병목 링크"],["s",424,122,"수신 Host","재조립"]],
  links:[["h","r","입력 링크"],["r","s","병목 MTU"]],
  fields:[["version","IP 버전",[["v4","IPv4"],["v6","IPv6"]]],["df","IPv4 DF",[["off","0 · 단편화 허용"],["on","1 · 단편화 금지"]]],["payload","IP 페이로드(B)",{min:1,max:8000}],["mtu","병목 IP MTU(B)",{min:576,max:9000}],["overhead","터널 오버헤드(B)",{min:0,max:200}],["icmp","ICMP 피드백",[["yes","송신 Host에 도달"],["no","중간에서 손실"]]]],
  scenarios:[
    ["IPv4 단편화 · 세 조각",{version:"v4",df:"off",payload:3200,mtu:1500,overhead:0,icmp:"yes"}],
    ["IPv4 DF · Fragmentation Needed",{version:"v4",df:"on",payload:1600,mtu:1500,overhead:0,icmp:"yes"}],
    ["IPv6 · Packet Too Big",{version:"v6",df:"off",payload:1460,mtu:1500,overhead:50,icmp:"yes"}],
    ["ICMP 손실 · PMTU 블랙홀",{version:"v6",df:"off",payload:1460,mtu:1500,overhead:50,icmp:"no"}],
    ["IPv4 MTU 경계에 맞음",{version:"v4",df:"on",payload:1480,mtu:1500,overhead:0,icmp:"yes"}]
  ],
  run({version,df,payload,mtu,overhead,icmp}) {
    for (const [value,min,max] of [[payload,1,8000],[mtu,576,9000],[overhead,0,200]]) if (!Number.isInteger(value)||value<min||value>max) throw Error("크기를 입력 범위 안의 정수로 설정하세요.");
    const ipv6 = version==="v6";
    const header = ipv6?40:20;
    const budget = mtu-overhead;
    if (ipv6 && budget<1280) throw Error("모델의 IPv6 유효 MTU는 1280 B 이상이어야 합니다.");
    const total = payload+header;
    const sizes = {"원본 IP 크기":total+" B","유효 MTU":mtu+" − "+overhead+" = "+budget+" B","IPv4 DF":ipv6?"해당 없음":df==="on"?1:0};
    const frames = [{title:"패킷 준비",body:"IP 페이로드와 헤더의 합을 병목 링크의 유효 MTU와 비교합니다.",facts:sizes}];
    frames.push({title:"Router까지 전달",body:"입력 링크는 원본 패킷을 수용합니다. 다음 링크의 MTU를 검사합니다.",move:"h-r",token:ipv6?"IPv6":"IPv4",facts:sizes});
    if (total<=budget) {
      frames.push({title:"단편화 없이 전달",body:"IP 패킷이 유효 MTU 이하여서 그대로 전달합니다.",tone:"good",move:"r-s",token:"원본",facts:sizes});
      return frames;
    }
    if (ipv6 || df==="on") {
      const signal = ipv6?"Packet Too Big":"Fragmentation Needed";
      const type = ipv6?"ICMPv6 Type 2 Code 0":"ICMPv4 Type 3 Code 4";
      frames.push({title:"원본 폐기",body:ipv6?"IPv6 라우터는 단편화하지 않습니다.":"IPv4 DF=1이므로 라우터가 단편화할 수 없습니다.",tone:"bad",edges:{"r-s":"bad"},facts:sizes});
      if (icmp==="no") {
        frames.push({title:"PMTU 피드백 유실",body:"이 예제에서는 송신 측이 병목 크기를 배우지 못해, 동일 크기의 재시도도 실패합니다.",tone:"bad",edges:{"h-r":"bad"},facts:{"소실 메시지":signal,"유형":type}});
      } else {
        frames.push({title:signal,body:"Router가 다음 홉의 유효 MTU를 송신 Host에 알립니다.",tone:"warn",move:"r-h",token:"ICMP",facts:{"유형":type,"알린 MTU":budget+" B","새 IP 페이로드 최대":budget-header+" B"}});
        frames.push({title:"작은 패킷으로 다시 전송",body:"송신 측이 크기를 조정한 새 패킷을 보냅니다. 여기서는 새 패킷 하나의 전달만 보여 줍니다.",move:"h-r",token:"크기 조정",facts:{"새 IP 크기":budget+" B"}});
        frames.push({title:"크기 조정 후 전달",body:"새 IP 패킷은 유효 MTU를 초과하지 않습니다.",tone:"good",move:"r-s",token:"전달",facts:{"유효 MTU":budget+" B"}});
      }
      return frames;
    }
    const chunk = Math.floor((budget-header)/8)*8;
    let offset = 0, n = 0;
    while (offset<payload) {
      const size = Math.min(chunk,payload-offset);
      const more = offset+size<payload;
      frames.push({title:"IPv4 단편 "+(++n),body:"마지막 단편을 제외한 페이로드는 8바이트 단위로 맞춥니다.",move:"r-s",token:"단편 "+n,facts:{"Identification":"동일 ID 4242","페이로드":size+" B","단편 총 길이":size+header+" B","Offset (8 B 단위)":offset/8,"MF":more?1:0}});
      offset += size;
    }
    frames.push({title:"목적지에서 재조립",body:"동일 ID와 단편 오프셋을 기준으로 원래 IP 페이로드를 구성합니다.",tone:"good",nodes:{s:["good","재조립 완료"]},facts:{"원본 크기":total+" B","단편 수":n}});
    return frames;
  }
};
