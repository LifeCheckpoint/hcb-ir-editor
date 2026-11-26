# patch 格式

`apply` 接收：

```json
{
  "baseRevision": "sha256:...",
  "ops": []
}
```

`baseRevision` 可选；给了就必须等于当前项目 revision，否则返回 `stale_revision`，不会写盘。

所有 op 在一次调用里计算；任意 op 校验失败则整批不写。

## update

```json
{ "op": "update", "blockId": "b-123", "data": { "text": "新台词" } }
```

`data` 会替换整个字段对象，不是浅合并。需要保留的字段要一起写。

## insert

```json
{
  "op": "insert",
  "afterId": "b-123",
  "block": { "type": "bg", "data": { "id": "500" } }
}
```

也可以用 `beforeId`。`block.id` 可省略，CLI 自动分配 `b-N`。  
`block` 必须有已知 `type`，并能生成合法 DSL。

## delete

```json
{ "op": "delete", "blockId": "b-123" }
```

## replaceDsl

```json
{ "op": "replaceDsl", "blockId": "b-123", "dsl": "[dia,叶月,新台词]" }
```

只接受一条可识别的单行 DSL；不能用它插入注释或自定义指令。

## move

```json
{ "op": "move", "blockId": "b-123", "afterId": "b-200" }
```

或 `beforeId`。

## comment / uncomment

```json
{ "op": "comment", "blockId": "b-123" }
{ "op": "uncomment", "blockId": "b-123" }
```

`comment` 把块的 DSL 原文写进 `note.data.text`。  
`uncomment` 会重新解析注释内容；解析不出可识别指令时整批失败。取消注释后块 ID 会重新分配，必须从返回的 `changed` 里取新 ID。

## 常见错误

- `baseRevision` 不一致：重新 `outline/scene` 后重写 patch。
- `update` 后 DSL 解析类型不一致：检查 `data` 字段名。
- `insert` 锚点不存在：先 `scene` 确认 ID。
- 注释内容不是指令：不要对普通说明文字执行 `uncomment`。
