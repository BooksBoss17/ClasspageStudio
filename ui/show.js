"use strict";
(async () => {
  const host = window.chrome.webview;
  const query = new URLSearchParams(location.search);
  const id = query.get("deck");
  const state = await fetch("/api/state/" + encodeURIComponent(id));
  if (!state.ok) throw Error("课件读取失败 (" + state.status + ")");
  const {deck,revision} = await state.json();
  document.title = deck.title + " · 课页放映";
  const dispose = Classpage.play(deck, key => "/asset/" + key,
    document.getElementById("stage"), document.getElementById("controls"), {
      page: Math.max(0, deck.order.indexOf(query.get("slide"))),
      close: () => host.postMessage("exit"),
      inkQuestion: query.has("editor") ? "将笔迹更改保存到课件库吗？" : "将笔迹更改保存到当前课件文件吗？",
      saveInk: async (edits,request) => {
        const response = await fetch("/api/presentation-ink/" + id, {method:"POST",
          headers:{"Content-Type":"application/json"},body:JSON.stringify({base:revision,edits,request})});
        if (!response.ok) throw Error((await response.json()).error || "保存失败");
      },
      fullscreen: () => host.postMessage("fullscreen"),
      nextScreen: query.has("multiscreen") ? () => host.postMessage("next-screen") : undefined,
      feedback: query.has("editor")
        ? (slide, step) => host.postMessage("feedback:" + id + ":" + slide + ":" + step)
        : undefined,
    });
  host.addEventListener("message", ({data}) => { if (data === "request-exit") dispose.requestExit(); });
  host.postMessage("presenter-ready");
  addEventListener("pagehide", dispose, {once:true});
})().catch(error => {
  document.body.textContent = "无法开始放映。" + error.message;
});
