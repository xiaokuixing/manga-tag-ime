# 漫画标签中文输入助手（Tampermonkey）

仓库：[xiaokuixing/manga-tag-ime](https://github.com/xiaokuixing/manga-tag-ime)

在任意网页的搜索框里输入中文，浮层给出 E-Hentai 标签候选；按 Enter/Tab 或点击后，把刚输入的中文替换成标签。**只填搜索框，不自动提交。**

标签数据直接使用现成的 [EhTagTranslation/Database](https://github.com/EhTagTranslation/Database)（`release` 分支 `db.text.json`），不自行维护翻译。

## 网址安装（推荐）

1. 浏览器安装 Tampermonkey（篡改猴）。
2. 打开 Tampermonkey 管理面板 →「实用工具」→「从 URL 安装」，粘贴下面任一地址并确认安装。
   - jsDelivr（脚本内置的更新地址）：

     ```text
     https://cdn.jsdelivr.net/gh/xiaokuixing/manga-tag-ime@main/dist/manga-tag-ime.user.js
     ```

   - GitHub raw（即时生效，GitHub 可访问时优先用这个）：

     ```text
     https://raw.githubusercontent.com/xiaokuixing/manga-tag-ime/main/dist/manga-tag-ime.user.js
     ```
3. 也可以直接在浏览器打开上面的地址，由 Tampermonkey 弹出安装页。

脚本头已写入 `@updateURL` / `@downloadURL`（均指向 jsDelivr）。以后脚本发布新版时，Tampermonkey 会按更新地址检查，也可以在脚本面板点「检查更新」手动触发。

### 本地安装

不通过网络时，也可以在 Tampermonkey 管理面板点「添加新脚本」，用 [`dist/manga-tag-ime.user.js`](dist/manga-tag-ime.user.js) 的全部内容替换模板并保存；或把文件拖进浏览器窗口由 Tampermonkey 接管（视浏览器而定）。

## 用法

- 在搜索框输入中文（如 `巨乳`），输入法上屏后弹出候选。
- `↑` / `↓` 选择，`Enter` 或 `Tab` 插入，`Esc` 关闭；鼠标点击也可以。
- E-Hentai / ExHentai 下，`Shift+Enter` 或 `Shift+点击` 插入排除标签（前面带 `-`）。
- 插入后只改搜索框并补一个空格，**仍需手动点搜索或再按一次 Enter**。
- 只替换光标前（或当前选中）的那段中文，不影响查询里的其他内容。

### 插入格式

| 站点 | 默认行为 | 示例（输入“巨乳”） |
| --- | --- | --- |
| E-Hentai / ExHentai | 原生精确标签 | `f:"big breasts$"`（两行：女性 / 男性） |
| 常见中文关键词站（禁漫 / 18comic / qy0.ru 类） | 中文规范名 | `巨乳` |
| 其他站点 | 通用英文标签 | 普通标签 `big breasts`；同名男女版见下 |

**同名男女版（通用英文模式）**：同一个英文标签同时存在 `male:` 和 `female:` 两条时（例如 `male:big breasts` 与 `female:big breasts`），输入中文后候选栏会连续显示三条：

| 候选标题 | 英文副标题 | 选中后插入 |
| --- | --- | --- |
| `巨乳` | `big breasts` | `big breasts` |
| `女性巨乳` | `female:big breasts` | `female:big breasts` |
| `男性巨乳` | `male:big breasts` | `male:big breasts` |

默认高亮第一条（不带性别），`↓` 选女性版，`↓↓` 选男性版。只有单版本的标签（如仅女性版的 `milf`）仍然只有一行、插入裸英文。E-Hentai 原生模式和中文规范名模式不展开成三条。

> `male:` / `female:` 是 E-Hentai 的命名空间写法，nhentai、hentaifox 等站未必解析这种前缀。若某站加上前缀后搜不到结果，可在 Tampermonkey 菜单里把该站切到“停用”或“中文规范名”。

`qy0.ru` 及其他中文标签站默认按“中文规范名”处理；其他未收录的中文站可在 Tampermonkey 菜单里把当前域名切到“中文规范名”。

### 站点模式

Tampermonkey 脚本菜单里可对**当前域名**切换：

- 自动模式
- E-Hentai 原生标签
- 通用英文标签
- 中文规范名
- 停用

模式按域名保存在本地；切换只影响当前站，不会影响其他站。

### 更新标签库

脚本内置了一份标签快照，装好即可离线使用。需要更新时，点 Tampermonkey 菜单里的「更新标签库」：

- 依次尝试 GitHub raw 与 jsDelivr 镜像（通过 `GM_xmlhttpRequest`）。
- 校验版本、命名空间和条数后才覆盖本地存储；失败会继续使用旧库。
- 菜单里的「关于与数据来源」可查看当前条数、上游 commit 和更新时间。

内置快照：上游 commit `cc2b6da1376dfae33c0e1fe621084caff2825c01`，45,253 条标签，11 个可搜索命名空间。

> 菜单里的「更新标签库」更新的是**标签数据**，不是脚本代码。脚本代码更新见下一节。

### 更新脚本本身（发布新版）

Tampermonkey 只有在 `@version` 变大时才认为有新版本。发布新版的流程：

```bash
npm version patch --no-git-tag-version   # 例如 0.1.1 -> 0.1.2，只改 package.json / lock
npm run check                            # 类型检查、测试、重新构建 dist、产物冒烟
git add -A
git commit -m "release: v0.1.2"
git push
```

推送后：

- GitHub raw 地址基本即时生效。
- jsDelivr 对 `@main` 分支有缓存，可能要等一段时间才返回新版；急用时用 raw 地址在 Tampermonkey 里重新安装，或在脚本面板点「检查更新」。
- 只改代码而没改 `@version`，Tampermonkey 不会触发更新。

## 能力边界

- **所有站点都能弹出并替换**，但只有 E-Hentai / ExHentai 能保证“替换后语义完全一致”。
- 其他站点的标签体系不同：通用英文模式只是把中文换成规范英文标签，目标站是否识别、结果准不准取决于该站自己。要精确适配某个站，需要单独写站点规则。
- 仅用中文触发；英文查询不会弹浮层（候选中仍会显示英文名）。不支持拼音、繁体转简体和标签简介。
- 只处理顶层页面；通过搜索框启发式识别（`type=search`、`search/搜索/q/query` 等属性、表单 `action`、`role=search`），不常见的自定义搜索组件可能识别不到。
- 若站点自带搜索联想，浮层可能会盖住它；按 `Esc` 或把本站设为“停用”即可。
- 不覆盖站点自己的快捷键逻辑：浮层打开时才会拦截 `↑↓/Enter/Tab/Esc`，关闭后完全不拦截。

## 隐私

- 不收集、不上传任何输入内容。
- 只有手动点「更新标签库」时才请求公开的标签库文件。
- 标签文本用 `textContent` 写入 Shadow DOM，不拼 HTML，不受站点 CSS 干扰。
- 脚本声明 `@match *://*/*` 是为了在任意站点工作；它只在识别为搜索框的输入框里、且输入中文时才响应。

## 开发

```bash
npm install
npm run sync-tags     # 抓上游并生成 src/generated/snapshot.ts（需要能访问 GitHub/jsDelivr）
npm run build         # 生成 dist/manga-tag-ime.user.js
npm test              # 单元 + jsdom 集成测试
npm run smoke         # 用内置快照跑打包产物冒烟
npm run check         # typecheck + test + build + smoke
```

- `npm run sync-tags -- --offline` 使用已缓存的 `data/db.text.json` 重新生成快照。
- 若直接运行 `sync-tags` 时网络不通，也会自动回退到 `data/db.text.json`。
- `tests/fixtures/demo.html` 是本地静态演示页：构建后直接用浏览器打开即可看浮层效果（演示页的 `GM_*` 是空桩，不联网、不保存设置）。
- 标签解压/压缩使用 `fflate` 纯 JS 实现，不依赖 `DecompressionStream`。

主要文件：

```text
src/app.ts                 事件委托、模式、更新、菜单逻辑
src/core/                  数据库、检索排序、格式化、上游校验
src/adapters/sites.ts      站点识别与搜索框启发式
src/ui/popover.ts          Shadow DOM 候选浮层与 toast
src/generated/snapshot.ts  构建生成的标签快照
scripts/sync-tags.mjs      上游拉取与快照生成
scripts/smoke-dist.mjs     产物冒烟测试
dist/manga-tag-ime.user.js 最终脚本
```

## 许可

- 脚本代码：MIT，见 [`LICENSE`](LICENSE)。
- 标签数据：[EhTagTranslation/Database](https://github.com/EhTagTranslation/Database)，CC BY-NC-SA 3.0；再分发时请保留署名、非商业和相同方式共享条款。详见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
