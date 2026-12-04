"use strict";

const PacketLab = (() => {
  const layers = [
    [7, "응용", "프로그램의 메시지"],
    [6, "표현", "데이터 표현·인코딩"],
    [5, "세션", "대화의 관리"],
    [4, "전송", "TCP · 포트"],
    [3, "네트워크", "IPv4 · IP 주소"],
    [2, "데이터 링크", "Ethernet · MAC"],
    [1, "물리", "매체 위 신호"],
  ];
  const hosts = {
    client: { name: "Client", ip: "192.0.2.10", mac: "02:00:00:00:00:01", port: 51514 },
    server: { name: "Server", ip: "192.0.2.20", mac: "02:00:00:00:00:02", port: 8080 },
  };
  const units = ["Data", "Segment", "Packet", "Frame"];
  const fields = {
    data: { label: "Data", kind: "애플리케이션 데이터", explanation: "송신 프로그램의 UTF-8 메시지입니다. 시험용 단일 메시지를 하나의 TCP 세그먼트로 운반합니다." },
    tcp: { label: "TCP", kind: "전송 계층 헤더", explanation: "포트는 어느 프로그램의 연결인지 구분합니다. 이 실습의 TCP 연결은 이미 수립되어 있습니다." },
    ip: { label: "IPv4", kind: "네트워크 계층 헤더", explanation: "출발지와 최종 목적지의 IPv4 주소를 담습니다. Protocol 값 6은 내부에 TCP가 들어 있음을 나타냅니다." },
    eth: { label: "Ethernet", kind: "데이터 링크 계층 헤더", explanation: "현재 링크에서 사용할 출발지·목적지 MAC을 담습니다. EtherType 0x0800은 IPv4를 뜻합니다." },
    pad: { label: "Padding", kind: "Ethernet 패딩", explanation: "IPv4 패킷이 46바이트보다 짧으면 Ethernet 데이터 필드만 채웁니다. 패딩은 IPv4 패킷 또는 애플리케이션 데이터의 일부가 아닙니다." },
    fcs: { label: "FCS", kind: "Ethernet 트레일러", explanation: "수신 측은 프레임 끝의 FCS로 전송 중 손상 여부를 검사합니다. 여기서는 CRC를 계산하지 않고 정상·오류를 모의로 선택합니다." },
  };

  const step = (side, layer, unit, title, detail, focus, extra = {}) => (
    { side, layer, unit, title, detail, focus, ...extra }
  );

  const transmit = [
    step("client", 7, 0, "애플리케이션 데이터 준비", "Client의 애플리케이션 메시지를 전송할 데이터로 준비합니다.", "data"),
    step("client", 6, 0, "데이터 표현 확인", "이 실습에서 메시지는 UTF-8로 표현됩니다. 표현 계층을 따로 보여주지만 별도 헤더는 추가하지 않습니다.", "data"),
    step("client", 5, 0, "세션 기능 확인", "세션에 해당하는 기능을 개념상 구분합니다. 이 예제에는 독립 세션 프로토콜이나 세션 헤더가 없습니다.", "data"),
    step("client", 4, 1, "TCP 헤더 추가", "출발지·목적지 포트가 들어 있는 TCP 헤더를 붙여 Segment를 만듭니다.", "tcp"),
    step("client", 3, 2, "IPv4 헤더 추가", "Segment 앞에 출발지·목적지 IP가 들어 있는 IPv4 헤더를 붙여 Packet을 만듭니다.", "ip"),
    step("client", 2, 3, "Ethernet 헤더와 FCS 추가", "MAC 주소를 담은 헤더를 앞에, 오류 검사용 FCS 트레일러를 끝에 붙여 Frame을 만듭니다.", "fcs", { active: ["eth", "pad", "fcs"] }),
    step("client", 1, 3, "프레임을 신호로 전송", "물리 계층은 프레임의 비트를 신호로 보냅니다. 아래 구조는 전송 전 프레임을 보여줍니다.", "eth"),
    step("wire", 1, 3, "프레임 전송 완료", "프레임이 수신 측에 도착합니다. 역캡슐화 모드에서 Ethernet의 수신 검사를 이어서 볼 수 있습니다.", "fcs"),
  ];

  function receive(fault) {
    const arrival = [
      step("wire", 1, 3, "수신할 프레임 준비", "송신 측에서 만든 예제 프레임을 수신 경로에 전달합니다.", "eth"),
      step("server", 1, 3, "신호를 받아 프레임 재구성", "수신 측에서 신호를 비트로 해석하여 프레임을 링크 계층에 전달합니다.", "eth"),
    ];
    if (fault) {
      return [...arrival, step("server", 2, 3, "FCS 오류 · 프레임 폐기",
        "모의 FCS 검사에 실패했습니다. 수신 링크 계층에서 프레임을 폐기하여 IPv4, TCP, 애플리케이션으로 전달되지 않습니다.",
        "fcs", { result: "error" })];
    }
    return [
      ...arrival,
      step("server", 2, 3, "FCS 검사 통과", "모의 FCS 검사에 통과했습니다. 다음 단계에서 Ethernet 헤더와 트레일러가 제거됩니다.", "fcs"),
      step("server", 2, 2, "Ethernet 헤더와 FCS 제거", "EtherType으로 IPv4를 식별해 IP 패킷을 올려보냅니다. Ethernet 헤더·패딩·FCS는 여기서 제거됩니다.", "ip", { removed: ["eth", "pad", "fcs"] }),
      step("server", 3, 1, "IPv4 헤더 제거", "목적지 IP와 상위 프로토콜을 확인한 후 IPv4 헤더를 제외하고 TCP 세그먼트를 전달합니다.", "tcp", { removed: ["ip"] }),
      step("server", 4, 0, "TCP 헤더 제거", "TCP 연결을 식별하고 TCP 헤더를 제외한 데이터를 상위 기능에 보냅니다.", "data", { removed: ["tcp"] }),
      step("server", 5, 0, "세션 기능 통과", "이 모델에서는 별도의 세션 헤더가 없으므로 데이터 구조가 그대로 유지됩니다.", "data"),
      step("server", 6, 0, "데이터 표현 해석", "이 예제의 UTF-8 메시지를 해석합니다. 표현 계층에서 떼어낼 별도 헤더는 없습니다.", "data"),
      step("server", 7, 0, "데이터 전달 완료", "Server 애플리케이션이 송신 메시지를 받았습니다.", "data", { result: "success" }),
    ];
  }

  function describe(message, unit) {
    const dataBytes = new TextEncoder().encode(message).length;
    const padding = Math.max(0, 46 - 40 - dataBytes);
    const sizes = { data: dataBytes, tcp: 20, ip: 20, eth: 14, pad: padding, fcs: 4 };
    const parts = [
      ["data"],
      ["tcp", "data"],
      ["ip", "tcp", "data"],
      ["eth", "ip", "tcp", "data", ...(padding ? ["pad"] : []), "fcs"],
    ][unit];
    return { parts, sizes, total: parts.reduce((sum, id) => sum + sizes[id], 0) };
  }

  return { layers, hosts, units, fields, describe,
    sequence: (mode, fault) => mode === "tx" ? transmit : receive(fault) };
})();

if (typeof module !== "undefined" && module.exports) module.exports = PacketLab;
