---
name: hcb-ir-editor
description: 用 hcb CLI 读取、校验、编辑并预览 .hcbproj 剧情项目；适合从零建项目、导入 DSL、加章节/场景、修改台词、调整演出、检查资源映射和生成预览图。
---

# hcb-ir-editor

hcb-ir-editor 把 FVP / hcb 剧本保存为 `.hcbproj` 项目。一个项目包含章节、场景和按顺序执行的功能块；每块对应一条脚本原语，块的 `data` 保存参数，CLI 用这些参数生成 DSL 并渲染预览。

先记住两条边界：

- `.hcbproj` 是**编辑器项目**，不是游戏的 `.hcb`，目前不能编译回 `.hcb`。
- CLI 可以建项目、导入 DSL/文本、加章节/场景、改项目设置、改块、校验和渲染；编译后的 `.hcb` / `.chb` 二进制导入仍需要编辑器。

## 工具与入口

宿主已经提供文件读取、文本搜索、命令执行和图片查看工具，这些工具可以直接使用。`hcb` 只负责编辑器语义：读取结构、校验 DSL、原子修改和渲染预览。

命令入口有两处：

- 源码仓库：`node bin/hcb.cjs`
- 安装版：安装目录中的 `hcb.cmd`

下文示例用 `hcb` 代表**你的环境中实际可用的入口**。如果 `hcb` 不在 PATH，直接换成 `node bin/hcb.cjs` 或 `hcb.cmd`，不要假设命令存在。`<project>`、`<sceneId>`、`<blockId>` 是占位符，执行时替换成实际值，不要把尖括号原样复制进 shell。

先运行：

```bash
hcb docs --json
```

返回值给出本机 skill 和 reference 的绝对路径。读取这些文件时使用宿主的 read 工具。

## 先找项目

在工作区里用文件工具找 `**/*.hcbproj`：

- 找到一个：继续。
- 找到多个：问用户要改哪一个，不要自己挑。
- 一个都没有：走下面的“从零开始”。

拿到项目后：

```bash
hcb outline <project.hcbproj> --json
```

重点看 `game.root` 是否存在、`mapping.hasData` / `mapping.stale`、`errors` / `warnings` 和 `revision`。

## 从零开始

新建一个带 `label` 锚点的项目：

```bash
hcb project init <project.hcbproj> --root <gameDir> --mapping <mapping.toml> --json
```

选项：`--title` 章节名，`--scene` 场景名，`--label` 锚点名，`--force` 覆盖已有文件，`--dry-run` 只计算不写盘。

已有 DSL/文本脚本时：

```bash
hcb import <script.txt|-> --out <project.hcbproj> --root <gameDir> --mapping <mapping.toml> --json
```

`import` 支持 `auto` / `utf-8` / `gbk` / `shift_jis` / `utf-16le` 编码，每个 `::label` 分成一个场景。编译后的 `.hcb` / `.chb` 二进制不在这里导入。

加章节/场景：

```bash
hcb chapter add <project> --title "第二章" --json
hcb scene add <project> --chapter <chapterId> --title "S02 新场景" --json
```

两个命令默认都会放一个 `label` 锚点；`--no-label` 才会留空。`apply` 的 `insert` 必须有锚点，空场景插不进第一块。

项目设置和资源目录：

```bash
hcb settings get <project> --json
hcb settings set <project> --set stage.width=1600 --set preview.easing=ease-in --json
hcb project <project> configure --root <gameDir> --mapping <mapping.toml> --json
hcb mapping <project> refresh --json
```

原始归档条目用 `assets scan` 查；映射表格式见 [映射表](references/mapping.md)。完整说明见 [从零开始](references/from-zero.md)。

如果已有 `.hcbproj`，不要手工改 `story`；直接走标准流程。

## 标准流程

```text
1. hcb outline project.hcbproj --json
2. 检查 game.root、mapping 和 mapping.stale
3. hcb scene project.hcbproj --id <sceneId> --data --json
4. 读取目标块前后的内容，确认人物、立绘和演出状态
5. 生成 patch.json
6. hcb apply project.hcbproj --patch patch.json --dry-run --json
7. hcb apply project.hcbproj --patch patch.json --json
8. hcb validate project.hcbproj --json
9. hcb render project.hcbproj --block <blockId> --out preview.png --json
10. 用图片工具查看 preview.png
```

