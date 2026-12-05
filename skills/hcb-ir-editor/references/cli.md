# CLI 与输出

CLI 的入口是：

```bash
node bin/hcb.cjs --help
# 安装版：hcb.cmd --help
```

下文用 `hcb` 代表入口；不在 PATH 时换成 `node bin/hcb.cjs` 或 `hcb.cmd`。

所有命令都接受 `--json`。Agent 使用时始终加上这个参数，stdout 会输出一个 JSON 对象，方便直接解析。命令失败时退出码非零，错误信息写到 stderr。

## 退出码

| 退出码 | 含义 |
|---:|---|
| 0 | 成功 |
| 2 | 参数用法错误 |
| 3 | 项目结构/文件错误 |
| 4 | patch 或 DSL 错误 |
| 5 | `baseRevision` / `--base-revision` 过期 |
| 6 | 渲染失败 |

`2` 通常是把 `--json` 放错位置或漏了必填参数；先看 stderr 的用法提示。

## 项目读取

### docs

```bash
hcb docs --json
```

返回本机 skill 和 reference 的绝对路径；先读它，不要猜文档位置。

### outline

```bash
hcb outline project.hcbproj --json
```

`outline` 返回章节和场景摘要、块数、类型统计、revision、错误数和警告数。资源状态也在返回值里：

```json
{
  "game": { "root": "D:/game", "exists": true },
  "mapping": {
    "name": "zhongxiaye",
    "path": "D:/project/mappings/zhongxiaye.toml",
    "hasData": true,
    "fileExists": true,
    "stale": false,
    "counts": { "characters": 5, "sprites": 15, "bg": 18, "cg": 16 }
  }
}
```

`mapping.stale=true` 表示 TOML 文件已经改过，项目里的映射快照仍是旧的；先运行 `mapping refresh`。

### scene

```bash
hcb scene project.hcbproj --id s04 --json
hcb scene project.hcbproj --id s04 --data --json
hcb scene project.hcbproj --id s04 --limit 50 --cursor 50 --json
```

默认不返回 `data`，只给 `id`、`type`、`dsl` 和摘要。要读字段时加 `--data`，写 patch 前通常需要它。`nextCursor` 为 `null` 表示已经到末尾。

### find

```bash
hcb find project.hcbproj --type dia --text 叶月 --json
hcb find project.hcbproj --speaker 叶月 --limit 20 --json
```

`find` 只返回 ID、场景、类型、DSL 和摘要，适合先定位再读取具体场景。

## 项目创建

### project init

```bash
hcb project init new.hcbproj --root "D:/game" --mapping mappings/zhongxiaye.toml --json
hcb project init new.hcbproj --title "第一章" --scene "S01 开头" --label start --json
```

生成一章、一场景和一个 `label` 锚点；`settings` 写入编辑器默认值。默认拒绝覆盖已有文件，`--force` 才覆盖；`--dry-run` 只输出结果不落盘。`hcb init <project>` 是 `hcb project init <project>` 的别名。

### import

```bash
hcb import script.txt --out new.hcbproj --root "D:/game" --mapping mappings/zhongxiaye.toml --json
cat script.txt | hcb import - --out new.hcbproj --encoding gbk --json
```

`import` 只收 DSL/文本，按 `::label` 分场景；支持 `auto` / `utf-8` / `gbk` / `shift_jis` / `utf-16le`。无法识别的行会保留为 `custom`；整份脚本没有已知块时拒绝导入。编译后的 `.hcb` / `.chb` 二进制仍需编辑器导入。输出文件默认不覆盖，`--force` 才覆盖。

### chapter / scene add

```bash
hcb chapter add project.hcbproj --title "第二章" --json
hcb scene add project.hcbproj --chapter ch-2 --title "S02 新场景" --json
hcb scene add project.hcbproj --chapter ch-2 --after s-3 --label branch --json
```

两个命令默认都会放一个 `label` 锚点；`--no-label` 才会留空。`scene add` 在只有一个章节时可以省略 `--chapter`。

## 资源配置

```bash
hcb project project.hcbproj configure --root "D:/game" --json
hcb project project.hcbproj configure --mapping mappings/zhongxiaye.toml --json
hcb project project.hcbproj configure --root "D:/game" --mapping mappings/zhongxiaye.toml --dry-run --json
```

`--root` 设置游戏资源目录，`--mapping` 读取 TOML，校验后把内容写入项目快照。两个参数可以同时给出。写入采用临时文件加 rename，`--dry-run` 只计算不落盘，`--base-revision` 可以防止覆盖。

### refresh 和 check

```bash
hcb mapping project.hcbproj refresh --json
hcb mapping project.hcbproj refresh --dry-run --json
```

`refresh` 按项目里已有的 `mapping.path` 重新读取 TOML，更新项目快照。用普通文件工具改完 TOML 后必须运行一次；不运行时，后续命令仍使用旧表。

```bash
hcb mapping project.hcbproj check --json
hcb mapping project.hcbproj check --assets --json
```

不带 `--assets` 时，`check` 校验表结构、源文件是否存在、快照是否过期。加 `--assets` 后还会扫描 `game.root`，确认映射表引用的资源都存在；缺资源时返回 `ok=false`，并给出 `missing` 和 `missingCount`。

