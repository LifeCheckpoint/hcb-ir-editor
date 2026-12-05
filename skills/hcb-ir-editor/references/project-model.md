# 项目结构

`.hcbproj` 是一个 JSON 文件，格式名是 `hcb-ir/project`。`apply` 只修改 `story.chapters`；`project configure` 修改 `game.root` 和映射表；其余字段原样保留。

```json
{
  "format": "hcb-ir/project",
  "version": 2,
  "game": { "root": "D:/game" },
  "settings": {},
  "story": {
    "chapters": [
      {
        "id": "ch1",
        "title": "第一章",
        "scenes": [
          {
            "id": "s04",
            "title": "S04 prologue",
            "blocks": []
          }
        ]
      }
    ]
  },
  "bindings": [],
  "mapping": {
    "name": "zhongxiaye",
    "path": "D:/project/mappings/zhongxiaye.toml",
    "raw": "..."
  },
  "ui": {}
}
```

## 设置

`settings` 是项目级舞台参数。`project init` / `import` 会写入编辑器默认值；已有项目用 `hcb settings get` / `hcb settings set` 查看和修改。手工骨架可以留空 `{}`，编辑器会按默认值补齐：

```json
{
  "stage": { "width": 1280, "height": 720, "bottom": 0, "anchors": { "l": 305, "m": 640, "r": 975 } },
  "depth": { "sprite": 1000, "background": 2000, "backgroundFactor": 2050, "cg": 2000 },
  "image": { "zoom": 100 },
  "sprite": { "height": 76, "maxWidth": 36, "focal": 1000, "anchorY": 21, "pivotX": 0, "pivotY": 0 },
  "preview": { "easing": "linear", "motionBlur": 40, "textDuration": 300 }
}
```

- `stage.width/height` 是游戏设计分辨率；本作是 1280×720。不要按预览窗口大小写。
- `stage.anchors.l/m/r` 是 `bs.pos` 左/中/右的横向锚点。
- `depth.backgroundFactor` 是背景投影系数，和背景 z 不是同一个数。
- `preview.textDuration` 是对话文字动画时长。
- 要改这些值，用 `hcb settings set`；不要在用 `apply` 改剧情时顺手手改 `settings`。

## 块

```json
{
  "id": "b-123",
  "type": "dia",
  "data": { "text": "台词" },
  "extra": ["未知尾参"],
  "children": []
}
```

- `id`：稳定的块 ID，patch 用它定位。
- `type`：原语名，具体字段见 [DSL 与块字段](dsl.md)。
- `data`：字段对象，键名和 DSL 参数一一对应。
- `extra`：导入时识别不了的尾部参数。`update` 不会改动它；`replaceDsl` 会按新 DSL 重新生成，修改时要确认尾参仍在。
- `children`：`if`、`sel` 等控制块的子块。`scene --data` 会把它们按深度优先展开；`apply` 的 `insert` 不能给新块带 `children`，只能插到已有子块所在的那一层。

## 场景内容

`scene.blocks` 是块数组。`children` 里的块也在同一个场景中，顺序按深度优先计算。同一章里的块 ID 必须唯一；CLI 的 `validate` 会检查重复 ID、缺失 DSL 和 DSL 解析类型。

## 资源与映射

`game.root` 是游戏资源目录。`assets`、`render` 和 `mapping check --assets` 会扫描这个目录。

`mapping` 是项目内的快照，不是对 `.toml` 文件的实时引用：

```json
"mapping": {
  "name": "zhongxiaye",
  "path": "D:/project/mappings/zhongxiaye.toml",
  "raw": "TOML 原文",
  "data": { "character": [], "sprite": [], "bg": [], "cg": [] }
}
```

- `path` 记录来源，用来检查快照是否过期。
- `raw` 是装载时的 TOML 原文。
- `data` 是解析后的表，`assets`、`render` 和说话人解析实际使用它。

用普通文件工具改完 `.toml` 后，必须运行：

```bash
hcb mapping project.hcbproj refresh --json
```

不刷新时，`outline` 会报告 `mapping.stale=true`，后续命令仍会用旧快照。

设置资源根和映射表：

```bash
hcb project project.hcbproj configure --root "D:/game" --json
hcb project project.hcbproj configure --mapping mappings/zhongxiaye.toml --json
hcb mapping project.hcbproj refresh --json
hcb mapping project.hcbproj check --json
```

项目没有资源时仍可编辑和校验，但预览可能只有色块和文字。要看到真实画面，需要先配置资源根和映射表。
