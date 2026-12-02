"use strict";
// Each open window selects a room. Its chat credential stays with the paired agent.
const SessionDock = (() => {
  let room, deck = "", marker = "", link = null, history = [], ready = false, retry = null;
  let dialogDeck = "", code = null, busy = false, moved = false;
  const labels = {queued:"等待会话接收", offered:"已交给 MCP，待会话确认", received:"会话已接收", resolved:"已回复", needs_input:"需补充", cancelled:"已取消"};
  const client=crypto.randomUUID().replaceAll("-","");
  function lease(release=false) {
    if(room && deck) return api("/api/session/lease",{deck,room,client,release},{keepalive:release}).catch(()=>{});
  }
  addEventListener("pagehide",()=>lease(true));
  setInterval(()=>lease(),30000);

  function post(action, extra = {}) {
    return api("/api/session/"+action, {deck,room,...extra});
  }
  function update(value, id) {
    if (deck !== id) return;
    const changed = !ready || value.marker !== marker;
    const newlyBound=(!ready || !link?.wakeEnabled || link?.id!==value.link?.id) && value.link?.host==="WorkBuddy" && value.link.wakeEnabled;
    if (link?.state==="bound" && !value.link && !explicitDisconnect) moved=true;
    if (value.link) moved=false;
    marker = value.marker;
    link = value.link;
    if(newlyBound)window.chrome?.webview?.postMessage("workbuddy-delivery-focus");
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
    if(id===deck && room && ready){await refresh();return;}
    lease(true);
    deck=id;marker="";link=null;history=[];code=null;ready=false;retry=null;moved=false;
    room=null;
    try {
      const key="keye-room/"+id;
      const result=await api("/api/session/room",{deck:id,client,previous:sessionStorage.getItem(key)});
      if(id!==deck)return;
      room=result.room;
      sessionStorage.setItem(key,room);
      await refresh();
    } catch(error){ toast(error.message); }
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
    if(workerModel && workerDeck===deck)return command("comment",{context,message},base);
    if (moved) throw Error("此窗口的绑定已变更，请先选择留言接收方式");
    if (link?.state==="pairing") throw Error("配对尚未完成，请先绑定或取消配对");
    if (!link) return command("comment",{context,message,dockRoom:room},base);
    const id=deck;
    const payload={link:link.id,message,base,context};
    if(link.host==="WorkBuddy" && link.wakeEnabled)window.chrome?.webview?.postMessage("workbuddy-delivery-focus");
    const signature=JSON.stringify([id,room,payload]);
    if (retry?.signature!==signature) retry={signature,request:uuid()};
    await post("send",{...payload,request:retry.request});
    if(deck===id) {
      retry=null;
      await refresh().catch(e=>toast(e.message));
    }
    return true;
  }
  function pairingText(value, config) {
    return [
      "把这份可页幻灯片绑定到当前聊天。先检查当前可用工具，已有 studio_session_pair 就直接使用。优先使用 education-knowledge-base，其次使用 classpage。",
      "若缺少工具，请通过本宿主支持的 MCP 配置入口申请连接下面的本机服务，保留已有服务和权限设置，按宿主要求完成信任或刷新。在同一聊天核实工具可用后继续。",
      JSON.stringify(config),
      "调用 studio_session_pair，code 为 "+value.code+"，host 填实际宿主，label 填这条聊天的名称，能确认时填写实际 thread。不要输出返回的 credential。",
      "如果当前宿主提供 keye_enable_delivery，用本聊天的 credential 开启定向投递。绑定后结束回合。有可页通知时才调用 studio_session_receive，timeout 填 0；收到后先 ack，按页、选区和要求修改，用 studio_session_reply 一次提交 edits 和回复。无消息时结束。"
    ].join("\n");
  }
  function configureHost(host) {
    const native=window.chrome?.webview;
    if(!native)throw Error("请在可页桌面版中授权配置");
    const request=crypto.randomUUID().replaceAll("-","");
    return new Promise((resolve,reject)=>{
      const finish=(error)=>{
        clearTimeout(timer);native.removeEventListener("message",receive);
        if(error)reject(Error(error));else resolve();
      };
      const receive=({data})=>{
        if(data?.type==="host-configured" && data.request===request)finish(data.error);
      };
      const timer=setTimeout(()=>finish("宿主配置结果尚未返回，请先检查软件状态"),60000);
      native.addEventListener("message",receive);native.postMessage("configure-host:"+host+":"+request);
    });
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
  let candidates=[],explicitDisconnect=false,tab="agent",config=null,software="dsh",setupMessage="",canConfigure=false;
  async function dialog() {
    const id=deck;
    if (!room || !id) return;
    const [result, setup]=await Promise.all([post("status",{include_recoverable:true}),api("/api/session/config",{details:true})]);
    if(id!==deck)return;
    update(result,id);
    candidates=result.recoverable||[];
    config=setup.config;canConfigure=setup.canConfigure;setupMessage="";
    tab="agent";
    const parent=openDialog("连接模型");
    const tabs=nodes("div","","connection-tabs");
    tabs.setAttribute("role","group");
    tabs.setAttribute("aria-label","连接方式");
    const body=nodes("div");body.id="sessionSheet";
    function select(key) {
      tab=key;
      tabs.style.setProperty("--segment",key==="agent"?0:1);
      for(const el of tabs.children)el.setAttribute("aria-pressed",String(el.dataset.tab===key));
      body.replaceChildren();
      if(key==="agent")paintDialog();
      else configureAgent(body);
    }
    for(const [key,label] of [["agent","连接 Agent 软件"],["api","连接 API"]]){
      const control=button(label,()=>select(key));control.dataset.tab=key;tabs.append(control);
    }
    parent.append(tabs,body);
    dialogDeck=id;select("agent");
    $("dialog").addEventListener("close",()=>{dialogDeck="";},{once:true});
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
    if (!body || dialogDeck!==deck || tab!=="agent")return;
    body.replaceChildren();
    if(link?.state==="bound") {
      body.append(nodes("h3",link.host+(link.label?" · "+link.label:"")),
        nodes("p","本对话框的留言由该聊天领取。关闭可页后保留此连接。投递方式见下方状态。","minor"));
      if(link.thread)body.append(nodes("p","线程 "+link.thread,"minor"));
      if(workerModel && workerDeck===deck){
        body.append(nodes("p","当前留言由 API 模型 "+workerModel+" 处理。","minor"),
          action("改由此会话处理",async()=>{
            await api("/api/agent",{enabled:false});workerModel="";workerDeck="";renderDock(true);paintDialog();
          }));
      }
      const continuation=nodes("details");continuation.append(nodes("summary","在这条会话中取件"));
      copyBox(continuation,"在本聊天使用原 credential 调用 studio_session_receive，timeout 为 0，处理完成后结束本轮。按留言给出的页面和选区处理，用 studio_session_ack 确认收件，用 studio_session_reply 回写。若本聊天已丢失凭据，请告诉我重新配对。","接续提示词");
      body.append(nodes("p",link.wakeEnabled?(link.host==="WorkBuddy"?"已启用窗口投递。保持该聊天打开，输入框空闲后可页会发送通知。":"新留言会通知这条会话"):"此会话使用手动取件，留言会保存在队列中","minor"));
      body.append(continuation);
      if(link.host==="Codex" && link.thread) {
        body.append(action(link.wakeEnabled?"停用空闲唤醒":"验证并启用 Codex 空闲唤醒",async()=>{
          await post("wake",{link_id:link.id,enabled:!link.wakeEnabled});await refresh();
        }));
        body.append(nodes("p",link.wakeEnabled?"已启用同线程提醒；忙碌时等待，送达以会话确认为准。":"可选。需要同一台机器上的 Codex 共享服务；仅提醒已验证的空闲线程。","minor"));
      }
      if(link.host==="WorkBuddy")body.append(action(link.wakeEnabled?"停用窗口投递":"验证并启用窗口投递",async()=>{
        await post("wake",{link_id:link.id,enabled:!link.wakeEnabled});await refresh();
      }));
      body.append(action("断开绑定",async()=>{
        if(!window.confirm("断开该聊天并取消尚未完成的定向留言？"))return;
        explicitDisconnect=true;
        try { await post("disconnect",{link:link.id});code=null;await refresh(); }
        finally { explicitDisconnect=false; }
      }));
    } else {
      if(moved){
        body.append(nodes("p","原绑定已在其他窗口变更。可重新配对，或将后续留言发送到此幻灯片的普通待办。","minor"));
        body.append(action("使用普通待办",()=>{moved=false;renderDock(true);paintDialog();}));
      }
      const host=nodes("select");
      host.setAttribute("aria-label","Agent 软件");
      for(const [id,name] of [["dsh","DeepSeek Harness"],["workbuddy","WorkBuddy"],["codex","Codex"]]){
        const option=nodes("option",name);option.value=id;host.append(option);
      }
      host.value=software;host.onchange=()=>{software=host.value;setupMessage="";paintDialog();};
      body.append(host);
      body.append(nodes("p",setupMessage || (software==="workbuddy"?"把连接指令发到目标聊天。发送留言时可页会短暂切换到已校验的 WorkBuddy 聊天，并在空白输入框中发送提醒。":"把连接指令发给目标聊天。已有可页工具时可直接配对。"),"minor"));
      if(link && code?.link===link.id) {
        body.append(nodes("p","配对码 "+code.code+" · 有效至 "+new Date(code.expires*1000).toLocaleTimeString()));
        copyBox(body,pairingText(code,config),"连接指令");
      }
      body.append(action(link?"重新生成配对码":canConfigure?"授权连接并复制指令":"生成连接指令",async()=>{
        const target=software,id=deck,currentRoom=room;
        if(canConfigure)await configureHost(target);
        if(id!==deck || currentRoom!==room)return;
        code=await post("issue",{notify_host:target==="workbuddy"?"workbuddy":""});
        if(id!==deck || currentRoom!==room)return;
        let copied=false;
        try{await navigator.clipboard.writeText(pairingText(code,config));copied=true;}catch{}
        setupMessage=(copied?"已复制连接指令。":"连接指令已生成。")+(target==="workbuddy"?
          "首次接入请在 WorkBuddy 的「插件 → 我的 → 添加 → 自定义连接器」中信任可页服务，再把指令发到目标聊天。":
          target==="dsh"?"把指令发到目标 DSH 聊天。如未加载新工具，请在空闲时重开 DSH。":"把指令发到目标 Codex 聊天。");
        await refresh();paintDialog();
      },"primary"));
      if(link)body.append(action("取消配对",async()=>{await post("disconnect",{link:link.id});code=null;await refresh();}));
      if(!link && candidates.length) {
        const group=section(body,"接回此幻灯片的既有会话");
        for(const c of candidates)group.append(action("接回 "+(c.label||c.host),async()=>{
          if(!window.confirm("将此绑定和它的留言接到当前对话框？原窗口将停止接收。"))return;
          await post("recover",{link:c.id});candidates=[];await refresh();
        }));
      }
    }
    const info=nodes("details");info.append(nodes("summary","查看本机 MCP 配置"));
    if(candidates.length){
      const group=section(body,"其他已连接会话");
      for(const c of candidates){
        const row=nodes("div");row.append(nodes("span",c.host+" · "+(c.label||"未命名会话")));
        row.append(action("断开",async()=>{
          if(!window.confirm("断开该会话并取消它尚未处理的留言？"))return;
          await api("/api/session/disconnect-saved",{deck,link:c.id});
          candidates=(await post("status",{include_recoverable:true})).recoverable||[];paintDialog();
        }));group.append(row);
      }
    }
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
