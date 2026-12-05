# patch 格式

`apply` 接收一个 JSON 对象：

```json
{
  "baseRevision": "sha256:...",
  "ops": []
}
```

`baseRevision` 可以省略。给了它就必须等于当前项目的 revision；不一致时命令返回 `stale_revision`，项目不会写入。

所有 op 一次计算。任意一项校验失败，整批都不会写盘。

## update

```json
{ "op": "update", "blockId": "b-123", "data": { "text": "新台词" } }
```

`data` 会替换整个字段对象，不做浅合并。修改台词时要同时保留原来的 `size` 等字段；漏写这些字段会让它们丢失。`extra` 不在 `data` 中，`update` 不会改动它。

## insert

```json
{
  "op": "insert",
  "afterId": "b-123",
  "block": { "type": "bg", "data": { "id": "500" } }
}
```

也可以用 `beforeId` 定位。`block.id` 可以省略，CLI 会自动分配 `b-N`。`block` 必须有已知的 `type`，并且能生成合法 DSL。

多个 `insert` 共用同一个 `afterId` 时，后插入的会排在前一个前面。要按 A → B 的顺序插，先插 A，拿到/指定 A 的 ID，再让 B 的 `afterId` 指向 A。

如果要在**一个 patch** 里连着插 A、B，给 A 显式写 `block.id`，B 用这个 ID 当 `afterId`：

```json
[
  { "op": "insert", "afterId": "b-123", "block": { "id": "b-new-a", "type": "cha", "data": { "name": "春", "show": "春", "voice": "" } } },
  { "op": "insert", "afterId": "b-new-a", "block": { "type": "dia", "data": { "text": "新台词。" } } }
]
```

自动分配的 ID 在同一个 patch 里拿不到，所以不能先省略 `id` 再在下一个 op 引用它。

## delete

```json
{ "op": "delete", "blockId": "b-123" }
```

## replaceDsl

```json
{ "op": "replaceDsl", "blockId": "b-123", "dsl": "[dia,叶月,新台词]" }
```

`replaceDsl` 只接受一条可识别的单行 DSL。注释和自定义指令不能用它插入。它会按新 DSL 重新解析字段和尾参，原来没有写进新 DSL 的 `extra` 会消失。

## move

```json
{ "op": "move", "blockId": "b-123", "afterId": "b-200" }
```

也可以用 `beforeId`。跨场景移动前先确认两边的上下文和说话人状态。

## comment 和 uncomment

```json
{ "op": "comment", "blockId": "b-123" }
{ "op": "uncomment", "blockId": "b-123" }
```

`comment` 把块的 DSL 原文写进 `note.data.text`。`uncomment` 会重新解析这段文本；解析不出可识别指令时，整批操作失败。

取消注释后，块 ID 会重新分配。后续操作要从返回的 `changed` 中读取新 ID，不要继续使用旧 ID。

## 常见错误

- baseRevision 不一致：重新读取项目，再生成新的 patch。
- update 后 DSL 类型不一致：回到 `scene --data` 检查字段名。
- insert 锚点不存在：先确认 `afterId` 或 `beforeId`。
- 注释内容不是指令：不要对普通说明文字执行 `uncomment`。
- insert 的块 ID：可以在 `block.id` 中自己指定，省略时由 CLI 分配；后续操作从返回的 `changed` 中读取实际 ID。
