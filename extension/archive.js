"use strict";

const work = document.querySelector("#work");
const preview = document.body.classList.contains("homepage");
const tabId = Number(new URLSearchParams(location.search).get("tab"));
const megabyte = 1024 * 1024;
const maxBatch = 80 * megabyte;
const maxFile = 15 * megabyte;
const maxCount = 100;
let pageData;
let group;
let selected;
let busy = false;
let retry = [];
let stopRequested = false;

const byId = id => document.getElementById(id);
function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function sanitize(value) {
  let name = String(value).normalize("NFC").replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "_").trim();
  name = Array.from(name).slice(0, 48).join("").replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) name = "_" + name;
  return name || "未命名";
}

function field(item, key) {
  if (key === "num") return String(item.number).padStart(3, "0");
  if (key === "file") return item.name.replace(/\.[^.]+$/, "");
  if (key === "text") return item.title.replace(/\.[^.]+$/, "");
  return item.values[key] || "";
}

function planNames() {
  const used = new Set(["归档清单.csv"]);
  const folders = new Map();
  const folderNames = new Set(["归档清单.csv"]);
  for (const item of group.items) {
    if (!item.name) {
      item.path = "";
      continue;
    }
    const folderKey = byId("folder").value;
    let prefix = "";
    if (folderKey) {
      const raw = field(item, folderKey);
      if (!folders.has(raw)) {
        const base = sanitize(raw || "未分组");
        let name = base;
        let number = 2;
        while (folderNames.has(name.toLowerCase())) name = base + " (" + number++ + ")";
        folderNames.add(name.toLowerCase());
        folders.set(raw, name);
      }
      prefix = folders.get(raw) + "/";
    }
    const keys = new Set([byId("first").value, byId("second").value]);
    const values = [...keys].filter(Boolean).map(key => field(item, key)).filter(Boolean);
    const base = sanitize(values.join("_") || field(item, "file"));
    const ext = item.name.slice(item.name.lastIndexOf(".")).toLowerCase();
    let path = prefix + base + ext;
    let number = 2;
    while (used.has(path.toLowerCase())) path = prefix + base + " (" + number++ + ")" + ext;
    used.add(path.toLowerCase());
    item.path = path;
  }
}

