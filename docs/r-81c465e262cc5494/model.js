"use strict";

const LoadBalancerLab = (() => {
  const DEFAULTS = Object.freeze({ requests: 6, interval: 3, fall: 2, rise: 2 });
  const HEARTBEAT_LIMIT = 2;
  const LB_NAMES = ["LB A", "LB B"];

  function create(mode = "single", settings = DEFAULTS) {
    return {
      mode,
      settings: { ...settings },
      tick: 0,
      nextProbe: settings.interval,
      backends: [1, 2, 3].map(number => ({
        name: "Server " + number, on: true, healthy: true, streak: 0,
        assigned: 0, ok: 0, fail: 0
      })),
      lbs: [true, true],
      owner: 0,
      misses: 0,
      pending: false,
      cursor: 0,
      totals: { sent: 0, ok: 0, fail: 0 },
      events: []
    };
  }

  function record(state, kind, message) {
    state.events.unshift({ tick: state.tick, kind, message });
    if (state.events.length > 48) state.events.length = 48;
  }

  function setSetting(state, name, value) {
    state.settings[name] = value;
    if (name === "interval") state.nextProbe = state.tick + value;
    if (name === "fall" || name === "rise") {
      for (const server of state.backends) {
        if (server.healthy === (name === "fall")) server.streak = 0;
      }
      record(state, "system", "Health Check 임계값 변경 · 해당 연속 검사 횟수를 초기화했습니다.");
    }
  }

  function toggleBackend(state, index) {
    const server = state.backends[index];
    server.on = !server.on;
    record(state, server.on ? "system" : "error",
      `${server.name} 전원 ${server.on ? "ON" : "OFF"} · Health Check 판정 ${server.healthy ? "UP" : "DOWN"} 유지`);
  }

  function toggleLb(state, index) {
    state.lbs[index] = !state.lbs[index];
    record(state, state.lbs[index] ? "system" : "error",
      LB_NAMES[index] + " 전원 " + (state.lbs[index] ? "ON" : "OFF"));
  }

  function advanceVip(state) {
    if (state.mode !== "ha") return;
    const standby = 1 - state.owner;
    if (state.lbs[state.owner]) {
      if (state.pending || state.misses) record(state, "system", "Active에서 응답이 돌아와 VIP를 유지합니다.");
      state.misses = 0;
      state.pending = false;
      return;
    }
    if (!state.lbs[standby]) {
      if (state.misses || state.pending) record(state, "ha", "Standby가 꺼져 Heartbeat 감시를 중단했습니다.");
      state.misses = 0;
      state.pending = false;
      return;
    }
    if (state.pending) {
      const previous = state.owner;
      state.owner = standby;
      state.misses = 0;
      state.pending = false;
      record(state, "ha", `VIP 전환 완료 · ${LB_NAMES[previous]} → ${LB_NAMES[standby]}`);
      return;
    }
    state.misses++;
    state.pending = state.misses >= HEARTBEAT_LIMIT;
    record(state, "ha", state.pending
      ? "Active 장애 감지 · 다음 단계에서 Standby로 VIP 이전"
      : `Heartbeat 미수신 ${state.misses}/${HEARTBEAT_LIMIT} · 기존 VIP 경로 유지`);
  }

  function probe(state, type) {
    if (!state.lbs[state.owner]) {
      record(state, "check", `${type} Health Check 건너뜀 · 요청을 처리할 LB가 꺼져 있습니다.`);
      return [];
    }
    const probes = state.backends.map((server, backend) => {
      if (server.on === server.healthy) {
        server.streak = 0;
      } else {
        server.streak++;
        const limit = server.healthy ? state.settings.fall : state.settings.rise;
        if (server.streak >= limit) {
          server.healthy = server.on;
          server.streak = 0;
          record(state, server.healthy ? "success" : "error", server.name +
            (server.healthy ? " UP 판정 · 분산 재편입" : " DOWN 판정 · 분산 제외"));
        }
      }
      return { lb: state.owner, backend, ok: server.on };
    });
    record(state, "check", `${type} Health Check · ${state.backends.map(server =>
      `${server.name} ${server.on ? "응답" : "실패"} → ${server.healthy ? "UP" : "DOWN"}${server.streak ? " (" + server.streak + "회)" : ""}`).join(" / ")}`);
    return probes;
  }

  function dispatch(state) {
    const lb = state.owner;
    const requests = [];
    const eligible = state.backends.some(server => server.healthy);
    for (let index = 0; index < state.settings.requests; index++) {
      const route = { lb, backend: null, outcome: "lb-off" };
      if (state.lbs[lb]) {
        route.outcome = "none";
        if (eligible) {
          while (!state.backends[state.cursor].healthy) {
            state.cursor = (state.cursor + 1) % state.backends.length;
          }
          const backend = state.cursor;
          const server = state.backends[backend];
          route.backend = backend;
          route.outcome = server.on ? "ok" : "backend-off";
          server.assigned++;
          if (server.on) server.ok++;
          else server.fail++;
          state.cursor = (backend + 1) % state.backends.length;
        }
      }
      state.totals.sent++;
      if (route.outcome === "ok") state.totals.ok++;
      else state.totals.fail++;
      requests.push(route);
    }
    return requests;
  }

  function advance(state) {
    state.tick++;
    advanceVip(state);
    let probes = [];
    if (state.tick >= state.nextProbe) {
      state.nextProbe = state.tick + state.settings.interval;
      probes = probe(state, "주기");
    }
    const requests = dispatch(state);
    const success = requests.filter(route => route.outcome === "ok").length;
    const failed = requests.length - success;
    if (!requests.length) {
      record(state, "system", "트래픽 0건 · Heartbeat와 Health Check만 진행");
    } else {
      const destinations = state.backends.map((server, index) => {
        const count = requests.filter(route => route.backend === index).length;
        return count ? server.name + " " + count + "건" : null;
      }).filter(Boolean);
      const reason = (requests[0].outcome === "lb-off" && " · LB 응답 없음")
        || (requests[0].outcome === "none" && " · 분산 대상 없음")
        || (failed > 0 && " · Health UP 상태인 전원 OFF 서버로 전달")
        || "";
      record(state, failed ? "error" : "success", `요청 ${requests.length}건 · 성공 ${success} / 실패 ${failed}` +
        (destinations.length ? " · " + destinations.join(", ") : "") + reason);
    }
    return { probes, requests };
  }

  return { create, setSetting, toggleBackend, toggleLb, probe, advance, HEARTBEAT_LIMIT };
})();

if (typeof module !== "undefined") module.exports = LoadBalancerLab;
