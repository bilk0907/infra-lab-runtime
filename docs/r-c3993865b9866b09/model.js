"use strict";

const FirewallLab = (() => {
  const CLIENT = "198.51.100.10";
  const SERVER = "192.0.2.20";
  const PROTOCOLS = ["TCP", "UDP", "ICMP"];
  const PRESETS = {
    SSH:       { protocol: "TCP", sourcePort: 52000, destinationPort: 22 },
    HTTP:      { protocol: "TCP", sourcePort: 52000, destinationPort: 80 },
    HTTPS:     { protocol: "TCP", sourcePort: 52000, destinationPort: 443 },
    DNS:       { protocol: "UDP", sourcePort: 53000, destinationPort: 53 },
    Ping:      { protocol: "ICMP", sourcePort: null, destinationPort: null }
  };
  const DEFAULT_PACKET = { direction: "in", source: CLIENT, destination: SERVER, ...PRESETS.SSH };
  const BASE_RULES = [
    { id: 1, name: "관리 대역 SSH 허용", direction: "in", source: "198.51.100.0/24", destination: SERVER, protocol: "TCP", sourcePort: "*", destinationPort: "22", action: "ALLOW" },
    { id: 2, name: "그 외 SSH 차단", direction: "in", source: "*", destination: SERVER, protocol: "TCP", sourcePort: "*", destinationPort: "22", action: "DROP" },
    { id: 3, name: "HTTPS 허용", direction: "in", source: "*", destination: SERVER, protocol: "TCP", sourcePort: "*", destinationPort: "443", action: "ALLOW" }
  ];

  function ipv4(text) {
    const parts = String(text).trim().split(".");
    if (parts.length !== 4 || !parts.every(p => /^(0|[1-9][0-9]{0,2})$/.test(p) && Number(p) <= 255)) {
      throw new Error("IPv4는 0–255의 숫자 4개를 점으로 구분해 입력하세요.");
    }
    return parts.reduce((value, part) => value * 256 + Number(part), 0);
  }

  function dotted(number) {
    return [24, 16, 8, 0].map(shift => (number >>> shift) & 255).join(".");
  }

  function network(text) {
    const raw = String(text).trim();
    if (raw === "*" || raw === "") return { address: 0, mask: 0, label: "*" };
    const [host, prefix, extra] = raw.split("/");
    if (extra !== undefined || (prefix !== undefined && !/^(0|[1-9]|[12][0-9]|3[0-2])$/.test(prefix))) {
      throw new Error("CIDR 접두사 길이는 /0–/32여야 합니다.");
    }
    const bits = prefix === undefined ? 32 : Number(prefix);
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    const address = (ipv4(host) & mask) >>> 0;
    return { address, mask, label: dotted(address) + (prefix === undefined ? "" : "/" + bits) };
  }

  function inNetwork(ip, subnet) {
    return ((ip & subnet.mask) >>> 0) === subnet.address;
  }

  function port(text) {
    const raw = String(text).trim();
    const number = Number(raw);
    if (!/^[0-9]{1,5}$/.test(raw) || number < 1 || number > 65535) {
      throw new Error("포트는 1–65535 정수로 입력하세요.");
    }
    return number;
  }

  function portRange(text) {
    const raw = String(text).trim();
    if (!raw || raw === "*") return { low: 1, high: 65535, label: "*" };
    const endpoints = raw.split("-").map(part => part.trim());
    if (endpoints.length > 2) throw new Error("포트 범위는 1000-2000 형식으로 입력하세요.");
    const low = port(endpoints[0]);
    const high = port(endpoints.at(-1));
    if (low > high) throw new Error("포트 범위의 시작값은 끝값보다 클 수 없습니다.");
    return { low, high, label: low === high ? String(low) : low + "-" + high };
  }

  function checked(parser, value, field, label) {
    try {
      return parser(value);
    } catch (cause) {
      const error = new Error(label + " · " + cause.message);
      error.field = field;
      throw error;
    }
  }

  function compilePacket(raw) {
    const { protocol, direction } = raw;
    if (!PROTOCOLS.includes(protocol) || !["in", "out"].includes(direction)) throw new Error("방향과 프로토콜을 선택하세요.");
    const sourceNumber = checked(ipv4, raw.source, "packet-source", "출발지 IP");
    const destinationNumber = checked(ipv4, raw.destination, "packet-destination", "목적지 IP");
    const hasPorts = protocol !== "ICMP";
    return {
      direction, protocol, source: dotted(sourceNumber), destination: dotted(destinationNumber),
      sourceNumber, destinationNumber,
      sourcePort: hasPorts ? checked(port, raw.sourcePort, "packet-sport", "출발지 포트") : null,
      destinationPort: hasPorts ? checked(port, raw.destinationPort, "packet-dport", "목적지 포트") : null,
      echo: hasPorts ? null : { type: 8, id: 100 }
    };
  }

  function compileRule(raw) {
    const { protocol, direction, action } = raw;
    if (!["any", ...PROTOCOLS].includes(protocol) || !["any", "in", "out"].includes(direction)
      || !["ALLOW", "DROP"].includes(action)) throw new Error("방향과 프로토콜, 동작을 선택하세요.");
    const hasPorts = protocol === "TCP" || protocol === "UDP";
    return {
      id: raw.id, name: String(raw.name ?? "").trim() || "새 규칙", enabled: raw.enabled ?? true,
      direction, protocol, action,
      source: checked(network, raw.source, "rule-source", "출발지 대역"),
      destination: checked(network, raw.destination, "rule-destination", "목적지 대역"),
      sourcePort: hasPorts ? checked(portRange, raw.sourcePort, "rule-sport", "출발지 포트") : null,
      destinationPort: hasPorts ? checked(portRange, raw.destinationPort, "rule-dport", "목적지 포트") : null
    };
  }

  function rules() {
    return BASE_RULES.map(compileRule);
  }

  function directionName(direction) {
    return direction === "in" ? "Inbound" : direction === "out" ? "Outbound" : "양방향";
  }

  function endpoint(ip, portNumber) {
    return portNumber === null ? ip : ip + ":" + portNumber;
  }

  function reverse(packet) {
    return {
      ...packet, direction: packet.direction === "in" ? "out" : "in",
      source: packet.destination, destination: packet.source,
      sourceNumber: packet.destinationNumber, destinationNumber: packet.sourceNumber,
      sourcePort: packet.destinationPort, destinationPort: packet.sourcePort,
      echo: packet.echo ? { ...packet.echo, type: 0 } : null
    };
  }

  function mismatch(rule, packet) {
    if (rule.direction !== "any" && rule.direction !== packet.direction) {
      return directionName(packet.direction) + " 방향이 맞지 않습니다.";
    }
    if (rule.protocol !== "any" && rule.protocol !== packet.protocol) {
      return packet.protocol + " 프로토콜이 맞지 않습니다.";
    }
    if (!inNetwork(packet.sourceNumber, rule.source)) return packet.source + "는 출발지 " + rule.source.label + "에 속하지 않습니다.";
    if (!inNetwork(packet.destinationNumber, rule.destination)) return packet.destination + "는 목적지 " + rule.destination.label + "에 속하지 않습니다.";
    if (rule.sourcePort && (packet.sourcePort < rule.sourcePort.low || packet.sourcePort > rule.sourcePort.high)) {
      return "출발지 포트 " + packet.sourcePort + "는 " + rule.sourcePort.label + " 범위에 속하지 않습니다.";
    }
    if (rule.destinationPort && (packet.destinationPort < rule.destinationPort.low || packet.destinationPort > rule.destinationPort.high)) {
      return "목적지 포트 " + packet.destinationPort + "는 " + rule.destinationPort.label + " 범위에 속하지 않습니다.";
    }
    return null;
  }

  function* evaluate(packet, ruleList, fallback, leg) {
    for (const [index, rule] of ruleList.entries()) {
      const title = (index + 1) + "번 · " + rule.name;
      if (!rule.enabled) {
        yield { kind: "skip", leg, ruleId: rule.id, title, message: "비활성 규칙을 건너뜁니다." };
        continue;
      }
      const reason = mismatch(rule, packet);
      if (reason) {
        yield { kind: "miss", leg, ruleId: rule.id, title, message: reason };
        continue;
      }
      yield { kind: "match", leg, ruleId: rule.id, verdict: rule.action, title,
        message: "모든 조건이 일치합니다. " + rule.action + "를 적용하고 하위 규칙은 확인하지 않습니다." };
      return { action: rule.action, origin: title };
    }
    yield { kind: "default", leg, verdict: fallback, title: "기본 정책 · " + fallback,
      message: "일치하는 활성 규칙이 없어 기본 정책을 적용합니다." };
    return { action: fallback, origin: "기본 정책" };
  }

  function flowKey(packet) {
    return [packet.direction, packet.protocol, packet.source, packet.destination,
      packet.sourcePort, packet.destinationPort, packet.echo?.type, packet.echo?.id].join("|");
  }

  function* simulate(request, settings, entries) {
    const { mode, ruleList, fallback } = settings;
    yield { kind: "arrive", leg: "request", title: "요청이 Firewall에 도착",
      message: directionName(request.direction) + " · " + request.protocol + " · 정책을 위에서부터 검사합니다." };
    const forward = yield* evaluate(request, ruleList, fallback, "request");
    if (forward.action === "DROP") {
      yield { kind: "blocked", leg: "request", verdict: "DROP", done: true,
        title: "요청 차단 · Firewall", message: forward.origin + "에서 DROP. 상대에게 전달되지 않아 응답이 생성되지 않습니다." };
      return;
    }

    const reply = reverse(request);
    const replyKey = flowKey(reply);
    if (mode === "stateful") {
      entries.delete(replyKey);
      entries.set(replyKey, { request, reply, seenReply: false });
      if (entries.size > 16) entries.delete(entries.keys().next().value);
    }
    yield { kind: "delivered", leg: "request", verdict: "ALLOW", title: "요청 전달",
      message: mode === "stateful" ? "요청을 전달하고 이 흐름의 역방향을 추적 테이블에 등록합니다." : "요청을 전달합니다. Stateless 모드는 연결 기록을 생성하지 않습니다." };
    yield { kind: "arrive", leg: "reply", title: "응답이 Firewall에 도착",
      message: reply.echo ? "출발지·목적지가 뒤바뀌고 ICMP Echo Reply(Type 0)가 돌아옵니다."
        : "출발지와 목적지의 주소·포트가 서로 뒤바뀝니다." };

    const entry = mode === "stateful" ? entries.get(replyKey) : null;
    let backward;
    if (entry) {
      yield { kind: "tracked", leg: "reply", verdict: "ALLOW", title: "연결 추적 일치 · ALLOW",
        message: "허용한 요청의 정확한 역방향입니다. 이 실습 모델에서는 사용자 규칙보다 먼저 반환 트래픽을 허용합니다." };
      backward = { action: "ALLOW", origin: "연결 추적" };
    } else {
      yield { kind: "lookup", leg: "reply", title: mode === "stateless" ? "Stateless · 응답 규칙 검사" : "연결 추적 없음 · 응답 규칙 검사",
        message: directionName(reply.direction) + " 응답을 별도 패킷으로 처리해 규칙을 처음부터 검사합니다." };
      backward = yield* evaluate(reply, ruleList, fallback, "reply");
    }
    if (backward.action === "DROP") {
      yield { kind: "blocked", leg: "reply", verdict: "DROP", done: true, title: "응답 차단 · Firewall",
        message: backward.origin + "에서 DROP. 요청은 도착했지만 응답이 돌아오지 않았습니다." };
      return;
    }
    if (entry) entry.seenReply = true;
    yield { kind: "delivered", leg: "reply", verdict: "ALLOW", done: true, title: "통신 성공",
      message: backward.origin + "에 따라 응답이 요청을 보낸 장비까지 도착했습니다." };
  }

  return { DEFAULT_PACKET, PRESETS, rules, ipv4, network, inNetwork, portRange,
    compilePacket, compileRule, reverse, directionName, endpoint, simulate };
})();

if (typeof module !== "undefined") module.exports = FirewallLab;
