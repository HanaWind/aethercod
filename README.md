<p align="center">
  <img src="src/aethercod/resources/aethercod-mark.svg" width="152" height="152" alt="Aethercod 星标">
</p>

<h1 align="center">Aethercod · 世界观资料库</h1>

<p align="center">
  <img alt="版本 0.1.0" src="https://img.shields.io/badge/version-v0.1.0-3978c6">
  <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-438c35"></a>
  <img alt="Windows 桌面端" src="https://img.shields.io/badge/platform-Windows-4869a5">
</p>

---

Aethercod 把世界观笔记保存在本地的 `.aethercod` 文件中。你可以先写下一个人物，再把故乡、所属组织和经历过的事件连起来。打开人物的局部图谱可以追踪这些关系，切换到时间线可以检查不同人物的经历是否吻合。

项目处于早期开发阶段。欢迎在 [Issues](https://github.com/HanaWind/aethercod/issues) 反馈问题或提出建议。

**使用 Windows 便携版**　将整个压缩包解压到本机文件夹，保留目录结构，运行 `Aethercod.exe`。程序使用 WebView2。若启动时提示无法加载 `Python.Runtime.dll`，请检查解压目录是否被 Windows 归入 Internet 区域。此时 .NET 可能拒绝加载程序集，详见 [Microsoft 的加载说明](https://learn.microsoft.com/zh-cn/dotnet/framework/configure-apps/file-schema/runtime/loadfromremotesources-element)。

## 从第一条设定开始

1. 选择「新建资料库」，填写资料库名和纪年法，例如「泰拉纪元」。作者、说明和保存方式可在设置中修改。
2. 在左侧选择类型并新建词条。点击标题、摘要或正文即可编辑，离开正文编辑框后查看排版。可用 `Ctrl+K` 搜索，用 `Ctrl+D` 切换收藏。
3. 在正文输入 `[[` 或 `@` 查找已有词条。在关联区补充正向和反向关系，例如「任职于」与「成员」，从两端都能查到对方。
4. 为事件填写年份、年月或完整日期。打开全库时间线查看先后顺序，或从词条工具栏打开局部图谱。

**保存状态**　顶栏资料库名后的「（已修改）」或「(modified)」表示还有未保存内容。词条支持手动、定时和实时保存，`Ctrl+S` 可立即保存待提交的词条。资料库信息、保存策略、类型和字段使用各自表单的保存按钮。只读模式可浏览和导出。

## Markdown 正文

默认桌面前端支持 CommonMark、GitHub 风格 Markdown（GFM）和下表扩展。正文按原始文本存储，公式与字体可离线显示。

| 内容 | 输入示例 |
| --- | --- |
| 标题、分隔线、引用 | `#` 到 `######` 后接空格和标题，单独一行写 `---`，引用行以 `> ` 开头 |
| 强调 | `**粗体**`、`*斜体*`、`~~删除线~~`、`==高亮==` |
| 列表和任务 | `- 项目`、`1. 步骤`、`- [ ] 待定`、`- [x] 已确认`，缩进可嵌套 |
| 代码 | 用反引号包住行内代码，或用三枚反引号围住多行代码 |
| 表格 | 用竖线分列，在表头下用 `---`、`:---:` 或 `---:` 设置对齐 |
| 脚注 | 在正文写 `[^1]`，另起一段写 `[^1]: 补充说明`，点击编号或回链往返 |
| 数学公式 | 行内写 `$E=mc^2$`，独立公式用两行 `$$` 包围，支持 KaTeX 语法 |
| 词条引用 | `[[王都]]`、`[[UUID]]` 或 `[[UUID\|显示文本]]`，引用可按名称、别名或 UUID 查找 |

例如，记录一条可跳转的航线及其航行时间。

```markdown
## 北海航线

从 [[王都]] 出发，沿河抵达 [[123e4567-e89b-12d3-a456-426614174000|雾港]]。
==冬季停航==，以港口公告为准。[^ice]

| 航段 | 距离 |
| --- | ---: |
| 王都至河口 | 120 km |
| 河口至雾港 | 60 km |

- [x] 记录里程
- [ ] 核对船速

匀速航行的时间为 $t=d/v$。

$$
t = \frac{120 + 60}{15} = 12\ \mathrm{h}
$$

[^ice]: 入冬时间随年份变化。
```

示例中的 UUID 需换成自己资料库里的词条 ID。名称、别名和 UUID 均可生成反向引用。若有同名词条，建议用 UUID 并指定显示文本，改名后也能跳转。代码和公式里的双中括号保留原文。任务框只展示状态，编辑源文即可更改。正文不加载图片、不执行原始 HTML，普通外链也不会让桌面窗口跳离资料库。

## 资料库快捷操作

欢迎页的「最近打开」保留文件名的首尾，省略 `.aethercod` 扩展名。将鼠标停在卡片上约 0.4 秒，或按 Tab 聚焦卡片，即可查看完整库名和路径。按 Esc 关闭提示。

点资料库名称可逐项展开菜单。收起侧栏后，点书本图标会在侧栏外侧展开一列快捷按钮。可用方向键切换选项，Home 和 End 跳到首尾，Esc 返回书本按钮。

在「关联词条」旁点「＋」打开表单。点「×」或按 Esc 可收起表单，在同一词条内再次打开会保留未提交的输入。切换词条前请先保存需要保留的关联。

「设置 → 界面动效」提供总开关，可分别控制按钮悬停与按压、页面与面板、菜单与对话框、背景粒子与欢迎页标题、关系网、时间线和提醒。关闭总开关会保留分项选择。启用系统的减少动态效果后，应用会暂停动效。

右下角最多叠放三条提醒，每条显示 3 秒。新提醒到达时，最早的一条会先退出。关闭提醒动效后，仍会显示提醒。

## 词条、时间线与关系网

- **词条**　内置人物、国家 / 政权、地区 / 地点、机构 / 组织、部分 / 分支、事件、物品、种族、概念 / 魔法九类。可以新增类型或隐藏暂时不用的类型。自定义属性支持文本、数字、布尔值、选项、日期、JSON 和词条引用等。
- **纪年**　年份支持负数和零。以泰拉纪元为例，`-120` 表示泰拉纪元前 120 年，`0` 表示泰拉纪元 0 年。填写月、日时按公历校验。全库时间线可按年份和类型筛选。
- **关系网**　可切换聚类和同心布局，按词条或类型筛选。滚轮围绕指针缩放，拖动空白处平移。单击节点居中，再次单击复原，双击进入局部图谱，右键可打开词条。局部图谱的跳数决定展开几层关系。
- **阅读关系**　缩小时隐藏关系名，连线密集的区域会淡化。放大后，关系名和指向目标词条的箭头逐渐出现。悬停或用键盘聚焦节点可突出直接相连的词条和连线。标签会避开卡片和其他标签，放不下时会省略，可用局部图谱或筛选缩小范围。
- **位置保存**　全库聚类图会记住手动拖动的位置。重新打开时，明显偏离当前聚类范围的节点会回到自动布局，原始记录保留在资料库中。同心布局和局部图谱中的拖动只在当前视图生效。
- **图谱性能**　连线和高亮分层绘制。可见关系达到 256 条时请求高性能 WebGL 2 上下文，实际显卡由系统与 WebView 选择。WebGL 不可用或上下文丢失时使用 Canvas 2D。

## 与 AetherAtlas 交换地图位置

适用于默认桌面前端。在资料库菜单中选择「地图互通」。两个程序使用本地 `.aetherlink` 文件交换快照，可以分开运行。打开文件会先显示差异，资料库的 Markdown 正文、人物关系、日期与地图的几何信息各自由原应用维护。

1. 在 AetherAtlas 的「世界志 → 词条」选择「在 Aethercod 打开」或「提议更新词条」，进入「本地互通」写出请求。首次试用建议在独立测试资料库操作。
2. 在 Aethercod 读取地图请求。已有词条可仅打开，也可保持资料库原值生成回复。对更新提议可以逐项采用名称、摘要。新词条需要确认名称，已删除词条不会被自动复活。只读资料库可以查看已有词条。
3. 选择地点后生成回复，点「写出地图回复」。在 AetherAtlas 读取文件并确认各字段，保存工程。下次在资料库中选中该词条，可从「地图互通 → 在地图中显示」发起反向定位。
4. 离线时保留文件和工程。重复提交同一请求可取回原回复。过期请求或错误的资料库会被拒绝。请只打开来源已核对的互通文件，单个文件不超过 8 MiB。

词条使用 UUID 关联，改名不会断开绑定。首次确认时，程序在当前资料库中建立 `atlas_book`、`atlas_links` 和 `atlas_receipts`，保留工程位置以及最近 1024 份回复。互通记录随完整资料库备份一起迁移，常规 JSON 导出仅包含资料库业务内容。

## 文件与备份

一个资料库对应一个 SQLite 主文件，扩展名为 `.aethercod`。当前数据库结构版本为 v5，旧项目打开时会执行迁移。迁移前建议先备份。程序运行期间，最新数据可能仍在同目录的 WAL 文件中。

- **完整备份**　先保存并关闭资料库再复制文件，也可使用 QWidget 兼容界面中的在线备份功能。
- **交换数据**　在资料库菜单导出 JSON，或按 UUID 合并导入。导入失败时事务回滚。JSON 用于交换业务数据，保留完整项目请使用数据库备份。
- **删除**　默认桌面端确认删除词条后会同时删除其关联，当前没有回收站。批量整理前请保留备份。

## 从源码启动

默认界面由 pywebview 加载本地 React 前端，通过 `BridgeAPI` 读写 SQLite。生产模式不启动 HTTP 服务。开发需要 Python 3.11+、Node.js 20.19+ 或 22.12+ 及 npm。Windows 使用 WebView2。

在项目根目录执行以下 PowerShell 命令。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
npm --prefix frontend ci
npm --prefix frontend run build
python -m aethercod
```

仅运行默认桌面端时，可将 `".[dev]"` 换成 `.`。也可通过 `aethercod`、`aethercod-gui` 或 `python -m aethercod "路径\项目.aethercod"` 启动。安装版注册文件关联后，可直接双击资料库。

### 开发与测试

前端源码位于 `frontend/src/`，构建产物写入 `src/aethercod/frontend_dist/`。修改前端后重新构建，或在一个终端运行 `npm --prefix frontend run dev`，在另一个终端中指定 Vite 打印的本机地址。

```powershell
$env:AETHERCOD_DEV_URL = "http://127.0.0.1:5173"
python -m aethercod
```

`src/aethercod/` 下的 `db.py` 负责数据库迁移，`repositories.py` 和 `services.py` 处理数据与校验，`exchange.py` 和 `atlas_exchange.py` 处理交换文件。默认桌面端的入口为 `ui/webview_app.py`，接口见 `ui/bridge_api.py`。

```powershell
$env:QT_QPA_PLATFORM = "offscreen"
python -m pytest -q
python -m compileall -q src tests
npm --prefix frontend run build
```

演示库测试依赖本机的 `samples/Aethercod_Demo.aethercod`。未附带演示库时，使用 `python -m pytest -q --ignore=tests/test_demo_sample.py` 运行其余测试。

#### 前端回归测试

构建前端后，可用 Playwright CLI 和 Edge 运行 [桌面端交互测试](frontend/tests/desktop-smoke.js)。测试用内存数据模拟桌面接口，覆盖撤销、保存和删除失败、设置表单、闰日、Markdown，以及 400 个节点、800 条关系的悬停、缩放、平移和 WebGL 降级。

在项目根目录启动仅供测试的本机静态服务。

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory src/aethercod/frontend_dist
```

在另一个终端运行以下命令。测试通过时结果会包含 `"passed":true`。结束后可在第一个终端按 `Ctrl+C` 关闭静态服务。

```powershell
npx --yes --package @playwright/cli playwright-cli -s=aether-smoke open http://127.0.0.1:4173/ --browser=msedge
npx --yes --package @playwright/cli playwright-cli -s=aether-smoke run-code --filename=frontend/tests/desktop-smoke.js
npx --yes --package @playwright/cli playwright-cli -s=aether-smoke close
```

#### 兼容界面

需要数据校验、在线备份或关系图 PNG 导出时，可在新终端中运行兼容界面。它需要 PySide6，可通过 `.[legacy-ui]` 或 `.[dev]` 安装。

```powershell
$env:AETHERCOD_UI = "widgets"
python -m aethercod
```

## 许可证与字体

Aethercod 源码采用 [MIT 许可证](LICENSE)。

- 英文界面和西文正文使用 [LINE Seed Sans EN](https://seed.line.me/index_en.html) v1.003，© LY Corporation。五个原版 WOFF2 文件随软件分发，适用 [SIL Open Font License 1.1](frontend/public/OFL-LINE-Seed.txt)。详见 [LINE Seed 仓库](https://github.com/line/seed)。中文沿用系统字体。
- 数学公式使用 [KaTeX](https://katex.org/)，相关资源随前端一起打包，见 [KaTeX 许可证](frontend/public/LICENSE-KaTeX.txt)。
