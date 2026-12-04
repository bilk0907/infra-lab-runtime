"use strict";

const Perm = (() => {
  const MASK = 0o777;
  const octal = value => value.toString(8).padStart(4,"0");
  const binary = value => (value & MASK).toString(2).padStart(9,"0").match(/.{3}/g).join(" ");
  const bits = value => Array.from({length:9},(_,i) => Boolean(value & (1 << (8-i))));
  function parse(raw) {
    const value = String(raw).trim();
    if (!/^(?:[0-7]{1,3}|0[0-7]{3})$/.test(value)) throw new Error("요청 모드는 0000–0777의 8진수여야 합니다.");
    return Number.parseInt(value,8);
  }
  function symbolic(mode,prefix="-") {
    const letters = bits(mode).map((enabled,i) => enabled ? "rwx"[i%3] : "-");
    for (const [mask,index,char] of [[0o4000,2,"s"],[0o2000,5,"s"],[0o1000,8,"t"]]) {
      if (mode & mask) letters[index] = letters[index] === "x" ? char : char.toUpperCase();
    }
    return prefix + letters.join("");
  }
  return {MASK,octal,binary,parse,symbolic};
})();
if (typeof module !== "undefined") module.exports = Perm;
