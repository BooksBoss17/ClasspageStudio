"use strict";
// The room identifies a local window; only the chat receives the binding credential.
const SessionDock = (() => {
  let room, deck = "", marker = "", link = null, history = [], ready = false, retry = null;
  let dialogDeck = "", code = null, busy = false, moved = false;
  const labels = {queued:"等待会话接收", offered:"已交给 MCP，待会话确认", received:"会话已接收", resolved:"已回复", needs_input:"需补充", cancelled:"已取消"};

  async function windowRoom() {
    const storageKey = "classpage-dock-room";
    let id = sessionStorage.getItem(storageKey) || crypto.randomUUID().replaceAll("-","");
    if (navigator.locks) {
      const acquire = name => new Promise((resolve,reject) => {
        navigator.locks.request(name,{ifAvailable:true}, lock => {
          resolve(!!lock);
          if (lock) return new Promise(done => addEventListener("pagehide",done,{once:true}));
        }).catch(reject);
      });
      while (!(await acquire(storageKey+"/"+id))) id = crypto.randomUUID().replaceAll("-","");
    } else id = crypto.randomUUID().replaceAll("-","");
    sessionStorage.setItem(storageKey,id);
    return id;
  }
  let opening = windowRoom();
  addEventListener("pageshow", e => {
    if (e.persisted) {
      opening=windowRoom();
      if (deck) enter(deck);
    }
  });
  function post(action, extra = {}) {
    return api("/api/session/"+action, {deck,room,...extra});
  }
  function update(value, id) {
    if (deck !== id) return;
    const changed = !ready || value.marker !== marker;
    if (link?.state==="bound" && !value.link && !explicitDisconnect) moved=true;
    if (value.link) moved=false;
    marker = value.marker;
    link = value.link;
    ready = true;
    if (value.messages) history = value.messages;
    if (changed && S && docId===deck) {
      renderDock(true);
      if (dialogDeck===deck && $("dialog").open && $("sessionSheet")) paintDialog();
    }
  }
  async function refresh() {
    const id = deck, since = marker;
    if (!id || !room) return;
    const status = await post("status",{since});
    if (marker === since) update(status,id);
  }
  async function enter(id) {
    deck=id;marker="";link=null;history=[];code=null;ready=false;retry=null;moved=false;
    room=await opening;
    if (id!==deck) return;
    try { await refresh(); } catch(error){ toast(error.message); }
  }
  function pollQuery() {
    return room ? "?room="+encodeURIComponent(room)+"&since="+encodeURIComponent(marker) : "";
  }
  function describe() {
    if (!ready) return "检查会话连接";
    if (moved) return "绑定已变更";
    if (link?.state==="pairing") return "等待会话配对";
    return link?.state==="bound" ? (link.label || link.host)+" · 已绑定" : "绑定已有会话";
  }
  async function send(context, message, base) {
    if (!ready || !room) throw Error("连接状态尚未确认，请稍后重试");
    if (moved) throw Error("此窗口的绑定已变更，请先选择留言接收方式");
    if (link?.state==="pairing") throw Error("配对尚未完成，请先绑定或取消配对");
    if (!link) return command("comment",{context,message,dockRoom:room},base);
    const id=deck;
    const payload={link:link.id,message,base,context};
    const signature=JSON.stringify([id,room,payload]);
    if (retry?.signature!==signature) retry={signature,request:uuid()};
    await post("send",{...payload,request:retry.request});
    if(deck===id) {
      retry=null;
      await refresh().catch(e=>toast(e.message));
    }
    return true;
  }
  function pairingText(value) {
    return [
      "请在当前聊天绑定课页 Studio 操作台。如果教育 MCP 提供 studio_session_pair，优先从 education-knowledge-base 调用并在该入口完成此会话的收件、确认和回复；否则使用独立 classpage 服务。",
      "调用 studio_session_pair，code 为 "+value.code+"，host 填本聊天实际使用的 Codex、WorkBuddy、DSH 或“其他 MCP 客户端”，label 填便于我认出的聊天名称。能取得当前聊天的准确线程 ID 时填 thread。工具不可用时请说明需要注册课页 Studio MCP。",
      "只在本聊天的工具参数中使用返回的 credential，不在回复里展示。配对后告诉我已绑定，直接调用 studio_session_receive 等待留言。",
      "收到 message 时，先用 studio_session_ack 确认 feedback_id，再按收到的页、对象、框选区域与动画步处理。需要画面时调用 studio_snapshot 并传接收到的 revision。",
      "用 studio_session_reply 把回复和可选 edits 一次回写；冲突时先复核最新页面。不要另外调用 studio_edit 重复写入。完成后继续等待；超时表示暂无消息，按宿主的等待能力续接。会话结束后，未领取留言保留。"
    ].join("\n");
  }
  function copyBox(body, text, name) {
    const box=nodes("textarea");box.readOnly=true;box.value=text;box.rows=4;box.setAttribute("aria-label",name);
    const note=nodes("span","","copy-result");note.setAttribute("role","status");
    const copy=button("复制"+name,async()=>{
      try { await navigator.clipboard.writeText(text);note.textContent="已复制"+name; }
      catch { box.focus();box.select();note.textContent=document.execCommand("copy")?"已复制"+name:"已选中文字，可按 Ctrl+C 复制"; }
    },"outline");
    body.append(box,copy,note);
  }
  let candidates=[],explicitDisconnect=false;
  async function dialog() {
    const id=deck;
    if (!room || !id) return;
    const result=await post("status",{include_recoverable:true});
    if(id!==deck)return;
    update(result,id);
    candidates=result.recoverable||[];
    const parent=openDialog("绑定已有会话");
    const body=nodes("div");body.id="sessionSheet";parent.append(body);
    dialogDeck=id;
    $("dialog").addEventListener("close",()=>{dialogDeck="";},{once:true});
    paintDialog();
  }
  function action(name, handler, cls="outline") {
    const control=button(name,async()=>{
      if(busy)return;
      busy=true;control.disabled=true;
      try{await handler();}finally{busy=false;control.disabled=false;}
    },cls);
    return control;
  }
  function paintDialog() {
    const body=$("sessionSheet");
    if (!body || dialogDeck!==deck)return;
    body.replaceChildren();
    if(link?.state==="bound") {
      body.append(nodes("h3",link.host+(link.label?" · "+link.label:"")),
        nodes("p","本对话框的留言由该聊天领取。聊天正在等待时会直接收到；回合结束后，留言保留在队列中。","minor"));
      if(link.thread)body.append(nodes("p","线程 "+link.thread,"minor"));
      const continuation=nodes("details");continuation.append(nodes("summary","会话已停止等待？"));
      copyBox(continuation,"请在这条已配对的聊天中，使用之前 studio_session_pair 返回的 credential 调用 studio_session_receive。按留言给出的页面和选区处理，用 studio_session_ack 确认收件，用 studio_session_reply 回写。若本聊天已丢失凭据，请告诉我重新配对。","接续提示词");
      body.append(continuation);
      if(link.host==="Codex" && link.thread) {
        body.append(action(link.wakeEnabled?"停用空闲唤醒":"验证并启用 Codex 空闲唤醒",async()=>{
          await post("wake",{link_id:link.id,enabled:!link.wakeEnabled});await refresh();
        }));
        body.append(nodes("p",link.wakeEnabled?"已启用同线程提醒；忙碌时等待，送达以会话确认为准。":"可选。需要同一台机器上的 Codex 共享服务；仅提醒已验证的空闲线程。","minor"));
      }
      body.append(action("断开绑定",async()=>{
        if(!window.confirm("断开该聊天并取消尚未完成的定向留言？"))return;
        explicitDisconnect=true;
        try { await post("disconnect",{link:link.id});code=null;await refresh(); }
        finally { explicitDisconnect=false; }
      }));
    } else {
      if(moved){
        body.append(nodes("p","原绑定已在其他窗口变更。可重新配对，或将后续留言发送到此课件的普通待办。","minor"));
        body.append(action("使用普通待办",()=>{moved=false;renderDock(true);paintDialog();}));
      }
      body.append(nodes("p","将提示词粘贴到想绑定的聊天。该聊天需要接入同一工作区的课页 Studio MCP。","minor"));
      if(link && code?.link===link.id) {
        body.append(nodes("p","配对码 "+code.code+" · 有效至 "+new Date(code.expires*1000).toLocaleTimeString()));
        copyBox(body,pairingText(code),"配对提示词");
      }
      body.append(action(link?"重新生成配对码":"生成配对提示词",async()=>{
        code=await post("issue");await refresh();paintDialog();
      },"primary"));
      if(link)body.append(action("取消配对",async()=>{await post("disconnect",{link:link.id});code=null;await refresh();}));
      if(!link && candidates.length) {
        const group=section(body,"接回此课件的既有会话");
        for(const c of candidates)group.append(action("接回 "+(c.label||c.host),async()=>{
          if(!window.confirm("将此绑定和它的留言接到当前对话框？原窗口将停止接收。"))return;
          await post("recover",{link:c.id});candidates=[];await refresh();
        }));
      }
    }
    const info=nodes("details");info.append(nodes("summary","查看本机 MCP 配置"));
    info.ontoggle=async()=>{
      if(!info.open || info.children.length>1)return;
      try{
        const result=await api("/api/session/config",{});
        const {command,args}=result.mcpServers.classpage;
        copyBox(info,JSON.stringify(result,null,2),"MCP 配置");
        copyBox(info,"[mcp_servers.classpage]\ncommand = "+JSON.stringify(command)+"\nargs = "+JSON.stringify(args),"Codex TOML 配置");
      }
      catch(e){toast(e.message);}
    };
    body.append(info);
  }
  return {enter,send,refresh,pollQuery,update,describe,dialog,labels,
    get marker(){return marker},get history(){return history},get bound(){return link?.state==="bound"},
    get pending(){return link?.state==="pairing"},get ready(){return ready}};
})();
