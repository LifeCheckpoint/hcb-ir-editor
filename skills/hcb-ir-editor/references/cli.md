# CLI 与输出

入口：

```bash
node bin/hcb.cjs --help
```

所有命令支持 `--json`。建议 Agent 始终加 `--json`，stdout 只放一个 JSON 对象。

## outline

```bash
hcb outline project.hcbproj --json
```

返回章节/场景摘要、块数、类型统计、revision、错误/警告计数，以及 `game` / `mapping` 状态：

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

`mapping.stale=true` 表示 `.toml` 已改但项目快照没更新。

## scene

```bash
hcb scene project.hcbproj --id s04 --json
hcb scene project.hcbproj --id s04 --data --json
hcb scene project.hcbproj --id s04 --limit 50 --cursor 50 --json
```

默认不含 `data`，只有 `id/type/dsl/summary`。需要字段时加 `--data`。  
`nextCursor` 为 `null` 表示已经到末尾。

## find

```bash
hcb find project.hcbproj --type dia --text 叶月 --json
hcb find project.hcbproj --speaker 叶月 --limit 20 --json
```

只返回 ID、场景、类型、DSL、摘要。

## project configure

```bash
hcb project project.hcbproj configure --root "D:/game" --json
hcb project project.hcbproj configure --mapping mappings/zhongxiaye.toml --json
hcb project project.hcbproj configure --root "D:/game" --mapping mappings/zhongxiaye.toml --dry-run --json
```

- `--root` 设置 `game.root`
- `--mapping` 读取 TOML，校验后写入项目快照（`name/path/raw/data`）
- 两个参数可以同时给
- 写入是 tmp + rename；`--dry-run` 不写
- 可加 `--base-revision sha256:...` 防覆盖

## mapping refresh

```bash
hcb mapping project.hcbproj refresh --json
hcb mapping project.hcbproj refresh --dry-run --json
```

按项目里已有的 `mapping.path` 重新读取 TOML，更新项目快照。  
用普通文件工具改完 `.toml` 后必须运行一次，否则 `assets` / `render` 仍用旧表。

## mapping check

```bash
hcb mapping project.hcbproj check --json
hcb mapping project.hcbproj check --assets --json
```

校验映射表结构、源文件是否存在、快照是否过期。  
`--assets` 还会扫描 `game.root`，检查映射表引用的资源是否都存在；缺资源时 `ok=false`，并返回 `missing` / `missingCount`。

## assets

```bash
hcb assets project.hcbproj list --kind bg --json
hcb assets project.hcbproj list --kind cg --json
hcb assets project.hcbproj list --kind sprite --json
hcb assets project.hcbproj inspect bg:500 --json
hcb assets project.hcbproj inspect sprite:3:1:0 --json
```

`list` 返回 `id/name/available/width/height/path` 和 `mapping` 摘要；`inspect` 额外返回 HZC offset/pivot。  
只列元数据，不返回图片；需要看图时用 `render --asset`。

## docs

```bash
hcb docs --json
```

返回 skill 和 references 的绝对路径，Agent 用自己的 read 工具读取。


## apply

```bash
hcb apply project.hcbproj --patch patch.json --dry-run --json
hcb apply project.hcbproj --patch patch.json --json
cat patch.json | hcb apply project.hcbproj --patch - --json
```

`--dry-run` 只计算 revision/diff，不写文件。

成功输出：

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

错误输出到 stderr，退出码非零：

```json
{ "ok": false, "code": 5, "message": "baseRevision 和当前项目不一致，请重新读取" }
```

## validate

```bash
hcb validate project.hcbproj --json
```

返回 `ok`、错误/警告计数、`diagnostics`。每个诊断尽量带 `blockId` 和 `sceneId`。  
还会检查 `game-root-missing`、`mapping-missing`、`mapping-file-missing`、`mapping-stale`、`mapping-invalid`；资源缺失用 `mapping check --assets` 单独检查。

## render

```bash
hcb render project.hcbproj --block b-123 --out .hcb-preview/b-123.png --width 1280 --json
hcb render project.hcbproj --scene s04 --out .hcb-preview/s04.png --json
hcb render project.hcbproj --asset bg:500 --out .hcb-preview/bg.png --json
hcb render project.hcbproj --asset cg:CG01 --out .hcb-preview/cg.png --json
hcb render project.hcbproj --asset sprite:3:1:0:12 --out .hcb-preview/sprite.png --json
```

- 隐藏 Electron 窗口渲染，不需要打开应用。
- `--width` 默认 1280，高度按 16:9 计算。
- `--out` 是 PNG 文件路径；stdout 返回 `png`、`width`、`height`、`blockId`、`sceneId`、`revision`。
- `--scene` 渲染该场景最后一个块（场景结束时的画面）；需要精确镜头时用 `--block`。
- `--asset` 直接渲染背景/ CG / 立绘资源，不经过剧情块。
- 渲染会使用项目里的 `game.root` 和 `mapping`；没有资源时也能出图，但内容会缺失。

渲染后用宿主已有的图片查看工具看 PNG，不要假设渲染成功。
