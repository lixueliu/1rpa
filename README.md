# 1RPA ｜ 网页附件归档

2026 年 12 月 12 日 · 本地试用版 0.1.1

**1RPA 的「1」代表用户交给软件的一件重复工作。** 首先解决一个具体问题。资料员每周从网页上收集一批文件，要把系统生成的数字文件名换成业务名称，分目录交接，还要知道哪一行没拿到。用户选择一次规则，后续打开同类页面就能复用。处理结果是一份可以直接交给同事的 ZIP 和一张核查清单。

[打开演示](https://1rpa.com/) · [扩展压缩包](https://1rpa.com/releases/1RPA-v0.1.1.zip) · [采购测试表](https://1rpa.com/sample.html)

## 使用与技术边界

直接打开 `index.html` 即可用采购样例打包。网页不能读取其他已登录标签页，处理实际数据需安装本地扩展。

1. 解压 `1RPA-v0.1.1.zip`，在 Chrome 桌面版打开 `chrome://extensions`，启用开发者模式，选择「加载已解压的扩展程序」，选取含 `manifest.json` 的目录。
2. 在有权访问的 HTTP 或 HTTPS 页面点击 1RPA，保持来源标签页打开。先选表格和命名规则，核对勾选项与路径后下载。多个表格分别处理，翻页后重新扫描。失败可单独重试，重试产生新 ZIP，不会修改旧包。
3. 导出规则得到 JSON，包含可选字段的列名、位置与命名选项，不含行数据或原始 URL。重新导入时检查这些列名和位置，核对预览后再运行。无标准表头时使用列号，无法判断同一位置的业务含义是否改变。

依照 [Chrome activeTab 授权说明](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)，用户点击后扩展用 `activeTab` 和 `scripting` 读取来源页。选中的附件由浏览器使用原站会话逐个请求，不另存账号或 Cookie。表格、压缩包和规则都在本机处理。CSV 包含所选项和需核查项的表格文本，包括预览以外的列，整个压缩包应按业务材料保管。

支持普通 HTML 表格或页面中的同源直链，按 URL、链接文字或 download 属性识别扩展名。单次 100 件，单件 15 MiB，总计 80 MiB。页面图标、正文图片链接也可能被识别，下载前请确认。无法覆盖隐藏在详情页、脚本按钮、嵌套框架、跳转、跨源存储和虚拟滚动中的所有附件。超长字段截断，合并单元格、日期和前导零请人工核查。若页面根本没有可识别链接，无法推断缺件。清单只证明本次扫描和下载结果。

### 本地复现与验收

静态站保留根目录 `CNAME`。运行时无后端，无外部脚本。ZIP 使用 [fflate 0.8.2](https://www.npmjs.com/package/fflate/v/0.8.2)，[MIT 许可证](extension/fflate-LICENSE.txt)随包提供。

```sh
sh package.sh
python3 -m http.server 18762 --bind 127.0.0.1
```

访问 [本地首页](http://127.0.0.1:18762/) 或 [可供扩展扫描的测试表](http://127.0.0.1:18762/sample.html)。修改扩展文件后，更新 `extension/manifest.json` 的版本号并运行 `sh package.sh`。脚本将版本包保存在 `releases/`，同步首页和本说明的下载链接，并用相同内容更新兼容地址 `1RPA.zip`。测试需要 Node.js、Playwright、支持 Extensions.triggerAction 的 Chrome for Testing 和 unzip。在另一个终端执行以下命令，可用环境变量 CHROME_PATH 指向本机 Chrome for Testing。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/smoke.cjs
```

2026 年 12 月 12 日的复测结果如下。外部页面可能变更。

| 场景 | 观察 |
| --- | --- |
| 采购测试表及离线样例 | 5 件归档，1 行无直链，逐件比对文件字节。另测同名不覆盖、跨站、404、失败重试与规则导入。 |
| [河北科技计划申报指南](https://kjt.hebei.gov.cn/www/xwzx15/tzgg35/sttz15/254503/index.html) | 原求助涉及的页面有 21 条 PDF 链接，其中第 4 和 5 项的序号也各自指向不同地址。默认打包 19 份标题链接，另外 2 条保留在清单中供核实。 |
| [深圳政府公开申报通知](https://www.sz.gov.cn/szzt2010/wgkzl/jcgk/jcygk/zdzcjc/content/post_12742067.html) | 归档 4 份 PDF 和 2 份 DOCX。两个公开站点的 ZIP 均通过 CRC 检查，并检查了 PDF 首尾标记和 DOCX 内文目录。 |

公开通知验证了按链接标题归档，采购表格仍是合成样例。未验证企业内网、真实客户登录态、付费意愿或实际节省工时。

### 公开页面与扩展

站点地图只列出产品首页。采购测试表保留访问入口并声明 `noindex`。GitHub Pages 的 `_config.yml` 从站点构建中排除扩展内部页面、后台脚本、清单和开发文件，首页仍需加载 `extension/` 中的共享资源。直接运行 Python 静态服务器不会应用这些排除规则。

`package.sh` 会同步更新下载按钮与结构化数据中的版本包地址。发布后可核对首页的下载链接、`1RPA.zip` 和版本包，并确认 `/sample.html` 可访问、`/extension/archive.html` 返回 404。
