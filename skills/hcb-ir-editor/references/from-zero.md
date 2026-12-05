# 从零开始

这份文档给“没有项目、没有背景知识”的 Agent 用。先分清三种东西：

| 东西 | 是什么 | 怎么处理 |
|---|---|---|
| `game.chb` / `*.hcb` / `*.bin` | 游戏自己的脚本和资源归档 | 只读；编译后的 HCB 用编辑器导入 |
| `.hcbproj` | 编辑器项目，保存章节、场景、块和映射快照 | CLI 建/改；剧情用 `apply` |
| `mapping.toml` | 资源编号到归档条目的表 | 文件工具改；CLI `mapping refresh` |

`.hcbproj` 不是游戏的 `.hcb`，也不能编译回 `.hcb`。交付物是编辑器项目、预览图；需要 DSL 文本时由编辑器导出。不要把它当成可直接运行的补丁。

## 术语

| 词 | 意思 |
|---|---|
| FVP | 这套游戏使用的引擎；`.hcb` 是它的脚本格式 |
| HCB | 游戏脚本；编辑器通过导入生成 `.hcbproj` |
| 原语 / 块 | 一条脚本命令，例如 `[bg,500]`、`[dia,台词]` |
| 章节 / 场景 | 项目里的两层容器；场景是一串按顺序执行的块 |
| DSL | 编辑器生成和解析的文本格式，一行一条原语 |
| `cha` / `dia` | 说话人 / 台词；`cha` 紧贴下一句 `dia` |
| `bs` | 立绘；`bg` 背景；`cg` 事件图 |
| `label` | 跳转标签；场景开头常用 |
| `game.root` | 游戏资源目录；`assets`、`render` 从这里找图 |
| 映射表 | 编号 → 归档条目名；没有它预览会缺图 |
| revision | 项目文件内容的 sha256；防止覆盖别人的修改 |
| patch | 一组块操作的 JSON，交给 `apply` |

## 1. 先确认入口

源码仓库：

```bash
node bin/hcb.cjs --help
```

安装版：安装目录里的 `hcb.cmd`。下文用 `hcb` 代表你的入口；如果 `hcb` 不在 PATH，就替换成上面实际可用的命令。`<project>`、`<sceneId>`、`<blockId>` 是占位符，执行时不要原样复制尖括号。

```bash
hcb docs --json
```

返回本机 skill 和 reference 的绝对路径；用宿主的 read 工具读，不要凭记忆猜路径。

## 2. 先找项目

在工作区里用文件工具找 `**/*.hcbproj`：

- 找到一个：继续。
- 找到多个：问用户要改哪一个，不要自己挑。
- 一个都没有：走第 3 节。

拿到项目后先跑：

```bash
hcb outline <project> --json
```

看四件事：

- `game.root` 是否存在；
- `mapping.hasData` / `mapping.stale`；
- `errors` / `warnings`；
- `revision`。

如果 `game.root` 为空：找包含 `graph_bs.bin`、`graph_bs/`、`graph_bg.bin` 或 `game.chb` 的目录；不确定就问用户，不要猜一个看起来像的目录。

## 3. 从零建项目

### 3.1 用 CLI 建骨架

```bash
hcb project init <project.hcbproj> --root <gameDir> --mapping <mapping.toml> --title "第一章" --scene "S01 开头" --json
```

会生成：

- 一章、一场景；
- 一个 `label` 块，默认 `start`；
- 完整默认 `settings`（1280×720 等）；
- 如果给了 `--root` / `--mapping`，同时写入资源目录和映射快照。

`hcb init <project>` 是 `hcb project init <project>` 的别名，选项相同。

常用选项：

- `--title` 章节名，`--scene` 场景名，`--label` 锚点名；
- `--force` 覆盖已有文件（默认拒绝覆盖）；
- `--dry-run` 只计算，不写盘。

### 3.2 如果命令不存在

只有旧版 CLI 没有 `project init` 时，才手工写一个最小骨架。`blocks` 里必须先放 `label`：`apply` 的 `insert` 必须有锚点，空场景插不进第一块。

