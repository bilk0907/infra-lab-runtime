"use strict";
window.labModel = {
  title:"IPv6 통신",
  goal:"광고 받은 on-link 접두사와 기본 라우터를 기준으로 IPv6 다음 홉과 이웃 탐색을 비교합니다.",
  scope:"정적 호스트 주소와 RA로 형성된 접두사·기본 라우터 목록을 모의합니다. 탐색은 비어 있는 이웃 캐시에서 시작합니다. DAD, SLAAC 주소 생성, NUD, 여러 라우터 우선순위와 원격 응답 검증은 생략합니다.",
  refs:[["RFC 4861 · IPv6 Neighbor Discovery","https://www.rfc-editor.org/rfc/rfc4861"],["RFC 8200 · IPv6","https://www.rfc-editor.org/rfc/rfc8200"]],
  narrow:{"h":[66,42],"p":[194,42],"r":[66,148],"s":[194,148]},
  nodes:[["h",58,122,"Client","2001:db8:1::10"],["p",188,45,"지역 Host","2001:db8:1::20"],["r",305,122,"Router","fe80::1"],["s",421,122,"원격 Host","2001:db8:2::20"]],
  links:[["h","p","같은 링크"],["h","r","첫 홉"],["r","s","원격 링크"]],
  fields:[["destination","목적지",[["local","2001:db8:1::20"],["remote","2001:db8:2::20"]]],["ra","RA 기본 라우터 수명",[["yes","양수 · 기본 라우터 등록"],["no","0 · 기본 라우터 없음"]]],["nd","이웃 응답",[["yes","NA 정상"],["no","NA 미응답"]]]],
  scenarios:[
    ["같은 링크에서 NDP",{destination:"local",ra:"yes",nd:"yes"}],
    ["기본 라우터로 전달",{destination:"remote",ra:"yes",nd:"yes"}],
    ["기본 라우터 없음",{destination:"remote",ra:"no",nd:"yes"}],
    ["NS 이후 NA 응답 없음",{destination:"remote",ra:"yes",nd:"no"}],
    ["기본 라우터 없이 같은 링크 통신",{destination:"local",ra:"no",nd:"yes"}]
  ],
  run({destination,ra,nd}) {
    const local = destination==="local";
    const addr = local?"2001:db8:1::20":"2001:db8:2::20";
    const peer = local?"p":"r";
    const target = local?addr:"fe80::1";
    const frames = [{title:"접두사와 Router Advertisement",body:"RA는 on-link 접두사와 기본 라우터의 사용 여부를 별도로 알립니다.",move:"r-h",token:"RA",facts:{"ICMPv6":134,"on-link":"2001:db8:1::/64","L 플래그":1,"라우터 수명":ra==="yes"?"1800초":"0초","기본 라우터":ra==="yes"?"fe80::1":"없음"}}];
    if (!local && ra==="no") {
      frames.push({title:"기본 경로 없음",body:"목적지에 대한 경로가 없으므로 NS를 보내지 않습니다.",tone:"bad",nodes:{h:["bad","No route"]},facts:{"목적지":addr}});
      return frames;
    }
    frames.push({title:"IPv6 다음 홉 결정",body:local?"on-link 접두사와 일치해 목적지 자체를 탐색합니다.":"원격 목적지는 Router의 링크 로컬 주소를 첫 홉으로 사용합니다.",facts:{"목적지":addr,"다음 홉":target}});
    frames.push({title:"Neighbor Solicitation",body:"다음 홉 주소의 하위 24비트에 해당하는 solicited-node 멀티캐스트로 질의합니다.",move:"h-"+peer,token:"NS",facts:{"ICMPv6":135,"대상":target,"IPv6 목적지":local?"ff02::1:ff00:20":"ff02::1:ff00:1","Ethernet 목적지":local?"33:33:ff:00:00:20":"33:33:ff:00:00:01"}});
    if (nd==="no") {
      frames.push({title:"Neighbor Advertisement 미수신",body:"첫 홉의 링크 계층 주소를 확인하지 못해 패킷을 보내지 못합니다.",tone:"bad",nodes:{[peer]:["bad","응답 없음"]},facts:{"이웃 캐시":"INCOMPLETE"}});
      return frames;
    }
    const mac = local?"02:00:00:00:00:20":"02:00:00:00:00:01";
    frames.push({title:"Neighbor Advertisement",body:"이웃의 응답을 받아 캐시에 링크 계층 주소를 기록합니다.",move:peer+"-h",token:"NA",facts:{"ICMPv6":136,"캐시":target+" → "+mac}});
    frames.push({title:"첫 홉 전송",body:"IPv6 목적지는 원래 주소이며 첫 홉의 Ethernet 목적지만 다릅니다.",move:"h-"+peer,token:"IPv6",facts:{"IPv6 목적지":addr,"Ethernet 목적지":mac,"Hop Limit":64}});
    if (!local) {
      frames.push({title:"Router가 원격 링크에서 NS 전송",body:"라우터가 다음 링크에서 원격 목적지의 링크 계층 주소를 요청합니다.",move:"r-s",token:"NS",facts:{"다음 홉":addr,"IPv6 목적지":"ff02::1:ff00:20"}});
      frames.push({title:"원격 링크의 NA 응답",body:"원격 호스트가 원래 NS를 보낸 라우터에 주소 정보를 전달합니다.",move:"s-r",token:"NA",facts:{"캐시":addr+" → 02:00:00:00:01:20"}});
    }
    frames.push({title:"IPv6 전달 완료",body:"설정과 이웃 탐색에 따라 올바른 경로를 이용했습니다.",tone:"good",move:local?null:"r-s",token:"IPv6",nodes:{[local?"p":"s"]:["good","수신"]},facts:{"IPv6 목적지":addr,"Hop Limit":local?64:63}});
    return frames;
  }
};
