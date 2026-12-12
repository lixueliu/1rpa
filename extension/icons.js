"use strict";
// All line icons share a 24-unit grid and rounded terminals.
const paths = {
  column: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 9h18M9 9v11",
  link: "M10 14l4-4m-6 1-2 2a4 4 0 0 0 5.6 5.6l2-2M16 13l2-2a4 4 0 0 0-5.6-5.6l-2 2",
  number: "M10 4 7 20M17 4l-3 16M5 9h15M4 15h15",
  minus: "M5 12h14",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  upload: "M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  external: "M6 18 18 6M7 6h11v11",
  right: "M4 12h16m-6-6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  up: "M12 20V4m-6 6 6-6 6 6",
  refresh: "M3 4v6h6M3 10a9 9 0 1 1 2 8",
  sliders: "M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m6 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  folder: "M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20",
  file: "M6 3h8l5 5v12q0 1-1 1H6q-1 0-1-1V4q0-1 1-1ZM14 3v5h5M9 12h6m-6 4h5",
  edit: "M4 20h4L21 7l-4-4L4 16Zm10-14 4 4M13 20h8",
  plus: "M5 12h14M12 5v14",
  check: "m5 12 5 5L20 7",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.6M3 12h.6M3 18h.6",
  tree: "M3 3h6v5H3zM6 8v10h7M6 12h7m0-3h8v5h-8zm0 7h8v5h-8z",
  archive: "M3 4h18v5H3zm2 5v11h14V9M10 13h4",
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5Zm-3.5 9.5 2.5 2.6 5-5",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3",
  alert: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 8v5m0 3v.3",
  copy: "M10 9h9q2 0 2 2v8q0 2-2 2h-9q-2 0-2-2v-8q0-2 2-2ZM4 15q-1 0-1-2V5q0-2 2-2h8q2 0 2 2",
  chrome: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 8h9M8.6 14l-5-8.6M15.5 14l-4.6 8",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m5 5 14 14M5 19 19 5",
  stack: "M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
function drawIcons(root) {
  for (const node of root.querySelectorAll("[data-icon]")) node.replaceChildren(icon(node.dataset.icon));
}
drawIcons(document);
