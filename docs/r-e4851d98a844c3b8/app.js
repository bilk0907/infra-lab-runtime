"use strict";

const {by,put} = Lab;
const model = SubnetModel;
const fmt = n => n.toLocaleString("ko-KR");
const address = model.dotted;

function read(id,parser,label) {
  const input = by(id);
  input.removeAttribute("aria-invalid");
  try { return parser(input.value); }
  catch (error) { input.setAttribute("aria-invalid","true"); throw new Error(label+" · "+error.message); }
}
function bits(ip,mask,base,length) {
  const selected = Number(by("bit").value)-1;
  const data = [["IPv4 주소",model.bits(ip)],["서브넷 마스크",model.bits(mask)],["AND 결과",model.bits(base)]];
  const rows = data.map(([label,value]) => {
    const row = document.createElement("div");
    row.className = "bit-row";
    row.setAttribute("aria-label",label+" "+value.match(/.{8}/g).join("."));
    row.innerHTML = `<span class="bit-row-label">${label}</span><div class="bit-octets" aria-hidden="true">${value.match(/.{8}/g).map((octet,j) => `<span class="octet">${[...octet].map((digit,k) => {
      const index = j*8+k;
      return `<span class="bit-cell" data-net="${index<length}" data-active="${index===selected}">${digit}</span>`;
    }).join("")}</span>`).join("")}</div>`;
    return row;
  });
  by("bits").replaceChildren(...rows);
  put("bit-position",selected+1+"번");
  put("bit-explain",`${selected+1}번 비트 · ${data[0][1][selected]} AND ${data[1][1][selected]} = ${data[2][1][selected]} · ${selected < length ? "네트워크 비트 유지" : "호스트 비트를 0으로 제거"}`);
}
function drawSplit(ip) {
  try {
    const parent = read("parent",model.prefix,"상위 접두사");
    const child = read("child",model.prefix,"하위 접두사");
    if (child < parent) by("child").setAttribute("aria-invalid","true");
    const data = model.split(ip,parent,child);
    by("split-result").hidden = false;
    by("split-error").hidden = true;
    put("split-summary",`${address(data.base)}/${parent} → /${child} · 서브넷 ${fmt(data.count)}개 · 각 ${fmt(data.size)}주소. 대표 구간만 표시하며 길이는 실제 비율과 다릅니다.`);
    const width = 360/data.samples.length;
    by("split-map").innerHTML = data.samples.map((item,i) => `<rect class="tile" x="${i*width+1}" y="7" width="${width-3}" height="42" rx="5" data-selected="${item.selected}"/><text x="${i*width+width/2}" y="30" data-selected="${item.selected}">${fmt(item.index+1)}번</text>`).join("");
    Lab.records("subnets",data.samples.map(item => ({title:`${fmt(item.index+1)}번 · ${address(item.base)}/${child}${item.selected ? " · A 포함" : ""}`,body:`${address(item.base)}–${address(item.base+data.size-1)}`,tone:item.selected ? "ok" : ""})));
  } catch (error) {
    by("split-result").hidden = true;
    by("split-error").hidden = false;
    put("split-error",error.message);
  }
}
function render() {
  let ip;
  try {
    ip = read("ip-a",model.parseIP,"장비 A");
    const pA = read("prefix",model.prefix,"A 접두사");
    const r = model.range(ip,pA);
    put("prefix-value","/"+pA);
    by("prefix-slider").value = pA;
    bits(ip,r.mask,r.base,pA);
    put("mask",address(r.mask));
    put("network",address(r.base)+"/"+pA);
    put("broadcast",r.broadcast === null ? "없음" : address(r.broadcast));
    put("size",fmt(r.size));
    put("hosts",fmt(r.hosts));
    put("range",r.firstHost === r.lastHost ? address(r.firstHost) : address(r.firstHost)+"–"+address(r.lastHost));
    put("range-note",pA === 31 ? "Point-to-Point 링크 가정 · 두 주소를 종단에 사용합니다."
      : pA === 32 ? "단일 주소입니다." : pA === 0 ? "수학적 범위입니다. 특수·예약 대역은 별도입니다." : "일반 서브넷 기준으로 네트워크·브로드캐스트 주소를 제외합니다.");
    by("results").hidden = false;
    drawSplit(ip);
  } catch (error) {
    by("results").hidden = true;
    by("split-result").hidden = true;
    by("split-error").hidden = true;
    put("error",error.message);
    by("error").hidden = false;
    return;
  }
  try {
    const other = read("ip-b",model.parseIP,"장비 B");
    const pA = model.prefix(by("prefix").value);
    by("peer-prefix").removeAttribute("aria-invalid");
    const pB = by("peer-prefix").value === "" ? pA : read("peer-prefix",model.prefix,"B 접두사");
    const {aLocal,bLocal} = model.compare(ip,other,pA,pB);
    const headline = aLocal && bLocal ? "양쪽 모두 같은 서브넷으로 판단"
      : !aLocal && !bLocal ? "양쪽 모두 다른 서브넷으로 판단" : "마스크 불일치 · 두 장비의 판단이 다름";
    Lab.status(headline,`A /${pA} → B ${aLocal ? "같은 링크" : "다른 네트워크"} · B /${pB} → A ${bLocal ? "같은 링크" : "다른 네트워크"}`,aLocal && bLocal ? "ok" : "warn");
    by("error").hidden = true;
  } catch (error) {
    put("error",error.message);
    by("error").hidden = false;
    Lab.status("비교 입력 확인","장비 B 주소와 접두사를 확인하세요.","warn");
  }
}
for (const id of ["ip-a","ip-b","prefix","peer-prefix","bit","parent","child"]) by(id).addEventListener("input",render);
by("prefix-slider").addEventListener("input",() => { by("prefix").value = by("prefix-slider").value; render(); });
for (const button of document.querySelectorAll("[data-split]")) button.addEventListener("click",() => { by("parent").value = "24"; by("child").value = button.dataset.split; render(); });
by("reset").addEventListener("click",() => {
  const defaults = {"ip-a":"192.168.10.42","ip-b":"192.168.10.155","prefix":"24","peer-prefix":"","parent":"24","child":"26","bit":"25"};
  for (const [id,value] of Object.entries(defaults)) by(id).value = value;
  render();
});
Lab.theme(); render();
