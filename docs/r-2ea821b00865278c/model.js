"use strict";

const NatModel = (() => {
  const clients = [11, 12, 13].map(n => "192.168.10." + n);
  const publicAddresses = [10, 11, 12].map(n => "198.51.100." + n);
  const external = "203.0.113.80";
  const endpoint = (ip, port) => ({ip,port});
  const pair = (source,destination) => ({source,destination});
  const reverse = p => pair(p.destination,p.source);
  const format = p => p.source.ip + ":" + p.source.port + " → " + p.destination.ip + ":" + p.destination.port;
  function port(raw) {
    const value = String(raw).trim();
    if (!/^\d{1,5}$/.test(value) || +value < 1 || +value > 65535) throw new Error("포트는 1–65535 사이의 정수를 입력하세요.");
    return +value;
  }
  function simulate(config,table) {
    const targets = config.client === "all" && config.mode !== "dnat" ? [0,1,2] : [Number(config.client) || 0];
    return (function* () {
      for (const [index,i] of targets.entries()) {
        const last = index === targets.length - 1;
        const inbound = config.mode === "dnat";
        const origin = inbound ? "outside" : "c" + i;
        const destination = inbound ? "c" + i : "outside";
        const before = inbound
          ? pair(endpoint(external, 52000),endpoint(publicAddresses[0],config.requestPort))
          : pair(endpoint(clients[i],51000),endpoint(external,443));
        let after = before;
        const base = {client:i,before,after:before};
        yield {...base,from:origin,at:"nat",title:"요청이 NAT Router에 도착",body:format(before)};
        if (inbound && (!config.enabled || config.requestPort !== config.publicPort)) {
          yield {...base,from:origin,at:"nat",tone:"fail",done:last,title:"포트포워딩 매핑 없음",
            body:config.enabled ? "요청 포트와 등록된 공인 포트가 다릅니다. 공인 포트를 맞춘 뒤 다시 보내세요."
              : "NAT가 꺼져 공인 목적지를 내부 서비스 주소로 바꿀 수 없습니다."};
          continue;
        }
        if (config.enabled) {
          if (inbound) after = pair(before.source,endpoint(clients[i],config.internalPort));
          else if (config.mode === "snat") after = pair(endpoint(publicAddresses[i],before.source.port),before.destination);
          else after = pair(endpoint(publicAddresses[0],40000+i),before.destination);
          const binding = {mode:config.mode,client:i,before,after};
          table.set(config.mode + "|" + format(before),binding);
        }
        yield {...base,after,at:"nat",title:config.enabled ? config.mode.toUpperCase() + " 변환" : "NAT 비활성 · 원본 주소 유지",
          body:config.enabled ? "정방향 매핑을 등록했습니다. 돌아오는 패킷은 이 매핑으로 역변환합니다." : "출발지 사설 주소로 변환 없이 전달합니다."};
        yield {...base,after,from:"nat",at:destination,title:"요청 전달",body:format(after)};
        if (inbound && after.destination.port !== 80) {
          yield {...base,after,at:destination,tone:"fail",done:last,title:"내부 서비스 포트 불일치",body:"내부 호스트는 TCP 80에서만 응답합니다. 포워딩 목적 포트를 80으로 수정하세요."};
          continue;
        }
        if (!config.enabled) {
          yield {...base,after,at:destination,tone:"fail",done:last,title:"사설 주소로 응답 경로 없음",
            body:"외부 예제에는 사설 주소로 돌아가는 경로가 없습니다. NAT를 켠 뒤 비교하세요."};
          continue;
        }
        const returnBefore = reverse(after);
        const reply = {...base,before:returnBefore,after:returnBefore,leg:"back"};
        yield {...reply,from:destination,at:"nat",title:"응답이 NAT Router에 도착",body:format(returnBefore)};
        const binding = [...table.values()].reverse().find(entry => format(reverse(entry.after)) === format(returnBefore));
        if (!binding) {
          yield {...reply,from:destination,at:"nat",tone:"fail",done:last,title:"역변환 매핑 없음",
            body:"변환 테이블에 이 반환 튜플이 없습니다. 요청을 새로 보내 매핑을 만든 뒤 확인하세요."};
          continue;
        }
        const returnAfter = reverse(binding.before);
        yield {...reply,after:returnAfter,at:"nat",title:"반환 트래픽 역변환",body:format(returnAfter)};
        yield {...reply,after:returnAfter,from:"nat",at:origin,tone:"ok",done:last,title:"통신 성공",body:"원래 요청자에게 응답이 도착했습니다."};
      }
    })();
  }
  return {clients,publicAddresses,external,port,format,simulate};
})();
if (typeof module !== "undefined") module.exports = NatModel;
