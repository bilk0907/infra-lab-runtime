"use strict";

const LinksModel=(()=>{
  const fresh=()=>({entries:new Map(),objects:new Map(),serial:{a:101,b:101},fd:null});
  function parse(raw) {
    const path=String(raw).trim();
    if(/^\/fs-[ab]\/?$/.test(path)) return {path:path.slice(0,5),disk:path[4],directory:true};
    const parts=/^\/fs-([ab])\/([A-Za-z0-9_.-]{1,40})$/.exec(path);
    if(!parts||parts[2]==="."||parts[2]==="..") throw new Error("경로는 /fs-a/a.txt 또는 /fs-b/a.txt 형식입니다. 이름은 ASCII 1–40자입니다.");
    return {path,disk:parts[1],name:parts[2],directory:false};
  }
  function filePath(raw) {
    const parsed=parse(raw);
    if(parsed.directory) throw new Error("EISDIR · 이 조작은 디렉터리에 적용하지 않습니다.");
    return parsed;
  }
  function allocate(s,p,type,content) {
    const ino=s.serial[p.disk]++;
    const key=p.disk+":"+ino;
    const item={key,disk:p.disk,ino,type,links:1,content};
    s.objects.set(key,item);
    s.entries.set(p.path,key);
    return item;
  }
  function ensureFree(s,p) {
    if(s.entries.has(p.path)) throw new Error("EEXIST · 같은 이름이 이미 있습니다.");
  }
  function get(s,p) {
    const item=s.objects.get(s.entries.get(p.path));
    if(!item) throw new Error("ENOENT · 해당 디렉터리 엔트리가 없습니다.");
    return item;
  }
  function resolve(s,start) {
    let cursor=start;
    const seen=new Set();
    while(!cursor.directory) {
      const item=get(s,cursor);
      if(item.type==="file") return item;
      if(seen.has(item.key)) throw new Error("ELOOP · 심볼릭링크가 순환합니다.");
      seen.add(item.key);
      cursor=parse(item.content);
    }
    throw new Error("EISDIR · 대상 경로는 디렉터리입니다.");
  }
  function targetState(s,path) {
    try { resolve(s,parse(path));return "정상"; }
    catch(error) {
      if(error.message.startsWith("EISDIR")) return "디렉터리";
      if(error.message.startsWith("ELOOP")) return "순환";
      return "깨짐";
    }
  }
  function release(s,item) {
    if(item.links===0&&s.fd!==item.key) {
      s.objects.delete(item.key);
      return true;
    }
    return false;
  }
  const describe=item=>`FS-${item.disk.toUpperCase()} · inode ${item.ino} · Link Count ${item.links}`;
  const failDirectory=()=>{throw new Error("EPERM · 일반적인 디렉터리 하드링크는 허용하지 않습니다.");};
  function act(s,op,input={}) {
    if(op==="close") {
      if(!s.fd) throw new Error("EBADF · 열린 예제 FD가 없습니다.");
      const item=s.objects.get(s.fd);
      s.fd=null;
      const freed=release(s,item);
      return {command:"close(3)",message:describe(item)+(freed ? " · 마지막 열린 참조가 닫혀 데이터 해제" : " · 이름이 남아 데이터 유지")};
    }
    const src=parse(input.src);
    if(op==="hard"&&src.directory) failDirectory();
    if(op!=="sym"&&src.directory) filePath(input.src);
    if(op==="new") {
      ensureFree(s,src);
      const item=allocate(s,src,"file",String(input.content??""));
      return {command:item.content ? "모의 open(O_CREAT) → write("+src.path+")" : "$ touch "+src.path,
        message:describe(item)+" · 새 일반 파일 생성"};
    }
    if(op==="hard"||op==="sym"||op==="rename") {
      const dst=filePath(input.dst);
      ensureFree(s,dst);
      if(op==="sym") {
        const item=allocate(s,dst,"symlink",src.path);
        return {command:"$ ln -s "+src.path+" "+dst.path,message:describe(item)+" · 대상 경로 저장 · "+targetState(s,src.path)};
      }
      const item=get(s,src);
      if(src.disk!==dst.disk) throw new Error(op==="hard" ? "EXDEV · 파일시스템 경계를 넘는 하드링크는 불가능합니다." : "EXDEV · 이 실습의 rename은 같은 파일시스템만 지원합니다.");
      if(op==="hard") {
        if(item.type!=="file") throw new Error("이 실습의 하드링크 대상은 일반 파일입니다.");
        s.entries.set(dst.path,item.key);
        item.links++;
        return {command:"$ ln "+src.path+" "+dst.path,message:describe(item)+" · 기존 inode 참조 추가"};
      }
      s.entries.delete(src.path);
      s.entries.set(dst.path,item.key);
      return {command:"$ mv "+src.path+" "+dst.path,message:describe(item)+" · 디렉터리 엔트리 이름만 변경"};
    }
    if(op==="unlink") {
      const item=get(s,src);
      s.entries.delete(src.path);
      item.links--;
      const freed=release(s,item);
      return {command:"$ rm "+src.path,message:describe(item)+(freed ? " · 마지막 참조 제거로 저장 공간 해제"
        : item.links===0 ? " · 열린 FD가 있어 데이터 유지" : " · 다른 이름이 같은 inode를 참조")};
    }
    const item=resolve(s,src);
    if(op==="write") {
      item.content=String(input.content??"");
      return {command:"모의 write("+src.path+")",message:describe(item)+" · 공유 데이터 갱신"};
    }
    if(op==="open") {
      if(s.fd) throw new Error("이 실습은 열린 FD를 하나만 표시합니다. 기존 FD를 먼저 닫으세요.");
      s.fd=item.key;
      return {command:"open("+src.path+") → FD 3",message:describe(item)+" · 열린 참조 추가"};
    }
    throw new Error("먼저 조작을 선택하세요.");
  }
  return {fresh,parse,resolve,targetState,act,describe};
})();
if(typeof module!=="undefined") module.exports=LinksModel;
