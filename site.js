"use strict";
const menu = byId("menu");
const toggle = byId("toggle");
function showMenu(open) {
  toggle.setAttribute("aria-expanded", String(open));
  toggle.replaceChildren(icon(open ? "close" : "menu"));
  menu.classList.toggle("open", open);
}
toggle.onclick = () => showMenu(!menu.classList.contains("open"));
document.addEventListener("click", event => {
  if (!event.composedPath().includes(toggle) && menu.classList.contains("open")) showMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.classList.contains("open")) {
    showMenu(false);
    toggle.focus();
  }
});
const sections = [...menu.querySelectorAll("a")];
function currentSection() {
  const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const current = atBottom && location.hash === "#limits" ? sections.at(-1) : sections.filter(a => document.querySelector(a.hash).getBoundingClientRect().top <= 115).pop() || sections[0];
  for (const link of sections) {
    if (link === current) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
currentSection();
window.addEventListener("scroll", currentSection, {passive: true});
window.addEventListener("hashchange", currentSection);
const copy = byId("copy");
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(copy.querySelector("code").textContent);
    copy.querySelector("span").textContent = "已复制";
    copy.querySelector("i").replaceChildren(icon("check"));
    setTimeout(() => {
      copy.querySelector("span").textContent = "复制";
      copy.querySelector("i").replaceChildren(icon("copy"));
    }, 2000);
  } catch {
    window.getSelection().selectAllChildren(copy.querySelector("code"));
    copy.querySelector("span").textContent = "请手动复制";
  }
};
