// Run against a local preview with Playwright and Chrome for Testing.
const {chromium} = require("playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const {unzipSync, strFromU8} = require("../extension/fflate.min.js");

const base = "http://127.0.0.1:18762";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "1rpa-test-"));
const {version} = require("../extension/manifest.json");
const release = `releases/1RPA-v${version}.zip`;
const csv = "归档清单.csv";

async function download(page, selector) {
  const pending = page.waitForEvent("download");
  await page.click(selector);
  return fs.readFileSync(await (await pending).path());
}

async function archive(page, expected, selector = "#pack") {
  const files = unzipSync(await download(page, selector));
  const rows = strFromU8(files[csv]).trim().split("\r\n").slice(1);
  assert.equal(rows.length, expected);
  const success = rows.filter(row => row.endsWith('"已归档"'));
  assert.equal(Object.keys(files).length, success.length + 1);
  for (const row of success) {
    const [, original, name] = row.match(/,"(\d+\.\w+)","([^"]+)","已归档"$/);
    assert.deepEqual(Buffer.from(files[name]), fs.readFileSync(path.join("samples", original)));
  }
  return {rows, files};
}

async function checkFooter(page) {
  const company = page.locator(".footer-company");
  assert.equal((await company.textContent()).trim(), "知启未来科技旗下产品");
  assert.equal(await company.getAttribute("href"), "https://www.zqwl.com.cn/");
  assert(await company.locator("img").evaluate(img => img.naturalWidth > 0));
  assert(await page.locator(".footer-scene").isVisible());
}

