"use strict";
(async () => {
  const host = window.chrome.webview;
  const query = new URLSearchParams(location.search);
  const id = query.get("deck");
  const state = await fetch("/api/state/" + encodeURIComponent(id));
  if (!state.ok) throw Error("课件读取失败 (" + state.status + ")");
  const {deck} = await state.json();
  document.title = deck.title + " · 课页放映";
  const dispose = Classpage.play(deck, key => "/asset/" + key,
    document.getElementById("stage"), document.getElementById("controls"), {
      page: Math.max(0, deck.order.indexOf(query.get("slide"))),
      close: () => host.postMessage("exit"),
      fullscreen: () => host.postMessage("fullscreen"),
      feedback: query.has("editor")
        ? (slide, step) => host.postMessage("feedback:" + id + ":" + slide + ":" + step)
        : undefined,
    });
  addEventListener("pagehide", dispose, {once:true});
})().catch(error => {
  document.body.textContent = "无法开始放映。" + error.message;
});
