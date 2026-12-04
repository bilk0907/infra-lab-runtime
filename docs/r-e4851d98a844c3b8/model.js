"use strict";

const SubnetModel = (() => {
  function parseIP(raw) {
    const parts = String(raw).trim().split(".");
    if (parts.length !== 4 || !parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && +p <= 255)) {
      throw new Error("IPv4 주소는 0–255 사이의 숫자 네 개를 점으로 나누어 입력하세요.");
    }
    return parts.reduce((n,p) => n * 256 + Number(p),0);
  }
  function prefix(raw) {
    const s = String(raw);
    if (!/^(0|[1-9]|[12]\d|3[0-2])$/.test(s)) throw new Error("접두사는 0–32 사이의 정수입니다.");
    return Number(s);
  }
  const dotted = n => [24,16,8,0].map(k => n >>> k & 255).join(".");
  const bits = n => n.toString(2).padStart(32,"0");
  const maskFor = length => length === 0 ? 0 : (0xffffffff << (32-length)) >>> 0;
  function range(ip,length) {
    const mask = maskFor(length);
    const size = 2 ** (32-length);
    const base = (ip & mask) >>> 0;
    const last = base + size - 1;
    const ordinary = length < 31;
    return {mask,size,base,last,broadcast:ordinary ? last : null,
      hosts:ordinary ? size-2 : size,firstHost:ordinary ? base+1 : base,lastHost:ordinary ? last-1 : last};
  }
  function compare(a,b,pA,pB) {
    const same = length => range(a,length).base === range(b,length).base;
    return {aLocal:same(pA),bLocal:same(pB)};
  }
  function split(ip,parent,child) {
    if (child < parent) throw new Error("하위 접두사는 상위 접두사보다 짧을 수 없습니다.");
    const {base} = range(ip,parent);
    const size = 2 ** (32-child);
    const count = 2 ** (child-parent);
    const selected = Math.floor((ip-base)/size);
    const indices = count <= 8 ? Array.from({length:count},(_,index)=>index) : [...new Set([0,1,selected,count-1])].sort((a,b)=>a-b);
    const samples = indices
      .map(index => ({index,base:base+index*size,selected:index===selected}));
    return {base,size,count,selected,samples};
  }
  return {parseIP,prefix,dotted,bits,range,compare,split};
})();
if (typeof module !== "undefined") module.exports = SubnetModel;
