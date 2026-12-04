"use strict";
window.labModel = {
  title:"ARP · MAC · Routing",
  goal:"라우팅 테이블의 최장 접두사 선택과 이웃 캐시를 바꿔 IP와 홉별 MAC을 비교합니다.",
  scope:"서로 다른 두 LAN과 라우터 1대의 IPv4 모델입니다. TTL은 라우터에서 1 감소합니다. NAT, ARP 만료와 중복 주소 검사는 생략합니다.",
  refs:[["RFC 826 · Ethernet ARP","https://www.rfc-editor.org/rfc/rfc826"]],
  narrow:{"c":[66,42],"a":[194,42],"r":[66,148],"s":[194,148]},
  nodes:[["c",58,125,"Client",".10"],["a",186,54,"지역 Host",".20"],["r",310,125,"Router",".1 / .1"],["s",422,125,"원격 Host",".20"]],
  links:[["c","a","LAN A"],["c","r","LAN A"],["r","s","LAN B"]],
  fields:[["destination","목적지",[["remote","198.51.100.20 원격"],["local","192.0.2.20 같은 LAN"]]],["route","Client 경로",[["normal","연결 경로 + 기본 경로"],["missing","기본 경로 없음"],["override","목적지 /32 → 잘못된 다음 홉"]]],["cache","이웃 캐시",[["cold","미등록"],["warm","정상 MAC 등록"],["stale","오래된 잘못된 MAC"]]]],
  scenarios:[
    ["원격 호스트에 정상 전달",{destination:"remote",route:"normal",cache:"cold"}],
    ["직접 연결된 호스트",{destination:"local",route:"normal",cache:"cold"}],
    ["기본 경로 누락",{destination:"remote",route:"missing",cache:"cold"}],
    ["더 긴 /32가 정상 기본 경로를 가림",{destination:"remote",route:"override",cache:"warm"}],
    ["이웃 캐시 장애",{destination:"remote",route:"normal",cache:"stale"}]
  ],
  run({destination,route,cache}) {
    const local = destination === "local";
    const ip = local ? "192.0.2.20" : "198.51.100.20";
    const forced = route === "override";
    const next = forced ? "192.0.2.254" : local ? ip : "192.0.2.1";
    const node = local && !forced ? "a" : "r";
    const targetMAC = local ? "02:00:00:00:00:20" : "02:00:00:00:00:01";
    const ipTuple = "192.0.2.10 → " + ip;
    const table = ["192.0.2.0/24 직접 연결"];
    if (route !== "missing") table.push("0.0.0.0/0 via 192.0.2.1");
    if (forced) table.push(ip + "/32 via 192.0.2.254");
    const add = (title,body,more={}) => frames.push({title,body,...more});
    const frames = [];
    add("전송 준비","Client의 후보 경로와 목적지를 확인하세요.",{facts:{"IP 주소":ipTuple,"경로 테이블":table.join(" · ")}});
    if (!local && route === "missing") {
      add("경로 없음","일치하는 경로가 없어 ARP 요청을 보내지 않습니다.",{tone:"bad",nodes:{c:["bad","No route"]}});
      return frames;
    }
    add("최장 접두사 선택","일치하는 후보 중 접두사가 가장 긴 경로를 선택합니다.",{facts:{"선택":forced?ip+"/32":local?"192.0.2.0/24":"0.0.0.0/0","ARP 조회 대상":next,"최종 목적지":ip}});
    if (cache === "cold" || forced) {
      add("ARP Request","해당 LAN에서 다음 홉의 MAC을 브로드캐스트로 묻습니다.",{move:"c-"+node,token:"ARP 요청",edges:{"c-a":"active","c-r":"active"},facts:{"ARP 대상":next,"Ethernet 목적지":"ff:ff:ff:ff:ff:ff"}});
      if (forced) {
        add("ARP 응답 없음","192.0.2.254에서 응답이 없습니다. 선택한 /32를 수정해야 합니다.",{tone:"bad",edges:{"c-r":"bad"}});
        return frames;
      }
      add("ARP Reply","응답 MAC을 이웃 캐시에 저장합니다.",{move:node+"-c",token:"ARP 응답",facts:{"캐시":next+" → "+targetMAC}});
    } else {
      add("캐시 조회","등록된 MAC을 사용해 ARP 질의를 건너뜁니다.",{facts:{"캐시":next+" → "+(cache==="stale"?"02:00:00:00:00:ff":targetMAC)}});
    }
    const frameMAC = cache === "stale" ? "02:00:00:00:00:ff" : targetMAC;
    add("첫 홉 프레임","IP 목적지는 그대로 둔 채 첫 홉 MAC을 사용합니다.",{move:"c-"+node,token:"IPv4",facts:{"IP":ipTuple,"Ethernet":"02:00:00:00:00:10 → "+frameMAC,"TTL":64}});
    if (cache === "stale") {
      add("프레임 미수신","실제 대상 MAC과 달라 수신하지 못합니다. 캐시를 비운 시나리오로 비교하세요.",{tone:"bad",edges:{["c-"+node]:"bad"}});
      return frames;
    }
    if (!local) {
      add("Router의 LAN B ARP","라우터는 직접 연결된 LAN B에서 최종 목적지의 MAC을 요청합니다.",{move:"r-s",token:"ARP 요청",facts:{"ARP 대상":ip}});
      add("LAN B ARP Reply","원격 호스트가 라우터에 자신의 MAC을 알립니다.",{move:"s-r",token:"ARP 응답",facts:{"캐시":ip+" → 02:00:00:00:01:20"}});
      add("다음 홉으로 전달","라우터가 Ethernet 헤더를 새로 만들고 TTL을 줄입니다.",{move:"r-s",token:"IPv4",facts:{"IP":ipTuple,"Ethernet":"02:00:00:00:01:01 → 02:00:00:00:01:20","TTL":63}});
    }
    add("목적지 도착","선택한 다음 홉을 통해 IPv4 패킷을 전달했습니다.",{tone:"good",nodes:{[local?"a":"s"]:["good","수신"]},facts:{"IP":ipTuple,"TTL":local?64:63}});
    return frames;
  }
};
