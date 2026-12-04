"use strict";
window.labModel = {
  title:"STP",
  goal:"스위치 3대의 브리지 ID와 링크 비용을 바꿔 루트, 포트 역할, 루프 차단과 재수렴을 추적합니다.",
  scope:"단일 VLAN, 3개의 점대점 링크, 연결별 대칭 비용과 고정 MAC 순서를 가정합니다. 차단은 대체 경로 역할을 뜻합니다. 시간은 교육용 단계이며 STP/RSTP 타이머나 전이 속도를 재현하지 않습니다.",
  refs:[["Cisco · Spanning Tree 포트 역할","https://www.cisco.com/c/en/us/td/docs/switches/lan/cisco_ie3X00/software/17_4/ie3x00-stp.pdf"]],
  narrow:{"a":[130,42],"b":[65,172],"c":[195,172]},
  nodes:[["a",240,49,"Switch A","MAC …01"],["b",95,190,"Switch B","MAC …02"],["c",385,190,"Switch C","MAC …03"]],
  links:[["a","b","A–B"],["a","c","A–C"],["b","c","B–C"]],
  fields:[["priority","최저 우선순위 장비",[["a","A · 24576"],["b","B · 24576"],["tie","동일 · 32768"]]],["cost","A–C 포트 비용",{min:1,max:200}],["failure","재수렴 이벤트",[["none","없음"],["ac","A–C 단절"],["ab","A–B 단절"],["bc","B–C 단절"]]]],
  scenarios:[
    ["루프 차단",{priority:"tie",cost:10,failure:"none"}],
    ["링크 단절과 대체 경로",{priority:"a",cost:10,failure:"ac"}],
    ["B가 Root, A–C 비용 높음",{priority:"b",cost:40,failure:"none"}]
  ],
  run({priority,cost,failure}) {
    if (!Number.isInteger(cost) || cost<1 || cost>200) throw Error("경로 비용은 1–200입니다.");
    const root = priority === "b" ? "b" : "a";
    const names = ["a","b","c"];
    const links = [["a","b",10],["a","c",cost],["b","c",10]];
    const key = ([a,b]) => a+"-"+b;
    const tag = n => n.toUpperCase();
    const status = {tone:"good"};
    const frames = [{title:"삼각형 링크",body:"이 중복 연결에서 데이터 프레임이 끝없이 순환하지 않도록 포트 역할을 정합니다.",facts:{"링크 비용":links.map(l=>key(l)+" "+l[2]).join(" · ")}}];
    frames.push({title:"Root Bridge 선출",body:"낮은 우선순위가 이깁니다. 같으면 더 작은 MAC을 선택합니다.",nodes:{[root]:["good","ROOT"]},facts:{"Root Bridge":tag(root)}});
    function converge(failed) {
      const live = links.filter(([a,b]) => a+b !== failed);
      const distance = Object.fromEntries(names.map(n=>[n,n===root?0:Infinity]));
      for (let pass=0;pass<2;pass++) {
        for (const [a,b,c] of live) {
          distance[a] = Math.min(distance[a],distance[b]+c);
          distance[b] = Math.min(distance[b],distance[a]+c);
        }
      }
      const parent = {};
      for (const n of names.filter(n=>n!==root)) {
        const choices = live.filter(l=>l.slice(0,2).includes(n)).map(([a,b,c])=>[a===n?b:a,c]);
        parent[n] = choices.filter(([peer,c])=>distance[peer]+c===distance[n]).map(([peer])=>peer).sort()[0];
      }
      const edges={}, facts={};
      for (const link of links) {
        const [a,b] = link;
        if (a+b===failed) {
          edges[key(link)] = "bad"; facts[tag(a)+"–"+tag(b)] = "링크 DOWN"; continue;
        }
        const selected = parent[a]===b || parent[b]===a;
        let [up,down] = distance[a]<=distance[b] ? [a,b] : [b,a];
        if (selected) [up,down] = parent[a]===b ? [b,a] : [a,b];
        edges[key(link)] = selected ? "active" : "warn";
        facts[tag(a)+"–"+tag(b)] = tag(up)+" Designated / "+tag(down)+(selected?" Root Port":" 대체(차단)");
      }
      const nodes = Object.fromEntries(names.map(n=>[n,[n===root?"good":"active",n===root?"ROOT":"비용 "+distance[n]]]));
      return {edges,nodes,facts};
    }
    const neighbor = root === "a" ? "b" : "a";
    frames.push({title:"BPDU로 루트 정보 전달",body:"예시 링크에서 송신 브리지가 자신의 루트 정보와 비용을 이웃에 알립니다.",move:root+"-"+neighbor,token:"BPDU",nodes:{[root]:["good","ROOT"]},facts:{"광고된 Root":tag(root),"Root의 경로 비용":0}});
    const first = converge("none");
    frames.push({title:"루프 없는 트리",body:"최저 비용 경로의 포트를 열고, 남는 세그먼트에서 대체 포트의 데이터 전달을 막습니다.",...status,...first});
    if (failure !== "none") {
      const failed = failure.split("").join("-");
      frames.push({title:"링크 장애 감지",body:"수렴 전에는 이전 전달 경로를 사용할 수 없어 우회가 즉시 보장되지 않습니다.",tone:"warn",edges:{...first.edges,[failed]:"bad"},nodes:first.nodes});
      frames.push({title:"새 트리로 재수렴",body:"남은 링크로 역할을 다시 계산합니다. 필요하면 차단 포트가 전달 상태가 됩니다.",...status,...converge(failure)});
    }
    return frames;
  }
};
