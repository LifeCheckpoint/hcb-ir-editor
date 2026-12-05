# 常用配方

这些配方都从项目现状开始。执行前先跑一次 `hcb outline` 和 `hcb scene --data`，确认目标块的 ID、字段和上下文。还没有项目或空场景时，先看 [从零开始](from-zero.md)。

下面的 JSON 片段如果只有单个 op，实际 patch 文件仍要包在 `{"ops": [...]}` 里；已经写了完整对象的除外。

## 台词修改

```bash
hcb find project.hcbproj --type dia --text 旧台词 --json
hcb scene project.hcbproj --id s04 --data --json
```

```json
{
  "baseRevision": "sha256:...",
  "ops": [
    {
      "op": "update",
      "blockId": "b-123",
      "data": { "text": "新台词", "size": "" }
    }
  ]
}
```

`update` 会替换整个 `data`。原来的 `size`、其它字段要一起写回；`extra` 不在 `data` 中，`update` 不会改动它。

## 旁白补充

旁白不需要 `cha`。直接在目标 `dia` 后插入新的 `dia`：

```json
{
  "ops": [
    { "op": "insert", "afterId": "b-123", "block": { "type": "dia", "data": { "text": "新的旁白。" } } }
  ]
}
```

如果新句子是角色台词，先插入 `cha`，再在它后面插入 `dia`。第一次 `apply` 返回 `cha` 的新 ID，第二次把 `dia` 插到这个 ID 后面。`cha` 和 `dia` 之间不能再放背景、立绘或等待块。

```json
{ "op": "insert", "afterId": "b-123", "block": { "type": "cha", "data": { "name": "叶月", "show": "叶月", "voice": "" } } }
```

拿到新 `cha` 的 ID 后：

```json
{ "op": "insert", "afterId": "<新的 cha ID>", "block": { "type": "dia", "data": { "text": "新台词。" } } }
```

## 等待块

`wait` 的字段是 `time`，单位是毫秒：

```json
{
  "ops": [
    { "op": "insert", "afterId": "b-123", "block": { "type": "wait", "data": { "time": "500" } } }
  ]
}
```

项目里的等待以 1000 毫秒和 500 毫秒最常见。等待会暂停画面和声音，不要在每个动作后都塞一个等待。

## 背景替换

```json
{
  "ops": [
    { "op": "insert", "afterId": "b-123", "block": { "type": "bg", "data": { "id": "500" } } }
  ]
}
```

换背景前先确认映射表里有这个编号。背景通常放在场景开头或段落切换处，后面可以跟 `effect` 或 `v3d`。

## 表情修改

先读目标 `bs` 的完整 `data`，只修改 `face`，保留 `l`、`pos`、`z`、`x`、`y`、`lyr` 等布局字段：

```json
{
  "op": "update",
  "blockId": "b-123",
  "data": {
    "cha": "14",
    "pose": "1",
    "cloth": "0",
    "face": "14",
    "l": "",
    "pos": "",
    "z": "",
    "x": "",
    "y": "",
    "lyr": ""
  }
}
```

布局字段为空时，编辑器会沿用上一块的状态。角色要移动、换站位或换分辨率时，再填写完整布局。

## 注释恢复

先确认哪些块是 `note`：

```json
{ "ops": [{ "op": "uncomment", "blockId": "b-123" }] }
```

取消注释会重新分配块 ID。后续操作要从返回的 `changed` 中读取新 ID。

## 修改后的验收

```bash
hcb validate project.hcbproj --json
hcb render project.hcbproj --block b-123 --out .hcb-preview/b-123.png --json
```

打开 PNG，检查人物、背景、对话框和声音标记。渲染返回的 `revision` 要和 `apply` 返回的值一致。

## 读取范围

```bash
hcb outline project.hcbproj --json
hcb scene project.hcbproj --id s04 --limit 50 --json
```

先看场景和块摘要，再按需加 `--data`。一次性拉取整章会让上下文被无关块占满，定位反而变慢。
