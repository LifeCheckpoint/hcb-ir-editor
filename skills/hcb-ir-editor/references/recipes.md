# 常用配方

## 改一句台词

```bash
hcb find project.hcbproj --type dia --text 旧台词 --json
hcb scene project.hcbproj --id s04 --data --json
```

patch：

```json
{
  "baseRevision": "sha256:...",
  "ops": [
    { "op": "update", "blockId": "b-123", "data": { "text": "新台词" } }
  ]
}
```

## 在台词后加一个等待

先确认 `wait` 的字段是 `time`：

```json
{
  "ops": [
    { "op": "insert", "afterId": "b-123", "block": { "type": "wait", "data": { "time": "500" } } }
  ]
}
```

## 添加背景

```json
{ "op": "insert", "afterId": "b-123", "block": { "type": "bg", "data": { "id": "500" } } }
```

## 批量把注释恢复

先 `scene` 确认哪些是 `note`：

```json
{ "ops": [{ "op": "uncomment", "blockId": "b-123" }] }
```

取消注释后看返回的 `changed`，新块 ID 可能不是原来的 ID。

## 修改后验收

```bash
hcb validate project.hcbproj --json
hcb render project.hcbproj --block b-123 --out .hcb-preview/b-123.png --json
```

看 PNG 时同时看 `revision`，确认它和 `apply` 返回的 revision 一致。

## 不要一次拉全量

```bash
hcb outline project.hcbproj --json
hcb scene project.hcbproj --id s04 --limit 50 --json
```

先定位场景和块，再按需加 `--data`。
