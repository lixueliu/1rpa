"use strict";

// Runs in the source tab's isolated world. Keep it independent of extension globals.
function scanPage() {
  const supported = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|zip|png|jpe?g|webp)$/i;
  const groups = [];
  const linked = new Set();
  const plain = element => element.innerText.trim().replace(/\s+/g, " ").slice(0, 160);
  function attachment(anchor) {
    if (!anchor.getClientRects().length) return null;
    const href = anchor.getAttribute("href")?.trim();
    if (!href || href.startsWith("#")) return null;
    let url;
    try {
      url = new URL(href, document.baseURI);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    let name = url.pathname.split("/").pop();
    try {
      name = decodeURIComponent(name);
    } catch {
      // Keep the literal name when a URL contains unescaped percent signs.
    }
    let title = plain(anchor);
    const filename = [anchor.download, name, title].find(text => supported.test(text));
    if (!filename) return null;
    // Some notices link a list number and its adjacent title to different files.
    const serial = /^\d{1,3}[.、．]$/;
    const previous = anchor.previousElementSibling;
    const next = anchor.nextElementSibling;
    const isNumber = serial.test(title) && next?.matches("a[href]") && supported.test(plain(next));
    if (previous?.matches("a[href]") && serial.test(plain(previous)) && supported.test(title)) {
      title = plain(previous) + title;
    }
    return {
      name: filename.slice(-180),
      title: title || filename,
      caution: isNumber ? "序号另有链接，请核查" : "",
      url: url.href,
      reason: url.origin === location.origin ? "" : "跨站链接，请手动下载"
    };
  }

  for (const table of document.querySelectorAll("table")) {
    const rows = Array.from(table.rows).filter(row => row.getClientRects().length && !row.closest("tfoot"));
    const header = table.tHead?.rows[table.tHead.rows.length - 1] || rows[0];
    const data = rows.filter(row => !row.closest("thead") && row.querySelector("td"));
    if (!data.length) continue;
    const fileColumns = new Set();
    const entries = data.map((row, index) => {
      const cells = Array.from(row.cells);
      const files = [];
      for (const [column, cell] of cells.entries()) {
        for (const anchor of cell.querySelectorAll("a[href]")) {
          if (anchor.closest("table") !== table) continue;
          linked.add(anchor);
          const file = attachment(anchor);
          if (file) {
            fileColumns.add(column);
            files.push(file);
          }
        }
      }
      return { values: cells.map(plain), files, number: index + 1 };
    });
    if (!fileColumns.size) continue;
    const width = entries.reduce((n, entry) => Math.max(n, entry.values.length), 0);
    const columns = [];
    for (let i = 0; i < width; i++) {
      if (fileColumns.has(i)) continue;
      const label = header?.cells[i];
      columns.push({ key: i, title: label?.tagName === "TH" && plain(label) || "第 " + (i + 1) + " 列" });
    }
    const items = [];
    for (const {values, files, number} of entries) {
      if (!files.length) files.push({name: "", title: "", reason: "没有识别到附件直链"});
      for (const file of files) items.push({values, number, ...file});
    }
    groups.push({title: table.caption && plain(table.caption) || "网页表格 " + (groups.length + 1), columns, items});
  }

  const other = [];
  for (const anchor of document.querySelectorAll("a[href]")) {
    if (linked.has(anchor)) continue;
    const file = attachment(anchor);
    if (file) other.push({values: [], number: other.length + 1, ...file});
  }
  if (other.length) groups.push({title: "页面其他附件", columns: [], items: other});
  return {groups, origin: location.origin};
}

// No redirects or extra hosts. Bound the body even if Content-Length is missing.
async function readAttachment(url, origin, limit) {
  if (location.origin !== origin || new URL(url).origin !== origin) return {error: "来源已改变，请重新扫描"};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(url, {
      credentials: "same-origin", mode: "same-origin", redirect: "error", signal: controller.signal
    });
    if (!response.ok || !response.body) return {error: "下载失败，HTTP " + response.status};
    if (/html|json|xml\b/i.test(response.headers.get("content-type")?.split(";")[0] || "")) {
      return {error: "返回了网页或错误消息，请检查登录状态"};
    }
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        await reader.cancel();
        return {error: "超过单件或本批大小上限"};
      }
      chunks.push(value);
    }
    if (!bytes) return {error: "文件为空"};
    const buffer = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.length;
    }
    if (/^\s*<(?:!doctype\s+html|html|head|body|script|form)\b/i.test(new TextDecoder().decode(buffer.subarray(0, 512)))) {
      return {error: "返回了网页，请检查登录状态"};
    }
    const parts = [];
    for (let start = 0; start < bytes; start += 16384) {
      parts.push(String.fromCharCode(...buffer.subarray(start, start + 16384)));
    }
    return {data: btoa(parts.join(""))};
  } catch {
    return {error: controller.signal.aborted ? "下载超时" : "下载受限、跳转或网络异常"};
  } finally {
    clearTimeout(timer);
  }
}
