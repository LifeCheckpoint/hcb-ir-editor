# 项目结构

`.hcbproj` 是 `hcb-ir/project` 的 JSON。`apply` 只改 `story.chapters`；`project configure` 改 `game.root` / `mapping`；其他字段原样保留。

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

- `id`：稳定块 ID，CLI patch 用它定位。
- `type`：原语名，见 `dsl.md`。
- `data`：字段对象，键名和 DSL 参数一一对应。
- `extra`：导入时识别不了的尾部参数；编辑时不要丢。
- `children`：`if` / `sel` 等控制块的子块。

## 场景内容

`scene.blocks` 是块数组。`children` 里的块也在同一场景，顺序是深度优先。

同一章里块 ID 必须唯一。CLI 的 `validate` 会检查重复 ID、缺 DSL、DSL 解析类型不一致。

## 资源与映射表

`game.root` 是游戏资源目录，`assets` / `render` / `mapping check --assets` 会扫描它。

`mapping` 是**项目内快照**，不是对 `.toml` 的实时引用：

```json
"mapping": {
  "name": "zhongxiaye",
  "path": "D:/project/mappings/zhongxiaye.toml",
  "raw": "TOML 原文",
  "data": { "character": [], "sprite": [], "bg": [], "cg": [] }
}
```

- `path` 只是来源，方便检查过期和刷新。
- `raw` 是装载时的 TOML 原文。
- `data` 是解析后的表；`assets` / `render` / 说话人解析实际用 `data`。
- 用普通文件工具改完 `.toml` 后，必须运行 `hcb mapping refresh <project>`；否则项目仍用旧快照。
- `hcb outline` 会给出 `mapping.stale`；`hcb mapping check` 会校验表结构，`--assets` 还会检查资源是否都在扫描结果里。

设置资源根或映射表：

```bash
hcb project <project> configure --root "D:/game" --json
hcb project <project> configure --mapping mappings/zhongxiaye.toml --json
hcb mapping <project> refresh --json
hcb mapping <project> check --json
```

没有资源时仍可编辑和校验，但预览可能只有色块/文字。
