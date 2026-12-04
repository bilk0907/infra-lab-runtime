"use strict";
window.labModel = {
  title:"동적 라우팅(OSPF · BGP)",
  goal:"OSPF 비용 합과 BGP 경로 정책을 조작해 서로 다른 경로 선택 원리와 장애 뒤 동작을 봅니다.",
  scope:"OSPF는 한 영역의 대칭 링크 비용을, BGP는 동일 접두사 후보가 수신되고 NEXT_HOP이 도달 가능하다고 가정합니다. BGP는 이 모델에서 Local Preference와 AS_PATH 길이만 비교합니다. AS_PATH의 길이는 이 예제에서 3과 2로 고정합니다. 수렴 시간, OSPF DR, BGP MED 및 프로토콜 간 경로 우선순위는 생략합니다.",
  refs:[["RFC 2328 · OSPFv2","https://www.rfc-editor.org/rfc/rfc2328"],["RFC 4271 · BGP-4","https://www.rfc-editor.org/rfc/rfc4271"]],
  narrow:{"s":[130,42],"a":[65,138],"b":[195,138],"d":[130,238]},
  nodes:[["s",56,124,"선택 Router","결정 지점"],["a",242,51,"경로 A","상단"],["b",242,198,"경로 B","하단"],["d",422,124,"목적지","IPv4 접두사"]],
  links:[["s","a","A"],["a","d","A"],["s","b","B"],["b","d","B"]],
  fields:[["protocol","제어 평면",[["ospf","OSPF · 같은 영역"],["bgp","BGP · 동일 접두사"]]],["first","A 비용 / Local Pref",{min:1,max:65535}],["second","B 비용 / Local Pref",{min:1,max:65535}],["fault","경로 또는 광고",[["none","A와 B 모두 사용 가능"],["a","A 단절 / 철회"],["b","B 단절 / 철회"],["both","A와 B 모두 단절 / 철회"]]]],
  scenarios:[
    ["OSPF · 최저 비용",{protocol:"ospf",first:10,second:30,fault:"none"}],
    ["OSPF · 링크 장애 후 우회",{protocol:"ospf",first:10,second:30,fault:"a"}],
    ["OSPF · 같은 비용의 경로",{protocol:"ospf",first:20,second:20,fault:"none"}],
    ["BGP · 더 긴 AS_PATH가 정책으로 선택",{protocol:"bgp",first:200,second:100,fault:"none"}],
    ["BGP · 같은 Local Pref",{protocol:"bgp",first:100,second:100,fault:"none"}],
    ["BGP · 광고 철회",{protocol:"bgp",first:200,second:100,fault:"a"}],
    ["모든 후보 제거",{protocol:"bgp",first:200,second:100,fault:"both"}]
  ],
  run({protocol,first,second,fault}) {
    for (const n of [first,second]) if (!Number.isInteger(n)||n<1||n>65535) throw Error("A와 B 설정은 1–65535 사이의 정수입니다.");
    const ospf = protocol==="ospf";
    const facts = ospf ? {"A 비용":first+" + 10 = "+(first+10),"B 비용":second+" + 10 = "+(second+10),"영역":"0"}
      : {"A 속성":"Local Pref "+first+" · AS_PATH 64512 64513 64515","B 속성":"Local Pref "+second+" · AS_PATH 64514 64515","수신 접두사":"203.0.113.0/24"};
    const frames = [{title:ospf?"OSPF 후보 링크":"BGP 후보 광고",body:ospf?"링크 상태로부터 목적지까지의 경로 비용을 계산합니다.":"같은 접두사를 향한 두 경로 속성을 비교합니다.",facts}];
    for (const route of ["a","b"]) frames.push({title:ospf?"LSA 반영":"경로 광고 수신",body:ospf?"광고된 링크와 비용을 토폴로지에 반영합니다.":"동일 접두사와 경로 속성이 후보에 추가됩니다.",move:route+"-s",token:ospf?"LSA":"UPDATE",facts});
    function decide(blocked) {
      const available = ["a","b"].filter(route => blocked!=="both" && blocked!==route);
      if (available.length<2) return available;
      if (ospf) return first===second?available:[first<second?"a":"b"];
      if (first!==second) return [first>second?"a":"b"];
      return ["b"];
    }
    function publish(blocked,after) {
      const selected = decide(blocked);
      const edges = {};
      for (const route of ["a","b"]) for (const link of ["s-"+route,route+"-d"]) edges[link] = (blocked===route||blocked==="both")?"bad":selected.includes(route)?"active":"";
      if (!selected.length) {
        frames.push({title:"사용할 경로 없음",body:"남아 있는 후보가 없어 이 접두사로 전달할 수 없습니다.",tone:"bad",edges,facts:{"설치 경로":"없음"}});
        return;
      }
      const reason = blocked!=="none" ? "장애나 철회 이후 남아 있는 후보를 비교합니다." : ospf ? "OSPF는 링크 비용 합이 최소인 경로를 선택합니다." : first===second ? "Local Preference가 같으므로 더 짧은 AS_PATH의 B를 선택합니다." : "더 높은 Local Preference가 이 단계에서 더 짧은 AS_PATH보다 우선합니다.";
      frames.push({title:selected.length===2?"동일 비용 경로 (ECMP)":after?"변경 후 경로 설치":"경로 설치",body:reason,tone:"good",edges,facts:{...facts,"설치 경로":selected.join(" · ").toUpperCase()}});
      if (after || fault==="none") for (const move of ["s-"+selected[0],selected[0]+"-d"]) frames.push({title:"선택된 경로 전달",body:selected.length===2?"한 흐름이 A를 사용하는 예시입니다. 다른 흐름은 B를 사용할 수 있습니다.":"설치된 경로를 따라 하나의 예시 패킷을 전달합니다.",tone:"good",edges,move,token:"IPv4",facts:{"설치 경로":selected.join(" · ").toUpperCase()}});
    }
    publish("none",false);
    if (fault!=="none") {
      frames.push({title:ospf?"링크 상태 변경":"BGP 경로 철회",body:ospf?"링크 변경을 알린 뒤 SPF 경로를 다시 계산합니다.":"철회된 후보가 선택 대상에서 빠집니다.",tone:"warn",move:fault==="both"?"a-s":fault+"-s",token:ospf?"변경 LSA":"WITHDRAW",facts:{"제거 후보":fault==="both"?"A와 B":fault.toUpperCase()}});
      publish(fault,true);
    }
    return frames;
  }
};
