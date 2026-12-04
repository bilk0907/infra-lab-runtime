"use strict";

const UmaskModel = (() => {
  const P = typeof module !== "undefined" ? require("./permissions.js") : Perm;
  const createMode = (requested,mask) => requested & (~mask & P.MASK);
  function make(type,index,request,mask) {
    const mode = createMode(request,mask);
    return {type,name:type === "file" ? "file-"+index+".txt" : "dir-"+index,
      request,mask,mode,symbol:P.symbolic(mode,type === "dir" ? "d" : "-")};
  }
  return {createMode,make};
})();
if (typeof module !== "undefined") module.exports = UmaskModel;
