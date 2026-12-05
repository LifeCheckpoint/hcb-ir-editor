# DSL 与块字段

DSL 是一行一条原语：

```text
[命令,参数…]
::标签
# 注释
```

编辑器把每一条原语保存成一个块，CLI 用编辑器自己的 `TYPES` 生成和解析 DSL，不会另写一套规则。完整 40 种块和字段见 [块类型与字段](blocks.md)；下面只列最常用的。

## 常用块

| type | DSL | data 字段 |
|---|---|---|
| `dia` | `[dia,正文]` | `{ text }`，可带 `size` |
| `msg` | `[msg,normal]` | `{ mode }`，可选 `normal`、`middle`、`boxin`、`boxout`、`effect_box`、`effect_boxout` |
| `cha` | `[cha,角色/显示名,语音]` | `{ name, show, voice }` |
| `bg` | `[bg,500]` | `{ id, diff? }` |
| `cg` | `[cg,CG01]` | `{ name }` |
| `bs` | `[bs,cha,pose,cloth,face,l,pos,z,x,y,lyr]` | 对应字段；完整说明见 [块类型](blocks.md) |
| `bsfade` | `[bsfade]` | `{}` |
| `bgm` | `[bgm,3]` | `{ no }` |
| `bgmstop` | `[bgmstop,500]` | `{ time }` |
| `se` | `[se,209]` | `{ no, mode?, vol?, time? }` |
| `wait` | `[wait,500]` | `{ time }` |
| `white` / `black` | `[white]` / `[black]` | `{}` |
| `v3d` | `[v3d,x,y,z,time]` | `{ x, y, z, time }` |
| `note` | `# 文本` | `{ text }` |

`scene --data` 返回的字段名是权威来源。写 patch 前先读一次 `scene --data`，不要凭记忆猜字段。例如 `wait` 的字段是 `time`，不是 `ms`。数字/ID 按项目习惯写成字符串；`keep` 这类开关用 boolean。

## 多行结构

注释块可以包含多个 `#` 行。普通功能块必须是一条完整的 DSL。`sel` 是特殊的多行结构，修改前先读 `scene --data`，不要手工拆分。

## 未知尾部参数

导入时识别不了的尾参会保存在 `block.extra`。CLI 生成 DSL 时会把 `extra` 接回尾部。`update` 只替换 `data`，不会改动 `extra`；`insert` 会把 `block.extra` 一起复制；`replaceDsl` 会按新 DSL 的尾参重新生成 `extra`，用这种方式修改时要确认尾参仍在。

## 注释

注释块长这样：

```json
{ "type": "note", "data": { "text": "[msg,boxin]" } }
```

注释块不是可执行块。只有 `uncomment` 会把它重新解析成功能块；普通说明文字不要执行 `uncomment`。

## 字段确认

```bash
hcb scene project.hcbproj --id s04 --data --limit 20 --json
hcb validate project.hcbproj --json
```

`scene --data` 用来确认字段名和当前值，`validate` 用来确认 DSL 能重新解析。