## 项目设置

```bash
hcb settings get project.hcbproj --json
hcb settings set project.hcbproj --set stage.width=1600 --set stage.height=900 --json
hcb settings set project.hcbproj --set preview.easing=ease-in --set preview.textDuration=240 --json
```

`--set` 可以重复，点号表示嵌套键；值按 boolean / 数字 / JSON 解析，其他按字符串。写入前用编辑器自己的归一化规则处理，`get` 返回完整设置。`--dry-run` 和 `--base-revision` 同样可用。

## 资源查看

```bash
hcb assets scan project.hcbproj --kind sprite --query CHR_ --limit 50 --json
hcb assets scan project.hcbproj --kind ui --query 0201 --json
hcb assets scan project.hcbproj --kind all --limit 200 --json
```

`scan` 读 `game.root` 的原始归档，不需要映射表。`--kind` 可选 `sprite` / `bg` / `cg` / `ui` / `audio` / `voice` / `all`；返回条目名、归档、宽高、HZC 类型和表情格数。资源多时扫描会慢一些。

```bash
hcb assets project.hcbproj list --kind bg --json
hcb assets project.hcbproj list --kind cg --json
hcb assets project.hcbproj list --kind sprite --json
hcb assets project.hcbproj inspect bg:500 --json
hcb assets project.hcbproj inspect sprite:3:1:0 --json
```

`list` 返回 `id`、`name`、`available`、宽高、路径和映射摘要。`inspect` 额外返回 HZC 的 offset 和 pivot。它们只给元数据，不返回图片；`list` / `inspect` 只列映射表里已有的行，原始归档条目用 `scan`。

## 项目修改

```bash
hcb apply project.hcbproj --patch patch.json --dry-run --json
hcb apply project.hcbproj --patch patch.json --json
cat patch.json | hcb apply project.hcbproj --patch - --json
```

`--dry-run` 只计算 revision 和 diff，不写文件。成功的输出包含 revision、变更的块 ID、diff 和诊断：

```json
{
  "ok": true,
  "dryRun": false,
  "revision": "sha256:...",
  "changed": ["b-123"],
  "diffs": [
    { "op": "update", "blockId": "b-123", "before": "[dia,旧]", "after": "[dia,新]" }
  ],
  "diagnostics": []
}
```

失败时返回 `ok=false` 和错误码，例如 baseRevision 不一致会返回 5。整批 op 中任何一项失败，项目都不会写入。

`apply` 只操作已有场景里的块：`insert` / `update` / `delete` / `move` / `comment` / `uncomment` / `replaceDsl`。它不新增章节或场景；用 `chapter add` / `scene add`，不要手工改 `story`。`insert` 必须有 `afterId` / `beforeId`，空场景没有锚点。新项目或空场景先读 [从零开始](from-zero.md)。

## 校验

```bash
hcb validate project.hcbproj --json
```

`validate` 返回 `ok`、错误数、警告数和 `diagnostics`。每个诊断尽量带 `blockId` 和 `sceneId`。它检查重复块 ID、缺失 DSL、DSL 解析类型、游戏目录、映射文件和映射快照。资源是否齐全由 `mapping check --assets` 单独检查。

## 渲染

```bash
hcb render project.hcbproj --block b-123 --out .hcb-preview/b-123.png --width 1280 --json
hcb render project.hcbproj --scene s04 --out .hcb-preview/s04.png --json
hcb render project.hcbproj --asset bg:500 --out .hcb-preview/bg.png --json
hcb render project.hcbproj --asset cg:CG01 --out .hcb-preview/cg.png --json
hcb render project.hcbproj --asset sprite:3:1:0:12 --out .hcb-preview/sprite.png --json
```

渲染使用隐藏的 Electron 窗口，不需要打开应用。源码仓库需要先安装依赖（含 Electron）；安装版用自带运行时。`--width` 默认是 1280，高度按 16:9 计算。`--scene` 渲染场景最后一个块，也就是场景结束时的画面；要检查某个镜头，用 `--block`。`--asset` 直接渲染背景、CG 或立绘，不经过剧情块。

stdout 返回 `png`、`width`、`height`、`blockId`、`sceneId` 和 `revision`。拿到 PNG 后，用宿主已有的图片工具查看；退出码只说明进程成功，画面仍可能缺少资源，不能只凭退出码判断预览是否正确。

## 常见错误

- baseRevision 不一致：重新执行 `outline` 或 `scene`，再生成 patch。
- update 后 DSL 类型不一致：检查 `data` 的字段名，并回到 `scene --data` 对照。
- insert 的锚点不存在：先确认 `afterId` 或 `beforeId`。
- 注释内容不是指令：不要对普通说明文字执行 `uncomment`。
- 映射表过期：运行 `mapping refresh`，再重试 `assets` 或 `render`。
- `project init` / `import` 输出已存在：换路径，或显式 `--force` 覆盖。
- `import` 报“没有识别到任何块”：确认是 DSL/文本；编译后的 `.hcb` / `.chb` 用编辑器导入。
- `scene add` 没指定章节且项目有多章：加 `--chapter`，或只保留一个章节。