`outline` 返回章节和场景摘要，也返回 revision、错误数、警告数以及资源状态。`scene` 默认只返回 `id`、`type`、`dsl` 和摘要；要修改字段时加 `--data`。

`mapping.stale=true` 表示 `.toml` 已经改过，项目里的映射快照还没有更新。先执行 `mapping refresh`，再使用 `assets` 或 `render`；没有刷新时这些命令仍会用旧表。

## CLI 能做什么

| 能做 | 不能做 |
|---|---|
| `outline` / `scene` / `find` 读取结构 | 导入编译后的 `.hcb` / `.chb` 二进制 |
| `apply` 增删改块、移动、注释 | 把 `.hcbproj` 编译回 `.hcb` |
| `project init` 建项目骨架 | 用鼠标操作编辑器 UI |
| `import` 导入 DSL/文本脚本 | — |
| `chapter add` / `scene add` 加章节/场景 | — |
| `settings get` / `settings set` 改舞台和预览参数 | — |
| `assets scan` 列原始归档条目 | — |
| `project configure` / `mapping refresh` / `mapping check` | — |
| `validate` 校验块和 DSL | — |
| `render` 生成 PNG | — |

`apply` 不能新增章节/场景；用 `chapter add` / `scene add`。`import` 只收文本，二进制 HCB 仍需编辑器。

## 剧情修改

先用 `scene` 找到目标块，并读取它前后的若干块。只看目标块，容易漏掉说话人、立绘表情和背景的变化。修改时始终使用 `blockId`，不要按数组下标猜位置。

`patch` 支持以下操作：

```json
{ "op": "update", "blockId": "b-123", "data": { "text": "新台词", "size": "" } }
{ "op": "insert", "afterId": "b-123", "block": { "type": "wait", "data": { "time": "500" } } }
{ "op": "delete", "blockId": "b-123" }
{ "op": "move", "blockId": "b-123", "afterId": "b-200" }
{ "op": "comment", "blockId": "b-123" }
{ "op": "uncomment", "blockId": "b-123" }
```

`update` 的 `data` 会整体替换原字段对象，不做浅合并。修改台词时要同时保留 `size` 等原有字段；漏写这些字段会让它们丢失。`extra` 不在 `data` 里，`update` 不会改动它。

`insert` 可以用 `afterId` 或 `beforeId` 定位，省略 `block.id` 时 CLI 会自动分配；一次只插一个块，不能带 `children`。多个 `insert` 共用同一个锚点时，后插入的会排在前一个前面；要连续插 A→B，先插 A，再把 B 的锚点指向 A（或给 A 显式 `block.id`，在同一个 patch 里引用它）。新块的字段名先查 [块类型](references/blocks.md)，不要凭记忆猜。`cha` 后面要接 `dia` 时，先插 `cha`，从 `changed` 拿新 ID，再插 `dia`。

一次 patch 可以包含多个操作。上面几行是单个 op，实际 patch 文件要包在 `{"ops": [...]}` 里。CLI 先校验全部操作，任何一项失败都不会写盘。带上 `baseRevision` 可以防止覆盖别人刚做过的修改：

```json
{
  "baseRevision": "sha256:...",
  "ops": []
}
```

## 剧情编辑原则

修改前先读 [编辑剧情的最佳实践](references/story-editing.md)。下面几条最常用：

- `cha` 要紧贴在它标注的 `dia` 前。中间插入背景、立绘或等待块，说话人不会带到下一句台词。
- 连续旁白直接排多个 `dia`，不需要 `cha`。项目里的旁白段落最多有 17 句，旁白和对话靠 `cha` 的出现来区分。
- 一句台词只表达一个意思。项目中的台词长度中位数是 17 个汉字，九成在 34 字以内，超过 60 字的长句只用于独白或特殊段落。
- `dia.text` 不写外层「」。预览会给说话人台词自动加引号，旁白不加。
- 只改表情时，保留 `bs` 原有的站位、缩放和图层字段，或者让这些字段保持为空，让状态从上一块继承。要移动角色、换站位或换分辨率时，再写完整的 `bs` 布局。
- `bs.l = "-10"` 是小头像：`pose` / `cloth` / `face` 选小头像，`pos` / `x` / `y` / `z` / `lyr` 会被编辑器禁用；从 CLI 改时也保持这些字段为空。映射表里没写 `avatar` 时按 `cha/pose/cloth` 自动推导，详见 [映射表](references/mapping.md)。
- 场景开头先写 `label` 和画面、音乐，结尾按需要收掉 BGM、切黑屏或过场图。
- 注释块只保存文本，不执行。要启用其中的指令，使用 `uncomment`；普通说明文字不要执行 `uncomment`。

