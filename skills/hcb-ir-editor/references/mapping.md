# 映射表

映射表把 DSL 里的数字/名字接到游戏资源条目上。没有映射表，编辑器仍能保存和校验项目，但 `bg`、`cg`、`bs`、`cha` 语音等只能按数字兜底，预览会大量缺图。

映射表是 TOML。项目里保存的是一份**快照**：改完 `.toml` 后必须让项目重新读一次：

```bash
hcb mapping <project> refresh --json
hcb mapping <project> check --assets --json
```

`outline` 里的 `mapping.stale=true` 表示 `.toml` 比快照新；不 refresh，后续命令仍用旧表。

## 最小例子

```toml
character = [
  { no = 2, name = "春", aliases = ["ハル"] },
]

sprite = [
  {
    cha = 2, bs = 2, pose = 1, cloth = 0,
    pose_name = "基", cloth_name = "制服",
    body = "CHR_ハル_基_制服U",
    sheet = "CHR_ハル_基_制服U_表情",
    faces = 42,
    avatar = "020100W", avatar_sheet = "020100W_F",
  },
]

bg = [
  { no = 500, name = "校门", file = "BG500", blur = "BG500b" },
]

cg = [
  { name = "CG01_1", label = "第一章 CG", file = "CG01_1" },
]

bgm = [
  { no = 1, name = "标题曲", file = "001" },
]

se = [
  { no = 209, name = "钟声", file = "209" },
]
```

## 字段

### `character`

| 字段 | 说明 |
|---|---|
| `no` | DSL 里的角色编号；`cha` 块和立绘选择器用它 |
| `name` | 规范名 |
| `aliases` | 别名数组；导入脚本时按别名找角色 |

### `sprite`

| 字段 | 说明 |
|---|---|
| `cha` | 资源组编号，对应 `graph_bs` 的 `CHR_...` 组 |
| `bs` | 可选；剧本 `[bs,bs,…]` 的第一个参数。省略时等于 `cha`。同人改表后两者可能不同，必须在每行显式写 |
| `pose` / `cloth` | 立绘姿势 / 服装编号；`cloth` 从 0 开始 |
| `pose_name` / `cloth_name` | 选择器显示名，可省略 |
| `body` | `graph_bs` 里的身体图条目名，不带扩展名 |
| `sheet` | 表情表条目名；没有就只显示身体 |
| `faces` | 表情格数；写数字或数组，数组取长度。`face` 直接作为格子下标（0 起），超出会被夹到最后一格 |
| `avatar` | 可选，小头像身体条目名；省略时按 `cha/pose/cloth` 自动推 |
| `avatar_sheet` | 可选，小头像表情表；省略时推 `avatar + "_F"` |

小头像推导规则：

```text
cha 两位 + pose 两位 + cloth 两位 + "W"
例：cha=2, pose=1, cloth=0 → 020100W
表情表：020100W_F
```

引擎实际读取的是这个顺序；如果你手上的原始文件名是 `020001.hzc` 这种 `cha-cloth-pose` 排法，对应到条目名是 `020100W`。游戏版本不同、条目名真的不一样时，显式写 `avatar` / `avatar_sheet` 覆盖。

### `bg`

| 字段 | 说明 |
|---|---|
| `no` | 背景编号，对应 `[bg,no]` |
| `name` | 显示名 |
| `file` | `graph_bg` 条目名，默认底图 |
| `blur` | 可选；`v3d` 拉近时叠加的模糊版条目名。没有写就不找 `*b` |
| `variants` | 可选；表 `{ 2 = "BG500_01" }`，对应 `[bg,no,2]` 的差分支 |
| `variant` | 旧写法 `variant = [{ diff = 2, file = "BG500_01" }]`，仍兼容；新表优先用 `variants` |

背景编号只来自映射表或 `bgload` 的显式文件声明，不再按 `BG%03d` 猜。

### `cg`

`name` 是 DSL 里的 CG 名，`file` 是 `graph_vis` / `graph_vish` 条目名；`label` 是显示名。

### `bgm` / `se`

`no` 是 DSL 编号，`file` 是 `bgm.bin` / `se.bin` 条目名。BGM 常是三位补零。

### `voice`

`no` 是 DSL 的语音编号，`file` 是 `voice.bin` 条目名（常见为 8 位数字）。DSL 的 voice 编号和 `voice.bin` 的文件号不是同一个东西，必须查表。

### `eyecatch`

可选：`no` 是槽位，`bg` / `title` 是过场背景和标题条目名。

## 建表顺序

1. 先确认 `game.root` 指向游戏目录；`outline` 会报告目录是否存在。
2. 用 `hcb assets scan <project> --kind sprite --json`（同理 `bg` / `cg` / `ui` / `audio` / `voice`）查看原始归档条目名；带 `--query` 过滤。
3. 从角色、立绘、背景开始，只写当前剧情实际用到的行。
4. 把 `.toml` 放进项目可访问的位置，执行 `project configure --mapping <file>` 或 `mapping refresh`。
5. `mapping check --assets`，缺什么补什么。

`assets list` 只列**映射表里已有的行**；`assets scan` 才读原始归档。仓库里的 `mappings/sample.toml`、`mappings/sakura.toml`、`mappings/zhongxiaye.toml` 可以当模板。

## 常见错误

- 同一个 `character.no` 或同一组 `cha/bs + pose + cloth` 重复：`mapping check` 会报错。
- `cloth` 从 1 开始写：第 0 套会错位；本作 0 = 制服。
- 改了 `.toml` 没 `mapping refresh`：`outline` 报 `mapping.stale=true`，预览仍是旧表。
- `bs` 和 `cha` 混用：同人改表后 `bs` 是剧本第一个参数，`cha` 是资源组编号；两者不同却只写了一个，立绘会找错角色。
- 背景缺 `blur`：预览不会自己猜 `file + "b"`，需要显式写。
- 小头像缺 `avatar`：先按 `cha/pose/cloth` 推导；推导不到就在行里显式写，或确认游戏里确实没有这套小头像。
