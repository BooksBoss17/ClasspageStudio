"use strict";
const get = (id) => document.getElementById(id);
const node = (tag, text = "", className = "") =>
  Object.assign(document.createElement(tag), { textContent: text, className });
let items = [],
  section = "recent",
  busy = false;
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "short",
  day: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function openedLabel(ms) {
  if (ms == null) return "尚无打开记录";
  const date = new Date(ms);
  return (
    (date.toDateString() === new Date().toDateString()
      ? "今天"
      : dateFormat.format(date)) +
    " " +
    timeFormat.format(date)
  );
}

let renderer;
function loadRenderer() {
  if (!renderer) {
    renderer = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/player.js";
      script.onload = resolve;
      script.onerror = () => {
        renderer = null;
        script.remove();
        reject(Error("无法加载封面"));
      };
      document.head.append(script);
    });
  }
  return renderer;
}
const covers = new Map();
function loadCover(target) {
  const key = target.dataset.deck + "/" + target.dataset.revision;
  if (!covers.has(key)) {
    if (covers.size >= 48) covers.delete(covers.keys().next().value);
    const request = api("/api/cover/" + target.dataset.deck).catch((error) => {
      if (covers.get(key) === request) covers.delete(key);
      throw error;
    });
    covers.set(key, request);
  }
  return covers.get(key);
}
const fitCovers = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.firstChild)
      Classpage.fit(target.firstChild, target, target.coverSize);
  }
});
const loadCovers = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      loadCovers.unobserve(target);
      Promise.all([loadCover(target), loadRenderer()])
        .then(([cover]) => {
          if (!target.isConnected) return;
          target.coverSize = { width: cover.width, height: cover.height };
          const canvas = node("div");
          target.replaceChildren(canvas);
          Classpage.mount(
            canvas,
            target.coverSize,
            cover.page,
            (id) => "/asset/" + id,
          );
          Classpage.fit(canvas, target, target.coverSize);
          fitCovers.observe(target);
        })
        .catch(() => {
          if (target.isConnected) target.textContent = "封面暂不可用";
        });
    }
  },
  { rootMargin: "80px" },
);

function card(item) {
  const a = node("a", "", "card");
  a.href = workspaceURL(item.id);
  a.setAttribute("aria-label", "打开课件：" + item.title);
  const preview = node("div", "", "preview");
  preview.setAttribute("aria-hidden", "true");
  const paper = node("div", "", "paper");
  paper.dataset.deck = item.id;
  paper.dataset.revision = item.revision;
  preview.append(paper);
  const title = node("strong", item.title, "card-title");
  title.title = item.title;
  const meta = node("div", "", "metadata");
  meta.append(
    node("span", item.pages + " 页"),
    node("span", "·"),
    node("span", openedLabel(item.opened_ms)),
  );
  a.append(preview, title, meta);
  loadCovers.observe(paper);
  return a;
}
function render() {
  const recent = section === "recent";
  get("heading").textContent = recent ? "最近打开" : "全部课件";
  for (const id of ["recent", "all"]) {
    if (id === section) get(id).setAttribute("aria-current", "page");
    else get(id).removeAttribute("aria-current");
  }
  const query = get("query").value.trim().toLocaleLowerCase();
  const visible = items.filter(
    (item) =>
      (!recent || item.opened_ms != null) &&
      item.title.toLocaleLowerCase().includes(query),
  );
  get("count").textContent = visible.length + " 份";
  loadCovers.disconnect();
  fitCovers.disconnect();
  get("items").replaceChildren(...visible.map(card));
  get("empty").hidden = visible.length > 0;
  if (!visible.length) {
    get("empty").querySelector("h2").textContent = query
      ? "没有匹配的课件"
      : recent
        ? "还没有最近打开的课件"
        : "课件库是空的";
    get("empty").querySelector("p").textContent = query
      ? "试试其他课件名称。"
      : recent
        ? "新建或打开一份课件，下次可以从这里继续。"
        : "点击「新建课件」或「打开文件」开始。";
    get("browseAll").hidden = !!query || !recent || !items.length;
  }
}
function changeSection(next) {
  section = next;
  get("query").value = "";
  render();
}
function changeView(list) {
  get("items").classList.toggle("rows", list);
  get("gridView").setAttribute("aria-pressed", String(!list));
  get("listView").setAttribute("aria-pressed", String(list));
}
async function loadHome() {
  items = await api("/api/home");
  render();
}
function report(error) {
  get("notice").textContent = error.message || String(error);
}
function setBusy(value) {
  busy = value;
  get("newDeck").disabled = get("openFile").disabled = value;
  get("createForm").querySelector("[type=submit]").disabled = value;
}
async function openDocument(action) {
  if (busy) return;
  setBusy(true);
  get("notice").textContent = "正在打开课件…";
  try {
    const { id } = await action();
    location.assign(workspaceURL(id));
  } catch (error) {
    setBusy(false);
    if (get("create").open) get("create").close();
    report(error);
  }
}
get("newDeck").onclick = () => {
  get("newName").value = "";
  get("create").showModal();
  get("newName").focus();
};
get("cancelNew").onclick = () => get("create").close();
get("createForm").onsubmit = (e) => {
  e.preventDefault();
  const title = get("newName").value.trim();
  if (!title) {
    get("newName").focus();
    return;
  }
  openDocument(() => api("/api/create", { title }));
};
get("openFile").onclick = () => get("file").click();
get("file").onchange = () => {
  const file = get("file").files[0];
  get("file").value = "";
  if (file) openDocument(() => openWorkspaceFile(file));
};
get("all").onclick = get("browseAll").onclick = () => changeSection("all");
get("recent").onclick = () => changeSection("recent");
get("query").oninput = render;
get("gridView").onclick = () => changeView(false);
get("listView").onclick = () => changeView(true);
document.addEventListener("keydown", (e) => {
  if (busy || e.isComposing || get("create").open || !(e.ctrlKey || e.metaKey))
    return;
  if (e.key.toLowerCase() === "o") {
    e.preventDefault();
    get("file").click();
  }
});
if (
  new URLSearchParams(location.search).has("desktop") &&
  window.chrome?.webview
) {
  window.chrome.webview.addEventListener("message", ({ data }) => {
    if (data === "flush")
      window.chrome.webview.postMessage(busy ? "save-failed" : "saved");
  });
}
addEventListener("pageshow", (e) => {
  if (e.persisted) {
    setBusy(false);
    get("notice").textContent = "";
    loadHome().catch(report);
  }
});
workspaceLogin().then(loadHome).catch(report);