```json
{
  "format": "hcb-ir/project",
  "version": 2,
  "game": { "root": "D:/game" },
  "settings": {},
  "story": {
    "chapters": [
      {
        "id": "ch-1",
        "title": "第一章",
        "scenes": [
          {
            "id": "s-1",
            "title": "S01 开头",
            "blocks": [
              { "id": "b-1", "type": "label", "data": { "name": "start" } }
            ]
          }
        ]
      }
    ]
  },
  "bindings": [],
  "ui": {}
}
```

`settings: {}` 会用默认舞台；这是初始化动作，不是日常改剧情。已有项目不要用这种方式改 `story`。

### 3.3 配置资源

```bash
hcb project <project> configure --root "D:/game" --json
hcb project <project> configure --mapping "D:/project/mappings/zhongxiaye.toml" --json
hcb mapping <project> refresh --json
hcb mapping <project> check --assets --json
```

`--root` / `--mapping` 的路径按当前 shell 目录解析；不确定时用绝对路径。

没有映射表时，项目仍能编辑和校验，但资源编号只能按数字兜底，预览会缺图。映射表怎么建见 [映射表](mapping.md)。

如果暂时没有游戏目录，`game.root` 可以留空，先写纯文本；`validate` 会给缺映射/资源警告，`render` 只有文字和占位色块。补上目录和表后再 `configure` / `refresh`。

### 3.4 从已有项目复制

如果同游戏/同团队已经有 `.hcbproj`，复制一份再改 `story.chapters` 的标题和空场景，通常比从空 JSON 写更稳。复制后同样用 `validate` 确认 revision 和引用都正常。这是新项目的初始化；已有项目的剧情不要这样改。

## 4. 已有脚本怎么进来

### 4.1 CLI 导入 DSL/文本

```bash
hcb import <script.txt|-> --out <project.hcbproj> --root <gameDir> --mapping <mapping.toml> --json
```

- `-` 表示从 stdin 读；
- 每个 `::label` 分成一个场景；没有 label 的脚本作为一个场景；
- 默认自动识别 UTF-8 / GBK / Shift-JIS / UTF-16，可用 `--encoding` 指定；
- 无法识别的行会保留成 `custom`，返回的 `stats` / `warnings` 会说明；如果整份脚本没有识别出任何已知块，会拒绝导入，避免把二进制误当文本；
- 输出文件默认不覆盖，`--force` 才覆盖。

### 4.2 编译后的 `.hcb`

`import` 只收 DSL/文本。编译后的 `.hcb` / `.chb` 二进制仍需要：

- 请用户用编辑器的「导入脚本」生成 `.hcbproj` 并保存；
- 或者让用户直接给一个 `.hcbproj`。

导入后回到 CLI：

```bash
hcb outline <project> --json
hcb scene <project> --id <sceneId> --data --json
```

## 5. 第一个场景

`project init` 已经放了 `b-1 / label`。可以一次把画面和音乐排好；每个新块显式写 `id`，后一个用前一个的 ID 作为锚点：

```json
{
  "ops": [
    { "op": "insert", "afterId": "b-1", "block": { "id": "b-msg", "type": "msg", "data": { "mode": "normal" } } },
    { "op": "insert", "afterId": "b-msg", "block": { "id": "b-bg", "type": "bg", "data": { "id": "500" } } },
    { "op": "insert", "afterId": "b-bg", "block": { "id": "b-bgm", "type": "bgm", "data": { "no": "1" } } }
  ]
}
```

```bash
hcb apply <project> --patch patch.json --dry-run --json
hcb apply <project> --patch patch.json --json
```

如果不想指定 ID，就一次只插一个块，用上一次返回的 `changed[0]` 作为下一次的锚点。

接下来写 `cha` + `dia`：

1. 在最后一块（示例里的 `b-bgm`）后插 `cha`，从返回的 `changed[0]` 拿到新 ID；
2. 用这个新 ID 作为 `afterId` 插 `dia`。

下面的 `{ "op": ... }` 是单个 op；实际 patch 文件要包在 `{"ops": [...]}` 里。

```json
{
  "ops": [
    {
      "op": "insert",
      "afterId": "b-bgm",
      "block": { "type": "cha", "data": { "name": "春", "show": "春", "voice": "" } }
    }
  ]
}
```

拿到新的 `cha` ID 后：

