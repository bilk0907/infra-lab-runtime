"use strict";
window.labModel = {
  title:"DNS · DHCP",
  goal:"주소를 빌리는 DHCP와 이름을 해석하는 DNS의 실패 지점을 분리해서 진단합니다.",
  scope:"같은 링크에서 초기 DHCPv4 DORA만 모의합니다. DHCPREQUEST는 선택 단계의 브로드캐스트이며 OFFER와 ACK는 예시 조건에서 유니캐스트로 전달합니다. DNS는 A 레코드와 음성 응답만 표시하고 TTL·캐시·반복 질의·임대 갱신은 생략합니다.",
  refs:[["RFC 2131 · DHCP","https://www.rfc-editor.org/rfc/rfc2131"],["RFC 1034 · DNS","https://www.rfc-editor.org/rfc/rfc1034"]],
  narrow:{"c":[66,139],"h":[194,41],"d":[194,139],"s":[194,238]},
  nodes:[["c",55,128,"Client","주소 미할당"],["h",240,45,"DHCP","192.0.2.2"],["d",240,200,"Resolver","192.0.2.53"],["s",418,128,"Service","198.51.100.20"]],
  links:[["c","h","임대"],["c","d","질의"],["c","s","서비스"]],
  fields:[["lease","DHCP 서버",[["up","응답"],["down","무응답"]]],["resolver","DHCP의 DNS 옵션",[["ok","192.0.2.53"],["wrong","192.0.2.54 (무응답)"]]],["record","질의할 이름",[["exists","app.example"],["missing","absent.example"]]]],
  scenarios:[
    ["주소 임대 후 정상 조회",{lease:"up",resolver:"ok",record:"exists"}],
    ["DHCP 미응답",{lease:"down",resolver:"ok",record:"exists"}],
    ["DNS 옵션 오류",{lease:"up",resolver:"wrong",record:"exists"}],
    ["이름이 없음 · NXDOMAIN",{lease:"up",resolver:"ok",record:"missing"}]
  ],
  run({lease,resolver,record}) {
    const frames = [{title:"주소 미할당",body:"Client는 DHCP로 연결에 필요한 값을 먼저 받습니다.",facts:{"IPv4":"0.0.0.0","임대":"없음"}}];
    const add = (title,body,move,token,facts,more={}) => frames.push({title,body,move,token,facts,...more});
    add("DHCPDISCOVER","Client가 서버를 브로드캐스트로 찾습니다.","c-h","DISCOVER",{"IPv4":"0.0.0.0 → 255.255.255.255","UDP":"68 → 67"});
    if (lease==="down") {
      add("DHCP 서버 무응답","OFFER가 없어 임대가 시작되지 않습니다. 이 모델에서는 DNS를 질의하지 않습니다.",null,null,{}, {tone:"bad",nodes:{h:["bad","응답 없음"]}});
      return frames;
    }
    add("DHCPOFFER","서버가 제공 가능한 주소를 제안합니다.","h-c","OFFER",{"제안 주소":"192.0.2.10","UDP":"67 → 68"});
    add("DHCPREQUEST","어떤 주소와 서버를 선택했는지 브로드캐스트합니다.","c-h","REQUEST",{"선택 서버":"192.0.2.2","요청 주소":"192.0.2.10"});
    const dns = resolver==="ok"?"192.0.2.53":"192.0.2.54";
    const configured = {c:["good",".10/24"]};
    add("DHCPACK","임대와 네트워크 옵션이 확정됩니다.","h-c","ACK",{"임대":"192.0.2.10/24","게이트웨이":"192.0.2.1","DNS 옵션":dns},{nodes:configured});
    const name = record==="exists"?"app.example":"absent.example";
    add("DNS A 질의","임대 받은 DNS 서버 주소로 질의합니다.","c-d","DNS A",{"이름":name,"목적지":dns,"UDP":"49152 → 53"},{nodes:{...configured,d:["active",dns]}});
    if (resolver==="wrong") {
      add("DNS 응답 시간 초과","IPv4 임대는 유효합니다. DHCP의 DNS 옵션이 잘못되어 Resolver 응답이 없습니다.",null,null,{"임대":"유효","확인":"DNS 옵션"},{tone:"bad",nodes:{...configured,d:["bad","응답 없음"]}});
    } else if (record==="missing") {
      add("NXDOMAIN","Resolver는 응답했지만 질의 이름이 존재하지 않습니다. 주소 임대나 DNS 서버 무응답과 구분하세요.","d-c","NXDOMAIN",{"응답 코드":3,"이름":name},{tone:"bad",nodes:configured});
    } else {
      add("A 레코드 응답","이름에 대응하는 IPv4 주소를 받았습니다.","d-c","A 응답",{"A":name+" → 198.51.100.20"},{nodes:configured});
      add("서비스 주소 확인","주소 변환 결과로 서비스에 접속할 수 있는 상태입니다. 응용 프로토콜은 생략합니다.","c-s","목적지",{"목적지 IP":"198.51.100.20"},{tone:"good",nodes:{...configured,s:["good","주소 확인"]}});
    }
    return frames;
  }
};
