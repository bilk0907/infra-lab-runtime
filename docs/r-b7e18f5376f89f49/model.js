"use strict";
window.labModel = {
  title:"VXLAN · Overlay",
  goal:"같은 VM 프레임이 Underlay 위에서 어떻게 감싸지고 VNI 및 MTU에 따라 전달되는지 추적합니다.",
  scope:"IPv4 Underlay, 알려진 원격 VTEP, VLAN 태그 없는 내부 Ethernet을 가정합니다. Underlay IP MTU 기준 오버헤드는 내부 Ethernet 14 + VXLAN 8 + UDP 8 + IPv4 20 = 50바이트입니다. 외부 Ethernet 헤더/FCS는 IP MTU에서 제외합니다. EVPN, BUM 플러딩과 단편화는 생략합니다.",
  refs:[["RFC 7348 · VXLAN","https://www.rfc-editor.org/rfc/rfc7348"]],
  narrow:{"a":[65,42],"v":[65,139],"u":[130,238],"w":[195,139],"b":[195,42]},
  nodes:[["a",55,60,"VM A","192.0.2.10"],["v",164,175,"VTEP A","198.51.100.1"],["u",254,60,"Underlay","IP 전달"],["w",349,175,"VTEP B","198.51.100.2"],["b",425,60,"VM B","192.0.2.20"]],
  links:[["a","v","내부"],["v","u","외부"],["u","w","외부"],["w","b","내부"]],
  fields:[["vni","송신 VNI",{min:1,max:16777215}],["peer","수신 VNI",{min:1,max:16777215}],["inner","내부 IPv4 크기(B)",{min:20,max:2000}],["mtu","Underlay IP MTU(B)",{min:576,max:9000}],["path","VTEP 간 경로",[["up","연결"],["down","단절"]]]],
  scenarios:[
    ["동일 VNI 전달",{vni:1010,peer:1010,inner:1400,mtu:1500,path:"up"}],
    ["수신 VNI 불일치",{vni:1010,peer:1020,inner:1400,mtu:1500,path:"up"}],
    ["캡슐화 후 MTU 초과",{vni:1010,peer:1010,inner:1500,mtu:1500,path:"up"}],
    ["Underlay 경로 끊김",{vni:1010,peer:1010,inner:1400,mtu:1500,path:"down"}]
  ],
  run({vni,peer,inner,mtu,path}) {
    for (const [value,min,max] of [[vni,1,16777215],[peer,1,16777215],[inner,20,2000],[mtu,576,9000]]) if (!Number.isInteger(value)||value<min||value>max) throw Error("VNI 또는 크기 범위를 확인하세요.");
    const outer = inner+50;
    const frame = {"내부 Ethernet":"02:00:00:00:00:10 → 02:00:00:00:00:20","내부 IPv4":"192.0.2.10 → 192.0.2.20","내부 IPv4 크기":inner+" B"};
    const wrapped = {...frame,"외부 IPv4":"198.51.100.1 → 198.51.100.2","UDP 목적지":4789,"VNI":vni,"외부 IPv4 크기":outer+" B / MTU "+mtu+" B"};
    const frames = [{title:"Overlay 구간",body:"VM은 내부 프레임을 만들고 물리 경로의 주소는 VTEP가 처리합니다.",facts:frame}];
    frames.push({title:"VTEP A에 내부 프레임 도착",body:"VTEP A가 MAC의 목적지와 VNI로 터널을 선택합니다.",move:"a-v",token:"Ethernet",facts:frame});
    frames.push({title:"VXLAN 캡슐화",body:"VNI를 담은 VXLAN 헤더와 외부 UDP·IPv4를 추가합니다.",facts:wrapped,nodes:{v:["active","VNI "+vni]}});
    if (outer>mtu || path==="down") {
      const mtuFault = path!=="down";
      frames.push({title:mtuFault?"Underlay MTU 초과":"Underlay 경로 없음",body:mtuFault?"모델의 송신 VTEP가 이 크기의 외부 패킷을 전달하지 않습니다. MTU를 높이거나 내부 패킷을 줄이세요.":"수신 VTEP 외부 IP로 가는 경로를 확인하세요.",tone:"bad",edges:{"v-u":"bad"},facts:wrapped});
      return frames;
    }
    for (const move of ["v-u","u-w"]) frames.push({title:"Underlay IP 전달",body:"물리망은 외부 IP를 보고 전달합니다. 내부 MAC과 IP는 유지됩니다.",move,token:"VXLAN",facts:wrapped});
    if (vni!==peer) {
      frames.push({title:"VNI 미매핑",body:"VTEP B에서 이 VNI를 로컬 세그먼트에 연결할 수 없습니다.",tone:"bad",nodes:{w:["bad","VNI 불일치"]},facts:{"송신 VNI":vni,"수신 VNI":peer}});
    } else {
      frames.push({title:"역캡슐화 및 전달",body:"VTEP B가 외부 헤더를 제거하고 원래 Ethernet 프레임을 VM B에 전달합니다.",tone:"good",move:"w-b",token:"Ethernet",nodes:{b:["good","수신"]},facts:frame});
    }
    return frames;
  }
};
