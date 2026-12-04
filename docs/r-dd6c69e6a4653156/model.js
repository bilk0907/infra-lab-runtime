"use strict";

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IacLab = factory();
})(globalThis, function () {
  const result = (state, title, detail, tone = "info") => ({state,title,detail,tone});
  const field = (key,label,options) => ({key,label,options});
  const groups={web:["web-a","web-b"],db:["db-a"]};
  const base={hosts:"web",limit:"all",override:"host",port:"80"};
  function select(c){
    return (c.hosts==="all"?[...groups.web,...groups.db]:groups[c.hosts]).filter(h=>c.limit==="all"||c.limit===h);
  }
  function port(c,h){
    if(h==="web-a"&&c.override==="host")return 8080;
    return groups.web.includes(h)?Number(c.port):5432;
  }
  return {
    select,port,
    goal:"인벤토리 호스트와 그룹 변수, Playbook hosts 패턴과 --limit의 교집합을 확인합니다.",
    scope:"정적 YAML 인벤토리 하나, 단순 그룹과 호스트 변수만 사용합니다. 모의 작업은 debug입니다. 다중 인벤토리, 복잡한 변수 연결·우선순위, 동적 인벤토리·실제 접속은 생략합니다.",
    reference:"https://docs.ansible.com/ansible/latest/inventory_guide/intro_inventory.html",
    presets:[["0","web 그룹 스마트 선택"],["1","잘못된 --limit"]],
    fields:[field("hosts","Playbook hosts",[["web","web"],["db","db"],["all","all"]]),field("limit","실행 시 --limit",[["all","제한 없음"],["web-a","web-a"],["db-a","db-a"]]),field("override","web-a 호스트 변수",[["host","8080으로 재정의"],["group","그룹 값 상속"]]),field("port","web 그룹 포트",[["80","80"],["443","443"]])],
    actions:[["apply","인벤토리·대상 적용"],["list","대상 호스트 해석","primary"],["run","모의 Playbook 실행","primary"]],
    initial(p){return {config:{...base,limit:p==="1"?"db-a":"all"},selected:null,reports:{}};},
    step(s,a,draft){
      if(a==="apply")return result({...s,config:{...draft},selected:null,reports:{}},"대상 설정 반영","다음 모의 실행에서 새 인벤토리와 선택 조건을 사용합니다.");
      const selected=select(s.config);
      const reports=a==="run"?Object.fromEntries(selected.map(h=>[h,"ok · lab_port "+port(s.config,h)])):{};
      const next={...s,selected,reports};
      if(!selected.length)return result(next,"일치하는 호스트 없음","Playbook의 hosts와 --limit이 같은 호스트를 포함해야 합니다.","bad");
      return result(next,a==="list"?"대상 선택 완료":"호스트별 작업 완료",selected.join(", "),"good");
    },
    view(s){
      return {title:"인벤토리 그룹 트리와 실행 대상",lanes:[
        {name:"web 그룹 · lab_port "+s.config.port,layout:"zone",nodes:groups.web.map(h=>[h,s.reports[h]??"유효 변수 "+port(s.config,h),s.selected?.includes(h)?"good":null])},
        {name:"db 그룹 · lab_port 5432",layout:"zone",nodes:[["db-a",s.reports["db-a"]??"유효 변수 5432",s.selected?.includes("db-a")?"good":null]]}],
        rows:[["hosts / --limit",s.config.hosts+" / "+s.config.limit],["선택된 호스트",s.selected?.join(", ")||"없음 또는 대기"]]};
    },
    example(s){return ["# inventory.yml","all:","  children:","    web:","      vars: {lab_port: "+s.config.port+"}","      hosts:","        web-a: "+(s.config.override==="host"?"{lab_port: 8080}":"{}"),"        web-b: {}","    db:","      vars: {lab_port: 5432}","      hosts: {db-a: {}}","","# play.yml","- hosts: "+s.config.hosts,"  gather_facts: false","  tasks:","    - ansible.builtin.debug:","        var: lab_port"].join("\n");},
    commands:[["ansible-inventory -i inventory.yml --graph",s=>"@all:\n  @web: web-a, web-b\n  @db: db-a\n  web-a lab_port="+port(s.config,"web-a")],["ansible-playbook -i inventory.yml play.yml --list-hosts",s=>"hosts ("+select(s.config).length+"): "+select(s.config).join(", ")+"\n모의 적용 --limit: "+s.config.limit],["ansible-playbook -i inventory.yml play.yml",s=>Object.entries(s.reports).map(([h,v])=>h+" : "+v).join("\n")||"실행 기록 없음"]]
  };
});
