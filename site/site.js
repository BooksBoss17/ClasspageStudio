"use strict";
const scenes = {
  earth: "互动地球样课，展示大陆轮廓和晨昏线",
  orbit: "行星轨道样课，演示引力与速度方向",
  optics: "光的折射实验，可调整光线的入射方向",
  literature: "宋词赏析样课，探索苏轼与苏辙的人物关系",
};
const switches = [...document.querySelectorAll("[data-scene]")];
switches.forEach((button, index) => {
  button.addEventListener("click", () => {
    const scene = button.dataset.scene;
    const image = document.querySelector("#scene");
    image.src = "assets/" + scene + ".jpg";
    image.alt = scenes[scene];
    document.querySelector("#counter").textContent = String(index + 1).padStart(2, "0") + " / 04";
    for (const item of switches) item.setAttribute("aria-pressed", String(item === button));
  });
});

const release = window.classpageRelease;
if (release) {
  for (const node of document.querySelectorAll("[data-version]")) node.textContent = release.tag;
  document.querySelector("#size").textContent = (release.bytes / 1e6).toFixed(2) + " MB";
  document.querySelector("#installer").href = release.file;
  document.querySelector("#digest").textContent = release.sha256;
  document.querySelector("#release-url").href = release.url;
  const date = document.querySelector("#published");
  date.dateTime = release.date;
  date.textContent = release.date.replaceAll("-", ".");
  document.querySelector("#release-notes").textContent = release.notes;
}
