"use strict";

const VlanModel = (() => {
  const hosts = ["a","b","c","d"];
  const sideOf = host => hosts.indexOf(host) < 2 ? 0 : 1;
  const names = ["Switch 1","Switch 2"];
  const switchId = side => "sw" + side;

  function* simulate(c) {
    const source = sideOf(c.source);
    const target = sideOf(c.target);
    let vlan = c.vlans[c.source];
    const sender = switchId(source);
    const receiver = switchId(target);
    const stage = (detail) => ({vlan,tag:null,...detail});
    const failure = (at,from,title,body,tag=null) => stage({at,from,title,body,tag,tone:"fail",done:true});
    if (c.source === c.target) {
      yield failure(c.source,null,"송신·수신 장비가 같음","서로 다른 두 Client를 선택하세요.");
      return;
    }
    yield stage({from:c.source,at:sender,title:"Access 포트로 유입",
      body:names[source] + "는 태그 없는 프레임을 Access VLAN " + vlan + "으로 분류합니다."});
    if (source !== target) {
      const outbound = c.uplinks[source];
      const inbound = c.uplinks[target];
      if (!c.link) {
        yield failure(sender,null,"스위치 간 링크 OFF","원격 스위치까지 프레임을 보낼 물리 링크가 없습니다.");
        return;
      }
      if (outbound.mode === "trunk" && !outbound.allowed.includes(vlan)) {
        yield failure(sender,null,"송신 Trunk에서 차단",names[source]+"의 Allowed VLAN에 VLAN "+vlan+"이 없습니다.");
        return;
      }
      if (outbound.mode === "access" && outbound.vlan !== vlan) {
        yield failure(sender,null,"송신 Access VLAN 불일치",names[source]+" 연결 포트는 VLAN "+outbound.vlan+" 소속입니다.");
        return;
      }
      const tag = outbound.mode === "trunk" ? vlan : null;
      yield stage({at:sender,tag,title:tag === null ? "Access 연결 포트로 송신" : "802.1Q 태그 추가",
        body:tag === null ? "스위치 간 연결에서도 태그 없는 프레임을 보냅니다." : "보내는 연결 포트가 VLAN "+vlan+" 태그를 추가합니다."});
      yield stage({from:sender,at:receiver,tag,title:"스위치 간 링크 이동",body:tag === null ? "태그 없는 프레임" : "802.1Q 태그 · VLAN "+tag});
      if (inbound.mode !== outbound.mode) {
        yield failure(receiver,sender,"연결 포트 모드 불일치",
          tag === null ? "이 실습의 Trunk는 Native VLAN 없이 태그 있는 프레임만 받습니다." : "이 실습의 Access 포트는 태그 있는 프레임을 받지 않습니다.",tag);
        return;
      }
      if (inbound.mode === "trunk" && !inbound.allowed.includes(vlan)) {
        yield failure(receiver,sender,"수신 Trunk에서 차단",names[target]+"의 Allowed VLAN에 VLAN "+vlan+"이 없습니다.",tag);
        return;
      }
      if (inbound.mode === "access") {
        const previous = vlan;
        vlan = inbound.vlan;
        yield stage({at:receiver,title:"수신 Access 포트의 VLAN 분류",body:previous===vlan ? "태그 없는 프레임을 VLAN "+vlan+"으로 분류합니다."
          : "태그 없는 프레임을 수신 측 VLAN "+vlan+"으로 새로 분류합니다. 양끝 Access VLAN 번호가 일치하지 않습니다."});
      } else {
        yield stage({at:receiver,tag,title:"수신 Trunk에서 허용",body:"태그의 VLAN "+vlan+"으로 분류했습니다."});
      }
      if (c.vlans[c.target] !== vlan) {
        yield failure(receiver,null,"목적지 Access VLAN 불일치","수신 VLAN "+vlan+"에서 대상 포트의 VLAN "+c.vlans[c.target]+"으로 L2 전달할 수 없습니다.",tag);
        return;
      }
      yield stage({at:receiver,title:tag === null ? "태그 없는 Access 송신 준비" : "Access 송신 · 802.1Q 태그 제거",
        body:"대상 Client의 Access 포트는 태그 없는 프레임을 보냅니다."});
    } else {
      if (c.vlans[c.target] !== vlan) {
        yield failure(sender,null,"서로 다른 VLAN · L2 차단","장비가 같은 스위치에 있어도 VLAN이 다르면 전달하지 않습니다. VLAN 간에는 별도의 L3 라우팅이 필요합니다.");
        return;
      }
      yield stage({at:sender,title:"같은 스위치의 동일 VLAN",body:"Trunk를 지나지 않고 대상 Access 포트로 전달합니다."});
    }
    yield stage({from:receiver,at:c.target,tone:"ok",done:true,title:"L2 프레임 전달 성공",body:"목적지에 태그 없는 프레임이 도착했습니다."});
  }
  return {hosts,simulate};
})();
if (typeof module !== "undefined") module.exports = VlanModel;