async function test() {
  assert.deepEqual(fs.readFileSync("1RPA.zip"), fs.readFileSync(release));
  execFileSync("unzip", ["-q", release, "-d", dir]);
  for (const name of fs.readdirSync(dir)) {
    assert.deepEqual(fs.readFileSync(path.join(dir, name)), fs.readFileSync(path.join("extension", name)));
  }
  const ctx = await chromium.launchPersistentContext("", {
    channel: "chromium", executablePath: process.env.CHROME_PATH, headless: true,
    args: ["--enable-unsafe-extension-debugging", "--disable-extensions-except=" + dir, "--load-extension=" + dir]
  });
  try {
    ctx.setDefaultTimeout(8000);
    const errors = [];
    ctx.on("page", tab => tab.on("pageerror", error => errors.push(error.message)));
    const page = await ctx.newPage();
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
    await page.goto(base);
    const links = await page.locator('a[download][href$=".zip"]').evaluateAll(nodes => nodes.map(a => a.getAttribute("href")));
    assert.deepEqual(links, [release, release]);
    assert.deepEqual(await download(page, 'a.primary[download]'), fs.readFileSync(release));
    await checkFooter(page);
    const styledPicker = await page.evaluate(() => CSS.supports("appearance", "base-select"));
    if (styledPicker) {
      await page.focus("#first");
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      assert.equal(await page.inputValue("#first"), "1");
      assert((await page.innerText("#rows")).includes("远山文具_采购报价单.pdf"));
      await page.click("#reset");
      assert.equal(await page.innerText("#first selectedcontent"), "采购编号");
      await page.click("#first");
      await page.click('#first option[value="file"]');
      assert.equal(await page.innerText("#first selectedcontent"), "原文件名");
      await page.click("#reset");
    }
    const demo = await archive(page, 6);
    assert(demo.files["远山文具/PO-2601_采购报价单.pdf"]);
    await page.uncheck("#rows input");
    await page.click("#tree-view");
    assert.equal(await page.locator("#directory .tiny-folder").count(), 3);
    assert(!(await page.innerText("#directory")).includes("PO-2601"));
    await page.selectOption("#folder", "");
    assert.equal(await page.locator("#directory .tiny-folder").count(), 0);
    const subset = await archive(page, 5);
    assert(subset.files["PO-2602_订购明细.csv"]);
    await page.click("#reset");
    assert((await page.innerText("#directory")).includes("PO-2601"));
    await page.click("#list-view");
    assert.equal(await page.locator("#rows input:checked").count(), 5);
    for (const width of [320, 375, 390, 540, 730, 731, 768, 786, 980, 981, 1024, 1360, 1440]) {
      await page.setViewportSize({width, height: 850});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow at " + width);
    }
    await page.setViewportSize({width: 390, height: 840});
    if (styledPicker) {
      await page.click("#second");
      await page.waitForSelector("#second:open");
      const item = await page.locator("#second option:checked").boundingBox();
      assert(item.x >= 0 && item.x + item.width <= 390);
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Escape");
      assert.equal(await page.inputValue("#second"), "text");
    }
    await page.click("#toggle");
    assert(await page.isVisible("#menu"));
    await page.keyboard.press("Escape");
    assert(!(await page.isVisible("#menu")));
    const box = await page.locator("#rows input").first().boundingBox();
    const fileIcon = await page.locator("#rows .badge").first().boundingBox();
    assert(box.x + box.width < fileIcon.x);
    await page.goto(pathToFileURL(path.resolve("index.html")).href);
    await page.selectOption("#first", "1");
    await page.selectOption("#second", "");
    await page.selectOption("#folder", "");
    assert((await archive(page, 6)).files["远山文具 (2).pdf"]);

    await page.goto(base + "/sample.html");
    const protocol = await ctx.browser().newBrowserCDPSession();
    const {targetInfos} = await protocol.send("Target.getTargets", {filter: [{type: "tab"}]});
    const targetId = targetInfos.find(t => t.url === page.url()).targetId;
    const created = ctx.waitForEvent("page");
    await protocol.send("Extensions.triggerAction", {id: new URL(worker.url()).hostname, targetId});
    const ext = await created;
    await ext.waitForLoadState("load");
    await checkFooter(ext);
    assert.equal(await ext.locator(".footer-company").getAttribute("target"), "_blank");
    const first = await archive(ext, 6);
    assert(first.rows[5].includes("没有识别到附件直链"));
    assert.deepEqual(Object.keys(first.files), Object.keys(demo.files));
    const rule = await download(ext, "#save-rule");
    assert(!/远山文具|PO-2601|127\.0\.0\.1|8001\.pdf/.test(rule.toString()));
    await ext.selectOption("#first", "text");
    const upload = buffer => ext.locator("#rule-file").setInputFiles({name: "rule.json", mimeType: "application/json", buffer});
    await upload(Buffer.from(rule.toString().replace("供应商", "客户")));
    await ext.getByText(/不匹配/).waitFor();
    assert.equal(await ext.inputValue("#first"), "text");
    await upload(rule);
    await ext.getByText(/已应用规则/).waitFor();
    assert.equal(await ext.inputValue("#first"), "0");

    await page.evaluate(() => {
      document.querySelector("tbody").insertAdjacentHTML("beforeend", `
        <tr><td>PO-2601</td><td>远山文具</td><td><a href="samples/8001.pdf">采购报价单</a></td></tr>
        <tr><td>=1+2</td><td>..</td><td><a href="missing.pdf">文件</a></td></tr>
        <tr><td>其他</td><td>其他</td><td><a href="https://example.com/file.pdf">文件</a></td></tr>`);
    });
    await ext.click("#rescan");
    const fault = await archive(ext, 9);
    assert(fault.files["远山文具/PO-2601_采购报价单 (2).pdf"]);
    assert(fault.rows[7].includes("HTTP 404") && fault.rows[7].includes("'=1+2"));
    assert(fault.rows[8].includes("跨站"));
    const retry = await archive(ext, 3, "#retry");
    assert.deepEqual(Object.keys(retry.files), [csv]);
    assert(retry.rows[1].includes("HTTP 404"));
    await page.evaluate(() => {
      document.body.innerHTML = '<p><a href="samples/8001.pdf">4.</a><a href="samples/8003.pdf">申报指南.pdf</a></p>';
    });
    await ext.click("#rescan");
    await ext.getByText("序号另有链接，请核查").waitFor();
    assert.equal(await ext.locator("tbody input:checked").count(), 1);
    const split = await archive(ext, 2);
    assert(split.files["4.申报指南.pdf"]);
    assert(split.rows[0].includes("序号另有链接，请核查"));
    if (styledPicker) {
      await page.evaluate(() => {
        const title = "很长的业务字段名称".repeat(5);
        document.body.insertAdjacentHTML("afterbegin",
          '<table><caption>单据</caption><tr><th>' + title + '</th><th>附件</th></tr>' +
          '<tr><td>123</td><td><a href="samples/8002.csv">明细</a></td></tr></table>');
      });
      await ext.click("#rescan");
      await ext.waitForSelector("#group");
      await ext.setViewportSize({width: 390, height: 810});
      assert(await ext.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await ext.click("#group");
      await ext.click('#group option[value="1"]');
      assert.equal(await ext.innerText("#first selectedcontent"), "链接文字");
    }
    assert.deepEqual(errors, []);
    console.log("PASS — website, directory, mobile, offline, extension, rules, archive bytes, failed downloads and retries");
  } finally {
    await ctx.close();
  }
}
test().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, {recursive: true, force: true}));
