# PromeRotation 本地化词库 / Localization Catalogs

[简体中文](#简体中文) | [English](#english)

---

## 简体中文

本目录用于维护 **PromeRotation** 宿主的界面本地化词库。欢迎社区提交改进现有译文或新增语言的 Pull Request。

### 目录说明

| 文件 | 说明 | 是否接受翻译 PR 修改 |
| --- | --- | --- |
| `zh-CN.json` | 简体中文原文模板（由宿主源码同步维护） | **否**（仅随宿主发版由维护者更新） |
| `en.json` | 英文词库（已内置于宿主，并供后续在线更新拉取） | **是** |
| `<lang>.json` | 其他社区语言（如 `ja.json`、`zh-TW.json`、`ko.json`、`de.json`、`fr.json`） | **是** |

> [!NOTE]
> **关于新增语言**：
> 请使用标准 BCP-47 语言代码命名文件（例如日语为 `ja.json` 而非 `jp.json`，繁体中文为 `zh-TW.json`，韩语为 `ko.json`），**不要**提交 `custom.json`。
> 新语言合入 `main` 后将作为社区词库持续维护；在宿主正式将其加入内置语言列表前，玩家和译者均可通过下方 `Loc/custom.json` 本地预览槽位完整使用与测试。

### 文件结构与回退规则

- 采用两层 JSON 结构：`{ "<页面名>": { "<键名>": "<译文>" } }`。
- 编码与格式：UTF-8（无 BOM）、LF 换行、2 空格缩进、不允许重复键。
- **只翻译右侧的值**：必须保持第一层「页面名」与第二层「键名」与 `zh-CN.json` 完全一致。
- **自动回退与增量翻译**：
  - `通用` 页面为全局公共词库，各页面查不到时会自动回退至 `通用`。
  - 单个条目缺失时会自动回退到内置 `zh-CN.json` 中文原文，因此**允许分批、增量提交译文**。未翻译的条目请直接省略，**不要**填写空字符串 `""`。

### 翻译规范

1. **严格保留占位符与格式说明符**
   - 原文中的 `{0}`、`{1}`、`{0:D2}`、`{0:F3}`、`{0:0.#}`、`{0:HH:mm:ss.fff}` 等 `.NET CompositeFormat` 占位符必须全部保留，参数编号集合与格式说明符需与 `zh-CN.json` 一致。
   - 允许按目标语序调整占位符位置（例如 `{0} / {1}` 译为 `{1} of {0}`），但不能增删或遗漏任何参数编号。
   - 原文不含占位符的普通文本中，请勿出现未转义的花括号 `{` 或 `}`（如需字面量花括号，请写作 `{{` / `}}`）。
2. **注意 ImGui 界面宽度**
   - 宿主界面基于 ImGui，按钮、页签、侧栏和下拉选项尽量简洁，避免过长导致截断（特别是认证页、设置页和悬浮窗标题）。
3. **术语与专有名词**
   - 建议贴合对应语言 FFXIV 客户端的常用游戏术语。
   - 插件专有缩写与技术名词（如 `ACR`、`QT`、`PTL`、`Pr`、`Dalamud`、`ImGui`、`DirectX 11`、`C#`、`JobId`、`DataId`）保持原样即可。
4. **禁止擅自插入外链**
   - 请勿在译文中添加原文不存在的 URL、推广链接或联系方式；官方邀请链接等由宿主在运行时通过 `{0}` 注入。

### 本地实时预览（无需重启，不覆盖 `en.json`）

PromeRotation 提供独立的本地预览槽位 `Custom (Local)`，方便译者在游戏内直接检查排版和宽度：

1. 打开 PromeRotation 插件配置目录：
   - 国服常见路径：`%APPDATA%\XIVLauncherCN\pluginConfigs\PromeRotation\`
   - 国际服常见路径：`%APPDATA%\XIVLauncher\pluginConfigs\PromeRotation\`
2. 进入其中的 `Loc` 子目录（如不存在则手动新建）。
3. 将你正在编辑的翻译文件复制并重命名为 **`custom.json`**（完整路径：`<PluginConfigDir>/Loc/custom.json`）。
4. 打开 PromeRotation 的认证页或「设置 → 常规 → 语言」下拉框，会自动出现 **`Custom (Local)`** 选项（未放置 `custom.json` 时该选项默认隐藏）。
5. 选中 `Custom (Local)` 即可预览；未翻译的条目会直接回退显示简体中文，方便逐项核对。
6. 每次修改并保存 `custom.json` 后，无需重启游戏或重载插件——在语言下拉框中**再次点击 `Custom (Local)`** 即可即时热重载。
7. 确认无误准备提交 PR 时，请按标准语言代码命名（如 `Loc/en.json`、`Loc/ja.json`），**不要**提交 `Loc/custom.json`。

### 提交 PR 与自动校验

1. Fork 本仓库，新建分支并修改/新增 `Loc/<lang>.json`。
2. （可选）如果本机装有 Node.js 18+，提交前可在仓库根目录执行本地校验：
   ```bash
   node .github/scripts/validate-loc.mjs
   ```
3. 向本仓库 `main` 分支发起 Pull Request。
4. 仅当 PR 涉及 `Loc/**` 时，GitHub Action `Validate Localization` 会自动运行，检查：
   - 文件名是否符合 BCP-47 规范（禁止 `custom.json` 或无效文件名）；
   - UTF-8（无 BOM）、JSON 语法、无重复键、文件大小上限与两层对象结构；
   - 是否误改了 `Loc/zh-CN.json`；
   - 页面名与键名是否全部存在于 `Loc/zh-CN.json` 且值非空；
   - `.NET CompositeFormat` 占位符编号及格式说明符是否与原文一致；
   - 是否凭空新增原文不存在的 URL 或异常控制字符；
   - 并在 Action Summary 中列出各语种的翻译覆盖率。
5. **人工审核边界**：自动校验**仅报告检查结果**（只读权限），绝不会自动合并或自动关闭 PR；所有翻译 PR 均需由维护者人工审阅后合入 `main`。

---

## English

This directory stores the host UI localization catalogs for **PromeRotation**. Community Pull Requests improving existing translations or adding new languages are welcome.

### Directory Overview

| File | Purpose | Accepts translation PRs? |
| --- | --- | --- |
| `zh-CN.json` | Simplified Chinese source template (synced from host source code) | **No** (updated by maintainers on host releases) |
| `en.json` | English catalog (bundled in host and used for online updates) | **Yes** |
| `<lang>.json` | Other community languages (e.g., `ja.json`, `zh-TW.json`, `ko.json`, `de.json`, `fr.json`) | **Yes** |

> [!NOTE]
> **Adding a new language**:
> Name the file using a standard BCP-47 language tag (e.g., `ja.json` for Japanese rather than `jp.json`, `zh-TW.json` for Traditional Chinese, `ko.json` for Korean). **Do not** submit `custom.json`.
> Merged languages are maintained in this repository and can be promoted into the host's built-in language list once coverage matures. Until then, anyone can use and preview them directly via the `Loc/custom.json` local preview slot below.

### File Format & Fallback Behavior

- Two-level JSON object: `{ "<Page>": { "<Key>": "<Translation>" } }`.
- Encoding & formatting: UTF-8 (without BOM), LF line endings, 2-space indentation, no duplicate keys.
- **Translate values only**: Keep all top-level page names and second-level keys identical to `zh-CN.json`.
- **Fallback & partial translations**:
  - The `"通用"` page acts as a shared fallback pool across all pages.
  - Missing entries automatically fall back to the bundled `zh-CN.json` source text, so **partial/incremental PRs are welcome**. Omit untranslated entries instead of leaving empty strings `""`.

### Translation Guidelines

1. **Preserve placeholders and format specifiers**
   - Keep all `.NET CompositeFormat` placeholders (`{0}`, `{1}`, `{0:D2}`, `{0:F3}`, `{0:0.#}`, `{0:HH:mm:ss.fff}`, etc.) with the exact same argument indices and format specifiers as `zh-CN.json`.
   - Reordering placeholders to fit natural grammar (e.g., `{0} / {1}` → `{1} of {0}`) is supported, as long as every argument index is preserved.
   - Do not leave unescaped `{` or `}` in plain strings that have no placeholders in `zh-CN.json` (use `{{` and `}}` for literal braces).
2. **Keep ImGui labels concise**
   - The host UI is rendered with ImGui. Keep buttons, tabs, sidebar entries, and dropdown labels concise to avoid clipping (especially on the authentication screen, settings page, and overlay headers).
3. **FFXIV terminology & technical terms**
   - Follow standard FFXIV client terminology for your target language where applicable.
   - Keep technical/plugin identifiers as-is (`ACR`, `QT`, `PTL`, `Pr`, `Dalamud`, `ImGui`, `DirectX 11`, `C#`, `JobId`, `DataId`).
4. **No unsolicited URLs**
   - Do not add URLs, external links, or contact info that are not present in `zh-CN.json`. Official links (such as the Discord invite) are injected by the host via `{0}`.

### Live Local Preview (`Loc/custom.json`)

You can preview your translation live in-game without overwriting `en.json` or restarting the game:

1. Open your PromeRotation plugin configuration directory:
   - Global XIVLauncher: `%APPDATA%\XIVLauncher\pluginConfigs\PromeRotation\`
   - CN XIVLauncher: `%APPDATA%\XIVLauncherCN\pluginConfigs\PromeRotation\`
2. Open (or create) the `Loc` subfolder inside it.
3. Copy your work-in-progress JSON there and name it **`custom.json`** (`<PluginConfigDir>/Loc/custom.json`).
4. Open the PromeRotation auth screen or **Settings → General → Language**. A **`Custom (Local)`** option will automatically appear in the dropdown (hidden by default when `custom.json` does not exist).
5. Select `Custom (Local)` to preview. Any missing keys fall back directly to Simplified Chinese so untranslated strings are easy to spot.
6. After editing and saving `custom.json`, simply **select `Custom (Local)` again** in the dropdown to hot-reload immediately—no restart required.
7. When opening a PR, name your file with a standard BCP-47 tag (e.g., `Loc/en.json`, `Loc/ja.json`)—never commit `Loc/custom.json`.

### Submitting a PR & Automated Validation

1. Fork this repository, create a branch, and edit or add `Loc/<lang>.json`.
2. (Optional) If you have Node.js 18+ installed, run the validator locally before pushing:
   ```bash
   node .github/scripts/validate-loc.mjs
   ```
3. Open a Pull Request targeting `main`.
4. For PRs touching `Loc/**`, the `Validate Localization` GitHub Action runs automatically and checks:
   - Valid BCP-47 filename (rejecting `custom.json` and common typos like `jp.json`);
   - UTF-8 (no BOM), valid JSON syntax, no duplicate keys, file size limit, and two-level string-map structure;
   - `Loc/zh-CN.json` is not modified by translation PRs;
   - All page names and keys exist in `Loc/zh-CN.json`, with non-empty values;
   - `.NET CompositeFormat` placeholder indices and format specifiers match `zh-CN.json`;
   - No newly injected URLs or invalid control characters;
   - Coverage statistics printed to the GitHub Action Summary.
5. **Human review policy**: The workflow runs with **read-only permissions** and only reports check status. It never auto-merges or auto-closes PRs—every translation PR is reviewed and merged manually by maintainers.
