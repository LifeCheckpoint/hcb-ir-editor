# 块类型与字段

这份表是给“新建块”用的。修改已有块时，`hcb scene <project> --id <sceneId> --data --json` 返回的 `data` 才是最终依据；不同项目的导入结果可能多出 `extra`、`commentSource` 等字段。

`data` 里的数字/ID 按项目习惯写成字符串（`"500"`、`"-10"`、`""`）；`keep` 这类开关用 boolean。数字和布尔值在大多数命令里也能解析，但以 `scene --data` 的现有写法为准最稳。

## 全部块类型

`*` 表示写块时必须有；`?` 表示可以省略，让编辑器沿用上一块或默认值。`vector` 会展开成多个键。

| type | 名称 | data 字段 |
|---|---|---|
| `start` | 开始 | — |
| `end` | 结束 | — |
| `label` | 标签 | `name*` |
| `jump` | 跳转 | `target*` |
| `sel` | 选项 | `prompt` · `options[{text,target}]` |
| `ssel` | 章节选择 | — |
| `achieve` | 实绩 | `no` |
| `chaload` | 登记角色名 | `name*` · `aliases` |
| `cha` | 角色 / 语音 | `name*` · `show` · `voice` |
| `dia` | 对话 | `text*` · `size` |
| `msg` | 对话框 | `mode*` |
| `bg` | 背景 | `id*` · `diff` |
| `bgload` | 导入背景 | `id*` · `file` · `name` |
| `cgload` | 预载 CG | `name*` |
| `cg` | 显示 CG | `name*` · `keep` · `x, y` · `zoom` · `time` |
| `white` | 白屏 | — |
| `black` | 黑屏 | — |
| `eyecatch` | 过场 | `no` |
| `movie` | 影片 | — |
| `effect` | 转场特效 | `no` · `time` |
| `bs` | 立绘 | `cha*, pose*, cloth*, face*` · `l?, pos?, z?, x?, y?, lyr?` |
| `bsfade` | 清除立绘 | — |
| `bs_fade` | 立绘退场 | `cha*` · `mode*` |
| `bs_move` | 立绘移动 | `cha*` · `dx, dy` · `z` · `time` |
| `bs_color` | 立绘着色 | `cha*` · `r, g, b` |
| `bs_ani` | 立绘小动作 | `cha*` · `no` |
| `bgm` | BGM | `no*` |
| `bgmstop` | 停止 BGM | `time` |
| `se` | 音效 | `no*` · `mode` · `vol` · `time` |
| `wait` | 等待 | `time*` |
| `shake` | 震屏 | `num` · `mode` · `width` |
| `motion` | 主舞台移动 | `x, y, z` · `time` |
| `v3d` | 镜头 | `x, y, z` · `time` |
| `snow` | 粒子 | `no` |
| `fog` | 雾 | — |
| `endback` | FIN 演出 | `no` |
| `global_set` | 写全局变量 | `no*` · `value` |
| `global_eq` | 条件跳转 | `no*` · `value` · `target*` |
| `note` | 注释 | `text` |
| `custom` | 自定义指令 | `line` |

## 常用取值

| 字段 | 常用值 |
|---|---|
| `msg.mode` | `normal` / `middle` / `boxin` / `boxout` / `effect_box` / `effect_boxout` |
| `bs.l` | 空或 `1` 默认，`-1` U，`0` L，`2` S，`-10` 小头像 |
| `bs.pos` | `l` / `m` / `r`；空表示沿用 |
| `bs.face` | 表情格下标，0 起；范围由映射表 `faces` 限制 |
| `bs_fade.mode` | `1` 向右，`2` 向左，`3` 向下，`4` 向上 |
| `se.mode` | 空 = 单次，`loop` = 循环，`end` = 停止 |
| `dia.size` | 空 = 默认字号，数字 = 指定字号 |
| `bg.diff` | 整数差分；`1` 是底图，其他值查 `bg.variants` |
| `cg.keep` | `true` 沿用当前 CG 设定，只改 `time` |
| `wait.time` / `time` | 毫秒 |
| `bs_color` 的 `r/g/b` | 0–255 |

## 资源声明

`bgload` / `cgload` / `chaload` 用来登记脚本里的自定义资源：

