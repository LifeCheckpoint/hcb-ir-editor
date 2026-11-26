# 项目结构

`.hcbproj` 是 `hcb-ir/project` 的 JSON。CLI 只改 `story.chapters` 里的内容，其他字段原样保留。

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
  "mapping": {},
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

## 资源

`game.root` 是资源目录；`mapping` 是编辑器加载的映射表快照。渲染会用它找背景、立绘和语音。  
没有资源时仍可编辑和校验，但预览可能只有色块/文字。