## 验收

每次修改后都运行：

```bash
hcb validate project.hcbproj --json
hcb render project.hcbproj --block <blockId> --out .hcb-preview/preview.png --json
```

`validate` 检查块 ID、DSL 解析、资源状态和映射状态；`render` 生成 PNG。看到 PNG 之前，不要声称预览已经通过。渲染返回的 `revision` 要和 `apply` 返回的值一致。

如果只看场景末尾，可以用 `--scene`；要检查某个镜头，使用 `--block`。资源本身可以用 `--asset` 单独渲染：

```bash
hcb render project.hcbproj --asset bg:500 --out bg.png --json
hcb render project.hcbproj --asset sprite:3:1:0:12 --out sprite.png --json
```

## 常用命令

```bash
hcb outline <project> --json
hcb scene <project> --id <sceneId> [--data] [--limit 200] [--cursor 0] --json
hcb find <project> [--type dia] [--text 关键词] [--speaker 名字] [--limit 50] --json
hcb project init <project> [--root <gameDir>] [--mapping <mapping.toml>] [--title 章节名] [--scene 场景名] [--label 标签] --json
hcb import <script.txt|-> --out <project> [--root <gameDir>] [--mapping <mapping.toml>] [--encoding auto] --json
hcb chapter add <project> [--title 章节名] [--scene 场景名] [--label 标签] --json
hcb scene add <project> [--chapter <chapterId>] [--title 场景名] [--after <sceneId>] [--label 标签] --json
hcb settings get <project> --json
hcb settings set <project> --set key=value [--set key=value ...] --json
hcb project <project> configure [--root <gameDir>] [--mapping <mapping.toml>] [--dry-run] --json
hcb mapping <project> refresh [--dry-run] --json
hcb mapping <project> check [--assets] --json
hcb assets scan <project> [--kind sprite|bg|cg|ui|audio|voice|all] [--query <text>] --json
hcb assets <project> list --kind bg|cg|sprite [--limit 100] --json
hcb assets <project> inspect <bg:id|cg:name|sprite:cha:pose:cloth> --json
hcb apply <project> --patch <patch.json|-> [--dry-run] --json
hcb validate <project> --json
hcb render <project> --block <blockId> --out preview.png [--width 1280] --json
hcb render <project> --scene <sceneId> --out preview.png [--width 1280] --json
hcb docs --json
```

`assets list` 只返回映射表里已有行的元数据；`assets scan` 才列原始归档条目。需要看资源本身时，用 `render --asset` 生成 PNG，再由宿主查看图片。

## 参考文档

按任务读取：

- [从零开始](references/from-zero.md)
- [块类型与字段](references/blocks.md)
- [映射表](references/mapping.md)
- [编辑剧情的最佳实践](references/story-editing.md)
- [项目结构](references/project-model.md)
- [CLI 与输出](references/cli.md)
- [DSL 与块字段](references/dsl.md)
- [patch 格式](references/patch.md)
- [常用配方](references/recipes.md)

## 边界

- `.hcbproj` 是编辑器项目，不是游戏的 `.hcb`；不要承诺编译回 `.hcb`。
- 不使用 UI 点击或截图坐标修改剧情。编译后的 HCB 导入可以请用户操作一次编辑器。
- 已有项目不直接改 `.hcbproj` 的 `story`；剧情写入使用 `apply`，章节/场景用 `chapter add` / `scene add`。
- CLI 没有 undo。重要项目先用 git 提交或复制一份备份；`apply` 只保证单次写入原子，不保留历史。
- 不把注释块的内容当成已经执行的指令。
- 没看过 `preview.png` 时，不要声称预览通过。