```json
{
  "ops": [
    {
      "op": "insert",
      "afterId": "<新的 cha id>",
      "block": { "type": "dia", "data": { "text": "第一句台词。" } }
    }
  ]
}
```

中间不要插背景、立绘或等待块，否则说话人会丢。一个可用的最小顺序：

```text
label → msg → bg → bgm → cha → dia → bsfade → black → end
```

更多块字段见 [块类型](blocks.md)，剧情习惯见 [编辑剧情的最佳实践](story-editing.md)。

## 6. 加章节 / 加场景

```bash
hcb chapter add <project> --title "第二章" --json
hcb scene add <project> --chapter <chapterId> --title "S02 新场景" --json
```

- `chapter add` 默认建一章并带一个场景 + `label`；
- `scene add` 在指定章节里加场景；只有一个章节时可省略 `--chapter`；
- `--after` 指定插在哪个场景后面；
- `--no-label` 才会留空场景；留空后 `apply` 插不进第一块；
- `--dry-run` 只看结果，不写盘。

不要再手工改 `story.chapters`。

## 7. 项目设置

```bash
hcb settings get <project> --json
hcb settings set <project> --set stage.width=1600 --set stage.height=900 --json
hcb settings set <project> --set preview.easing=ease-in --set preview.textDuration=240 --json
```

- `--set` 可以重复；点号表示嵌套键；
- 值会按 boolean / 数字 / JSON 解析，其他按字符串；
- 写入前用编辑器自己的规则归一化；`get` 返回归一化后的完整设置。

## 8. 查原始资源

`assets list` 只列映射表里已有的行；建映射表时用 `assets scan` 看原始归档：

```bash
hcb assets scan <project> --kind sprite --query CHR_ --limit 50 --json
hcb assets scan <project> --kind ui --query 0201 --json
hcb assets scan <project> --kind all --limit 200 --json
```

`--kind` 可选 `sprite` / `bg` / `cg` / `ui` / `audio` / `voice` / `all`。返回条目名、归档、宽高、HZC 类型和表情格数。扫描会读整个游戏目录，资源多时可能较慢。

## 9. 工作循环

```text
outline → scene --data → 读目标块前后 → patch → apply --dry-run → apply
→ validate → render --block/--scene → 看图
```

- 只读目标块容易漏说话人、立绘和背景状态；至少看前后几块。
- `scene` 默认不返回 `data`，写 patch 前加 `--data`。
- `update` 会整体替换 `data`，原有 `size` 等字段要一起写回。
- 每次写完都 `validate`；没有看过 PNG 不要声称预览通过。
- 大场景用 `--limit/--cursor` 分页，不要一次拉整章。

## 10. 验收和交付

```bash
hcb validate <project> --json
hcb render <project> --block <blockId> --out .hcb-preview/block.png --json
hcb render <project> --scene <sceneId> --out .hcb-preview/scene.png --json
```

- `validate` 返回 `ok=true`，错误数为 0；
- `mapping.stale=false`；
- `render` 返回的 `revision` 和 `apply` 一致；
- PNG 里人物、背景、对话框、小头像和声音标记符合预期；
- 交付时说明改了哪些场景/块、用的 revision，以及哪些资源仍然缺失。

## 11. 常见坑

- **`hcb` 不在 PATH**：用 `node bin/hcb.cjs` 或 `hcb.cmd`，不要假设命令存在。
- **空场景插不进第一块**：先放 `label` 锚点；`project init` / `chapter add` / `scene add` 默认会放。
- **`update` 丢字段**：`data` 是整体替换，不是浅合并。
- **`cha` 和 `dia` 分开两次**：第一次返回的新 ID 要接着用。
- **映射表过期**：改 TOML 后 `mapping refresh`。
- **没有映射表**：预览缺图不是渲染坏了，先补表。
- **CLI 没有 undo**：`apply` 是原子写，但不保留历史。项目在 git 里就先提交；不在就复制一份 `.bak`。撤销只能在编辑器里或从备份恢复。
- **路径含空格/中文**：加引号；尽量用绝对路径。
- **CLI 不能编译回 `.hcb`**：不要承诺“改完就是游戏补丁”。
- **不要用 UI 鼠标改剧情**：编译后的 HCB 导入可以请用户操作一次，剧情写入走 `apply`。