function manifest(items) {
  const rows = [["来源行", ...group.columns.map(c => c.title), "原文件名", "归档路径", "结果"]];
  for (const item of items) {
    rows.push([item.number, ...group.columns.map(c => item.values[c.key]), item.name, item.path, item.status || item.reason || item.caution]);
  }
  function quote(value) {
    let text = String(value ?? "");
    if (/^[\s\u200B]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\r\n");
}

function download(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = element("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function onSource(func, args = []) {
  const [frame] = await chrome.scripting.executeScript({target: {tabId}, func, args});
  if (!frame?.result) throw new Error("来源页不可用");
  return frame.result;
}

async function getBytes(item, limit) {
  let result;
  if (!preview) {
    result = await onSource(readAttachment, [item.url, pageData.origin, limit]);
  } else if (location.protocol === "file:") {
    result = {data: window.samples[item.name]};
  } else {
    result = await readAttachment(item.url, location.origin, limit);
  }
  if (!result.data) throw new Error(result.error || "附件读取失败");
  const bytes = Uint8Array.from(atob(result.data), char => char.charCodeAt(0));
  const type = item.name.split(".").pop().toLowerCase();
  const signature = new TextDecoder().decode(bytes.subarray(0, 8));
  if (type === "pdf" && !signature.startsWith("%PDF-")) throw new Error("返回内容不是 PDF");
  if (["docx", "xlsx", "pptx", "zip"].includes(type) && !signature.startsWith("PK")) {
    throw new Error("文件格式与扩展名不符");
  }
  return bytes;
}

function fileBadge(filename) {
  const type = filename.split(".").pop().toUpperCase();
  const badge = element("span", type, "badge");
  badge.dataset.type = type;
  return badge;
}

function displayStatus(item) {
  const done = item.status === "已归档";
  const problem = !done && (item.status || item.reason);
  const output = item.output;
  output.className = problem ? "warning" : done ? "success" : "path";
  output.parentNode.classList.toggle("muted-row", !item.reason && !selected.has(item));
  const content = element("span", undefined, "result");
  if (problem) {
    content.append(icon("alert"), element("span", problem));
  } else {
    const parts = item.path.split("/");
    if (done) {
      content.append(icon("check"), element("span", "已归档", "sr"));
    }
    if (parts.length > 1) {
      const folder = element("span", undefined, "prefix");
      folder.append(element("span", undefined, "tiny-folder"), document.createTextNode(parts[0]));
      content.append(folder, element("span", "/", "slash"));
    }
    content.append(element("span", parts.at(-1)));
  }
  output.replaceChildren(content);
}

function renderDirectory() {
  const directory = byId("directory");
  if (directory.hidden) return;
  const folders = new Map();
  const warnings = [];
  const tree = element("ul", undefined, "tree");
  const entry = (parent, glyph, label) => {
    const li = element("li");
    const line = element("div");
    line.append(glyph, element("span", label));
    li.append(line);
    parent.append(li);
    return li;
  };
  for (const item of group.items) {
    if (item.reason || (item.caution && !selected.has(item)) || (item.status && item.status !== "已归档")) {
      warnings.push(item);
      continue;
    }
    if (!selected.has(item)) continue;
    const [first, last] = item.path.split("/");
    if (last && !folders.has(first)) {
      const branch = entry(tree, element("span", undefined, "tiny-folder"), first);
      const list = element("ul");
      branch.append(list);
      folders.set(first, list);
    }
    entry(last ? folders.get(first) : tree, fileBadge(item.name), last || first);
  }
  entry(tree, fileBadge("归档清单.csv"), "归档清单.csv");
  directory.replaceChildren(tree);
  for (const item of warnings) {
    const line = element("div", undefined, "warning");
    line.append(icon("alert"), element("span", "第 " + item.number + " 行 · " + (item.status || item.reason || item.caution)));
    directory.append(line);
  }
}

function setView(tree) {
  byId("directory").hidden = !tree;
  byId("grid").hidden = tree;
  byId("list-view").setAttribute("aria-pressed", String(!tree));
  byId("tree-view").setAttribute("aria-pressed", String(tree));
  renderDirectory();
}

function updateControls() {
  const count = selected.size;
  const available = group.items.filter(item => !item.reason).length;
  byId("all").checked = count > 0 && count === available;
  byId("all").indeterminate = count > 0 && count < available;
  byId("all").disabled = busy || !available;
  byId("pack").disabled = busy || (!count && available > 0) || count > maxCount;
  byId("pack").querySelector("span").textContent = busy ? "正在打包…" : available ? "打包下载 ZIP" : "导出核查清单";
  byId("reset").disabled = busy;
  renderDirectory();
  byId("stop").hidden = !busy;
  byId("retry").hidden = busy || !retry.length;
  byId("retry").textContent = "单独重试 " + retry.length + " 件";
}

function resetReport() {
  retry = [];
  for (const item of group.items) {
    item.status = "";
    displayStatus(item);
  }
  const unavailable = group.items.filter(item => item.reason || (item.caution && !selected.has(item))).length;
  const skipped = group.items.length - unavailable - selected.size;
  const progress = byId("progress");
  progress.replaceChildren(element("span", "已选 "), element("b", selected.size), element("span", " 件"));
  if (skipped) progress.append(element("span", " · " + skipped + " 件未选"));
  if (unavailable) {
    const check = element("span", undefined, "notice");
    check.append(icon("alert"), document.createTextNode(unavailable + " 项需核查"));
    progress.append(check);
  }
  if (selected.size > maxCount) progress.textContent = "单批最多 100 件，请减少选择";
  else progress.append(element("span", "含 CSV 清单", "csv-note"));
  updateControls();
}

async function pack(items) {
  if (busy || !items.length || items.length > maxCount) return;
  busy = true;
  stopRequested = false;
  retry = [];
  const files = Object.create(null);
  let total = 0;
  let success = 0;
  const progress = byId("progress");
  const controls = document.querySelectorAll("#work select, #work input, #rescan, .rule-actions button");
  for (const control of controls) control.disabled = true;
  updateControls();
  try {
    for (const [i, item] of items.entries()) {
      if (stopRequested) {
        item.status = "未执行";
        retry.push(item);
      } else {
        progress.textContent = "正在归档 " + (i + 1) + " / " + items.length;
        try {
          const bytes = await getBytes(item, Math.min(maxFile, maxBatch - total));
          total += bytes.length;
          files[item.path] = bytes;
          item.status = "已归档";
          success++;
        } catch (error) {
          item.status = !preview && /tab|access|frame|permission|来源页/i.test(error.message)
            ? "来源页已失效，请返回原网页重新打开扩展" : error.message;
          retry.push(item);
        }
      }
      displayStatus(item);
    }
    const included = new Set(items);
    const records = group.items.filter(item => included.has(item) || item.reason || (item.caution && !selected.has(item)));
    files["归档清单.csv"] = fflate.strToU8(manifest(records));
    const archive = fflate.zipSync(files, {level: 0});
    download(archive, "application/zip", "1RPA-" + (preview ? "采购样例" : "附件归档") + "-" + Date.now() + ".zip");
    const omitted = group.items.length - records.length;
    progress.textContent = "已打包 " + success + " 件 · " + (records.length - success) + " 项需核查" +
      (omitted ? " · 另有 " + omitted + " 项未纳入本次清单" : "，详见清单");
  } catch {
    progress.textContent = "打包失败，请减少文件数量后重试";
    for (const item of items) {
      item.status = "";
      displayStatus(item);
    }
    retry = items;
  } finally {
    busy = false;
    for (const control of controls) control.disabled = false;
    updateControls();
  }
}

// Keep the select as the form control, including its native keyboard behavior.
function addChoice(select, title, value, glyph, example = "") {
  const option = new Option(title, value);
  if (CSS.supports("appearance", "base-select")) {
    if (!select.firstElementChild) {
      const face = element("button");
      face.type = "button";
      face.append(element("selectedcontent"));
      select.append(face);
    }
    option.replaceChildren(icon(glyph), element("span", title, "choice-name"));
    if (example) {
      const hint = element("span", undefined, "choice-example");
      hint.dataset.example = example;
      hint.setAttribute("aria-hidden", "true");
      option.append(hint);
    }
    const tick = icon("check");
    tick.classList.add("choice-check");
    option.append(tick);
    option.title = example ? title + " · " + example : title;
  }
  select.add(option);
}

function renderGroup(index) {
  group = pageData.groups[index];
  if (!preview) byId("rule-message").textContent = "";
  selected = new Set(group.items.filter(item => !item.reason && !item.caution).slice(0, maxCount));
  const fields = group.columns.map(c => [c.title, String(c.key)]);
  const options = [...fields, ["原文件名", "file"], ["链接文字", "text"], ["行号", "num"]];
  const sample = group.items.find(item => selected.has(item)) || group.items.find(item => item.name);
  for (const id of ["folder", "first", "second"]) {
    const select = byId(id);
    select.options.length = 0;
    if (id !== "first") addChoice(select, id === "folder" ? "不分组" : "不追加", "", "minus");
    for (const [title, key] of id === "folder" ? fields : options) {
      const glyph = {file: "file", text: "link", num: "number"}[key] || "column";
      addChoice(select, title, key, glyph, sample ? field(sample, key) : "");
    }
    select.onchange = () => {
      if (!preview) byId("rule-message").textContent = "";
      planNames();
      resetReport();
    };
  }
  byId("folder").value = fields[1]?.[1] || "";
  byId("first").value = fields[0]?.[1] || "text";
  byId("second").value = fields.length ? "text" : "";
  planNames();
  const columns = group.columns.slice(0, 2);
  const titles = byId("titles");
  titles.replaceChildren();
  const all = element("input");
  all.type = "checkbox";
  all.id = "all";
  all.setAttribute("aria-label", "选择全部可下载附件");
  const checkHeader = element("th");
  checkHeader.append(all, element("span", "全选", "mobile-label"));
  titles.append(checkHeader);
  for (const col of columns) titles.append(element("th", col.title));
  titles.append(element("th", "网页附件"), element("th", "归档路径"));
  const body = byId("rows");
  body.replaceChildren();
  const boxes = new Map();
  for (const item of group.items) {
    const row = body.insertRow();
    const checkCell = row.insertCell();
    if (item.reason) checkCell.append(element("span", undefined, "blank-check"));
    if (!item.reason) {
      const box = element("input");
      box.type = "checkbox";
      box.checked = selected.has(item);
      box.setAttribute("aria-label", "选择第 " + item.number + " 行 " + item.title);
      box.onchange = () => {
        if (box.checked) selected.add(item);
        else selected.delete(item);
        resetReport();
      };
      boxes.set(item, box);
      checkCell.append(box);
    }
    for (const col of columns) {
      const cell = row.insertCell();
      cell.textContent = item.values[col.key] || "—";
      cell.dataset.label = col.title;
    }
    const attachment = row.insertCell();
    attachment.dataset.label = "网页附件";
    if (item.name) {
      const label = element("span", undefined, "file-label");
      label.append(fileBadge(item.name), element("span", item.title));
      attachment.append(label);
      if (item.caution) attachment.append(element("div", item.caution, "warning"));
    } else attachment.textContent = "—";
    item.output = row.insertCell();
    item.output.dataset.label = "归档路径";
  }
  all.onchange = () => {
    selected.clear();
    for (const [item, box] of boxes) {
      box.checked = all.checked;
      if (box.checked) selected.add(item);
    }
    resetReport();
  };
  resetReport();
}

function bindRuleFiles() {
  const ids = ["folder", "first", "second"];
  const message = byId("rule-message");
  const input = byId("rule-file");
  const signature = () => group.columns.map(c => [c.key, c.title]);
  byId("save-rule").onclick = () => {
    const rule = {format: "1rpa/1", columns: signature()};
    for (const id of ids) rule[id] = byId(id).value;
    download(JSON.stringify(rule, null, 2), "application/json", "1RPA-归档规则.json");
    message.textContent = "规则包含列名和命名选项，分享前请检查列名。";
  };
  byId("load-rule").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = "";
    const source = group;
    try {
      if (file.size > 1024 * 1024) throw new Error();
      const rule = JSON.parse(await file.text());
      if (busy || source !== group || !input.isConnected) return;
      if (rule?.format !== "1rpa/1") throw new Error();
      if (JSON.stringify(rule.columns) !== JSON.stringify(signature())) {
        message.textContent = "表格列名或顺序不匹配，已保留原规则。";
        return;
      }
      for (const id of ids) {
        if (![...byId(id).options].some(option => option.value === rule[id])) throw new Error();
      }
      for (const id of ids) byId(id).value = rule[id];
      planNames();
      resetReport();
      message.textContent = "已应用规则，请核对归档路径。";
    } catch {
      message.textContent = "无法读取规则，请选择由 1RPA 导出的 JSON 文件。";
    }
  };
}

function renderWorkspace() {
  work.innerHTML = `
    <aside>
      <div class="section-title"><h2><i data-icon="sliders"></i>归档规则</h2>
        <button id="reset" class="quiet" title="恢复默认规则和选择"><i data-icon="refresh"></i>重置</button>
      </div>
      <div class="rules">
        <label>文件夹分组<span class="field"><i data-icon="folder"></i><select id="folder"></select><i data-icon="down"></i></span></label>
        <label>文件名<span class="field"><i data-icon="edit"></i><select id="first"></select><i data-icon="down"></i></span></label>
        <label>追加字段<span class="field"><i data-icon="plus"></i><select id="second"></select><i data-icon="down"></i></span></label>
      </div>
      <div id="rule-extras"></div>
    </aside>
    <div class="workspace">
      <div class="workhead">
        <h2>归档预览</h2>
        <span class="field source-field" hidden><select id="group" aria-label="来源表格"></select><i data-icon="down"></i></span>
        <div class="switch" role="group" aria-label="预览方式">
          <button id="list-view" aria-pressed="true"><i data-icon="list"></i>列表</button>
          <button id="tree-view" aria-pressed="false"><i data-icon="tree"></i>目录</button>
        </div>
      </div>
      <div id="grid"><table><thead><tr id="titles"></tr></thead><tbody id="rows"></tbody></table></div>
      <div id="directory" hidden></div>
      <div class="run"><span id="progress" role="status"></span>
        <button id="stop" class="secondary" hidden>当前文件后停止</button>
        <button id="retry" class="secondary" hidden></button>
        <button class="primary" id="pack"><i data-icon="download"></i><span></span></button></div>
    </div>`;
  const source = byId("group");
  for (const [i, entry] of pageData.groups.entries()) {
    addChoice(source, entry.title, i, "stack", entry.items.length + " 项");
  }
  source.parentElement.hidden = source.options.length === 1;
  const extras = byId("rule-extras");
  if (preview) {
    work.querySelector(".workhead h2").after(element("span", "采购示例", "demo-label"));
    extras.innerHTML = '<div class="tip"><i data-icon="info"></i><p>试着更换字段，预览会同步更新。示例文件可以直接下载。</p></div>';
  } else {
    extras.innerHTML = '<div class="rule-actions"><button id="load-rule" class="secondary"><i data-icon="upload"></i>导入规则</button>' +
      '<button id="save-rule" class="secondary"><i data-icon="download"></i>导出规则</button>' +
      '<input id="rule-file" type="file" accept=".json" hidden></div><div id="rule-message" role="status"></div>';
    bindRuleFiles();
  }
  drawIcons(work);
  byId("list-view").onclick = () => setView(false);
  byId("tree-view").onclick = () => setView(true);
  byId("reset").onclick = () => renderGroup(Number(source.value));
  source.onchange = () => renderGroup(Number(source.value));
  byId("pack").onclick = () => {
    if (selected.size) pack([...selected]);
    else download(manifest(group.items), "text/csv;charset=utf-8", "1RPA-核查清单.csv");
  };
  byId("retry").onclick = () => pack(retry);
  byId("stop").onclick = () => { stopRequested = true; };
  renderGroup(0);
}

async function scan() {
  byId("rescan").disabled = true;
  work.textContent = "正在读取当前页面…";
  try {
    pageData = await onSource(scanPage);
    byId("site").textContent = pageData.origin;
    if (pageData.groups.length) renderWorkspace();
    else work.textContent = "未发现附件。请展开表格或附件列表后重新扫描。支持 PDF、Office、CSV、TXT、ZIP、JPG、PNG 和 WebP 文件直链。";
  } catch {
    work.textContent = "无法读取来源页。请在普通 HTTP 或 HTTPS 网页点击扩展图标，并保持该标签页打开。";
  } finally {
    byId("rescan").disabled = false;
  }
}

if (preview) {
  if (location.protocol === "file:") byId("sample-link").hidden = true;
  const rows = [
    ["远山文具", "采购报价单", "8001.pdf"],
    ["北辰商贸", "订购明细", "8002.csv"],
    ["清禾印务", "打样确认单", "8003.pdf"],
    ["远山文具", "收货回执", "8004.pdf"],
    ["北辰商贸", "到货明细", "8005.csv"],
    ["清禾印务", "", ""]
  ];
  const items = rows.map(([vendor, title, name], i) => ({
    values: ["PO-260" + (i + 1), vendor], title, name, number: i + 1,
    url: new URL("samples/" + name, location.href).href, reason: name ? "" : "缺少附件链接"
  }));
  pageData = {groups: [{title: "采购附件", columns: [{title: "采购编号", key: 0}, {title: "供应商", key: 1}], items}]};
  renderWorkspace();
} else {
  byId("rescan").onclick = scan;
  scan();
}