- `bgload`：`id` 是新编号，`file` 是归档条目名，`name` 是显示名；
- `cgload`：`name` 是 CG 条目名；
- `chaload`：`name` 是角色组名，`aliases` 可写别名/编号。

已有映射表覆盖的资源不需要重复声明；新资源先声明再在剧情里引用。很多项目把声明集中放在第一个场景（例如 S01）。

## 需要展开的字段

### `bs` 立绘

```json
{
  "type": "bs",
  "data": {
    "cha": "14",
    "pose": "1",
    "cloth": "0",
    "face": "12",
    "l": "1",
    "pos": "m",
    "z": "1600",
    "x": "0",
    "y": "0",
    "lyr": "1"
  }
}
```

- `cha` 是立绘角色编号，不是 `cha` 块的说话人编号；有映射表时两者都可能不同（表里 `bs` 行负责区分）。
- `pose` / `cloth` / `face` 对应映射表的立绘行和表情格。
- `l` 是底图分辨率：空/`1` 默认，`-1` U，`0` L，`2` S，`-10` 小头像。
- `pos` 是 `"l"` / `"m"` / `"r"`；空表示沿用上一块布局。
- `x` / `y` / `z` 是位置和深度；空表示沿用。
- `lyr` 是 0–9 的图层；空表示沿用。
- `l = "-10"` 时，`pose` / `cloth` / `face` 选择小头像，`pos` / `x` / `y` / `z` / `lyr` 会被编辑器禁用。小头像的映射见 [映射表](mapping.md)。

只改表情时可以保留完整布局，也可以把布局字段全留空；全空时沿用上一块。不要只写一部分位置字段，容易和上一块拼出意外构图。

### `cg` 显示 CG

```json
{
  "type": "cg",
  "data": { "name": "CG01_1", "keep": false, "x": "0", "y": "0", "zoom": "2000", "time": "1000" }
}
```

- `keep=true` 表示沿用当前 CG 设定，只换 `time`；此时 `x/y/zoom` 不生效。
- `zoom` 的 2000 是 1×。
- `time` 是淡入时长，单位毫秒。

### `sel` 选项

`sel` 在 DSL 里是多行结构，但块里存成一个对象：

```json
{
  "type": "sel",
  "data": {
    "prompt": "要怎么做？",
    "options": [
      { "text": "向前", "target": "::end" },
      { "text": "离开", "target": "::leave" }
    ]
  }
}
```

`target` 写标签名，不要漏掉 `::` 前缀，除非项目里的标签本身就带前缀。`options` 为空时无法生成选项。

### `shake` 震屏

`shake` 用一个 `vector` 字段同时存三个值：

```json
{ "type": "shake", "data": { "num": "2", "mode": "0", "width": "40" } }
```

`num` 是次数，`width` 是幅度，`mode` 是数字模式。不要把它拆成三个块；先读同项目里已有的 `shake` 看常用值。

### `note` 和 `custom`

- `note`：`data.text` 是注释原文，不执行。`uncomment` 会尝试把文本解析回指令。
- `custom`：`data.line` 是原始脚本文本，保留给编辑器还没建模的命令。不要用它代替已知块。

## 生成 DSL

块的 `type` + `data` 由编辑器自己的 `TYPES` 生成 DSL，CLI 不会另写一套规则。插块前先确认：

```bash
hcb scene <project> --id <sceneId> --data --json
hcb validate <project> --json
```

`insert` 只接受一个块，不能带 `children`。`scene --data` 会把 `children` 按深度优先展开；插入到子块后面时，新块也进那一层。需要 `sel` 这类多行结构时，先读同项目现有块，或把整个场景骨架放进初始项目。

## 最小块示例

```json
[
  { "type": "label", "data": { "name": "start" } },
  { "type": "msg", "data": { "mode": "normal" } },
  { "type": "bg", "data": { "id": "500" } },
  { "type": "bgm", "data": { "no": "1" } },
  { "type": "cha", "data": { "name": "春", "show": "春", "voice": "" } },
  { "type": "dia", "data": { "text": "第一句台词。" } },
  { "type": "bsfade", "data": {} },
  { "type": "black", "data": {} },
  { "type": "end", "data": {} }
]
```

插入时一次一个块；`cha` 后面要跟 `dia` 时，先插 `cha`，从返回的 `changed` 里拿新 ID，再插 `dia`。
