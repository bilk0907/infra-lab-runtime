"use strict";

const NetworkFlow = (() => {
  const names = { client: "Client", router: "Router", firewall: "Firewall", server: "Server" };
  const client = { ip: "192.168.10.10", mac: "02:00:00:00:10:10" };
  const gatewayIn = { ip: "192.168.10.1", mac: "02:00:00:00:10:01" };
  const gatewayOut = { ip: "192.168.20.1", mac: "02:00:00:00:20:01" };
  const broadcast = "FF:FF:FF:FF:FF:FF";
  const commands = {
    host: [
      ["ip -br addr", "인터페이스 상태와 IPv4 주소를 확인합니다."],
      ["ip -br link", "링크가 UP인지 확인합니다."],
    ],
    arp: [
      ["ip neigh", "ARP로 해석한 이웃 주소와 상태를 확인합니다."],
      ["arp -a", "Windows에서 ARP 캐시를 확인합니다."],
    ],
    route: [
      ["ip route", "직접 연결 경로와 기본 게이트웨이를 확인합니다."],
      ["ip route get 192.168.20.20", "Linux에서 목적지에 선택되는 경로를 확인합니다."],
      ["show ip route", "Cisco L3 장비의 라우팅 테이블을 확인합니다."],
    ],
    firewall: [
      ["nft list ruleset", "Linux nftables 방화벽의 FORWARD 정책과 ICMP 규칙을 확인합니다."],
      ["tcpdump -ni <인터페이스> 'arp or icmp'", "승인된 환경에서 방화벽 앞뒤의 ARP와 ICMP를 비교합니다."],
    ],
    probe: [
      ["ping -c 3 <서버 IP>", "Linux에서 ICMP 왕복을 확인합니다."],
      ["traceroute -n <서버 IP>", "라우팅 경로를 확인합니다. 투명 방화벽은 L3 홉으로 나타나지 않습니다."],
    ],
  };

  function plan({ mode, policy, power }) {
    const remote = mode === "remote";
    const server = {
      ip: remote ? "192.168.20.20" : "192.168.10.20",
      mac: "02:00:00:00:20:20",
    };
    const steps = [];
    const add = (type, title, detail, extra = {}) => steps.push({ type, title, detail, ...extra });
    const stop = (device, title, detail, category) => {
      add("error", title, detail, { device, category });
      return steps;
    };
    const frame = (type, title, detail, path, header) => add(type, title, detail, { path, header });
    const request = (sender, target, path) => {
      frame("arp", "ARP 요청 · 브로드캐스트",
        sender.ip + "이(가) " + target.ip + "의 MAC 주소를 묻습니다. 현재 연결 구간에서만 전달됩니다.",
        path, { arp: true, srcIp: sender.ip, dstIp: target.ip, srcMac: sender.mac, dstMac: broadcast });
    };
    const answer = (sender, target, path) => {
      frame("arp", "ARP 응답 · 유니캐스트",
        sender.ip + "의 MAC 주소 " + sender.mac + "을(를) 요청자에게 알려줍니다.",
        path, { arp: true, srcIp: sender.ip, dstIp: target.ip, srcMac: sender.mac, dstMac: target.mac });
    };
    const echo = (reply, detail, path, src, dst) => {
      frame(reply ? "reply" : "icmp", reply ? "ICMP Echo Reply" : "ICMP Echo Request", detail,
        path, {
          srcIp: reply ? server.ip : client.ip,
          dstIp: reply ? client.ip : server.ip,
          srcMac: src.mac,
          dstMac: dst.mac,
        });
    };

    if (!power.client) return stop("client", "Client 전원 꺼짐", "Client가 패킷을 생성할 수 없습니다. 단말 전원과 인터페이스를 확인하세요.", "host");

    add("decision", remote ? "다른 서브넷 · 게이트웨이 선택" : "같은 서브넷 · 직접 전달",
      remote
        ? "Client의 192.168.10.0/24와 Server의 192.168.20.0/24가 다릅니다. Client는 기본 게이트웨이 192.168.10.1의 MAC을 찾습니다."
        : "두 호스트 모두 192.168.10.0/24에 있습니다. Client는 Server의 MAC을 직접 찾습니다.",
      { device: "client" });

    if (remote) {
      request(client, gatewayIn, ["client", "router"]);
      if (!power.router) return stop("router", "게이트웨이 ARP 응답 없음",
        "Router가 꺼져 있어 192.168.10.1의 MAC을 알 수 없습니다. Client에서 게이트웨이 이웃 상태를 확인하세요.", "arp");
      answer(gatewayIn, client, ["router", "client"]);
      echo(false, "목적지 IP는 Server입니다. 이 링크의 목적지 MAC은 Router의 Client 쪽 인터페이스입니다.",
        ["client", "router"], client, gatewayIn);
      add("decision", "Router · 라우팅 테이블 조회",
        "192.168.20.0/24가 직접 연결된 경로입니다. Router는 Server 쪽 인터페이스 192.168.20.1을 선택합니다.",
        { device: "router" });
    }

    const sender = remote ? gatewayOut : client;
    const edge = remote ? "router" : "client";
    const outward = [edge, "firewall", "server"];
    const inward = ["server", "firewall", edge];
    request(sender, server, power.firewall ? outward : outward.slice(0, 2));
    if (!power.firewall) return stop("firewall", "Firewall 전원 꺼짐 · ARP 전달 중단",
      "투명 방화벽의 브리지 링크가 끊겨 Server에 ARP 요청이 닿지 않았습니다. 방화벽 전원과 양쪽 연결을 확인하세요.", "firewall");
    if (!power.server) return stop("server", "Server ARP 응답 없음",
      "ARP 요청은 Server 쪽에 도착했습니다. Server가 꺼져 있어 응답이 없으므로 전원과 인터페이스를 확인하세요.", "arp");
    answer(server, sender, inward);

    if (policy === "drop") {
      echo(false, "ARP는 통과했습니다. ICMP 패킷이 방화벽 정책 검사 지점에 도착합니다.",
        outward.slice(0, 2), sender, server);
      return stop("firewall", "Firewall DROP · ICMP 요청 차단",
        "Server의 MAC은 해석됐지만 방화벽이 ICMP 요청을 폐기했습니다. FORWARD 정책과 ICMP 규칙을 확인하세요.", "firewall");
    }

    echo(false, remote
      ? "Router가 Server 쪽 링크에서 새 Ethernet 프레임을 만들었습니다. 출발지·목적지 IP는 첫 홉과 같고 MAC 쌍만 달라집니다. 투명 방화벽은 ALLOW입니다."
      : "Client가 Server의 MAC을 목적지로 사용합니다. 투명 방화벽의 ALLOW를 거쳐 Server에 도착합니다.",
      outward, sender, server);
    echo(true, remote
      ? "Server는 응답을 기본 게이트웨이 192.168.20.1로 보냅니다. 두 호스트의 IP 방향이 요청 때와 반대입니다."
      : "Server가 Client MAC으로 직접 응답합니다. 요청의 출발지와 목적지가 서로 바뀝니다.",
      inward, server, sender);
    if (remote) {
      echo(true, "Router가 192.168.10.0/24에서 Client로 전달합니다. 응답 IP 쌍은 유지하고 Ethernet 프레임을 다시 만듭니다.",
        ["router", "client"], gatewayIn, client);
    }
    add("success", "통신 성공 · 응답 도착", "Client가 Echo Reply를 수신했습니다. 로그에서 ARP 대상과 Router 양쪽의 MAC 주소를 비교해 보세요.",
      { device: "client", category: "probe" });
    return steps;
  }

  return { plan, names, client, gatewayIn, gatewayOut, commands };
})();

if (typeof module !== "undefined" && module.exports) module.exports = NetworkFlow;
