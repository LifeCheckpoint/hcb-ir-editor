# DSL 与块字段

DSL 是一行一条：

```text
[命令,参数…]
::标签
# 注释
```

块和 DSL 一一对应。CLI 用编辑器自己的 `TYPES` 生成/解析，不会另写一套规则。

## 常用块

| type | DSL | data 字段 |
|---|---|---|
| `dia` | `[dia,正文]` | `{ text }` |
| `msg` | `[msg,normal]` | `{ mode: "normal"\|"middle"\|"boxin"\|"boxout"\|"effect_box"\|"effect_boxout" }` |
| `cha` | `[cha,显示名,语音]` | `{ show, voice }` |
| `bg` | `[bg,500]` | `{ id, diff? }` |
| `cg` | `[cg,CG01]` | `{ name }` |
| `bs` | `[bs,cha,pose,cloth,face,l,pos,z,x,y,lyr]` | 对应字段 |
| `bsfade` | `[bsfade]` | `{}` |
| `bgm` | `[bgm,3]` | `{ no }` |
| `bgmstop` | `[bgmstop,500]` | `{ time }` |
| `se` | `[se,209]` | `{ no, mode?, time? }` |
| `wait` | `[wait,500]` | `{ time }` |
| `white` / `black` | `[white]` / `[black]` | `{}` |
| `v3d` | `[v3d,x,y,z,time]` | `{ x, y, z, time }` |
| `comment/note` | `# 文本` | `{ text }` |

`scene --data` 返回的 `data` 是权威字段名。不要凭记忆猜字段；尤其 `wait` 是 `time`，不是 `ms`。

## 多行

只有注释块可以有多个 `#` 行。普通功能块必须是一条 DSL。  
`sel` 是特殊的多行结构，修改前先读 `scene --data`，不要手工拆。

## 未知参数

导入时识别不了的尾参保存在 `block.extra`，CLI 生成 DSL 时会原样接回。  
patch 里没有 `extra` 就表示删除尾参；要保留就一起写。

## 注释

注释块：

```json
{ "type": "note", "data": { "text": "[msg,boxin]" } }
```

它不是可执行块；`uncomment` 才会把它变回功能块。普通说明文字不能 uncomment。

## 快速确认

```bash
hcb scene project.hcbproj --id s04 --data --limit 20 --json
hcb validate project.hcbproj --json
```
