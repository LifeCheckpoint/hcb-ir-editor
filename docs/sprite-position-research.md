# 立绘位置 / HZC offset / RFVP 验证记录

> 记录时间：2026-11-25，实机补充 2026-11-26，设计分辨率修正 2026-12-04
> 对应代码：`Read HZC draw offsets and pivots into sprite metadata`、1280×720 舞台修正
> 本文只整理已经做过的检查和实验；没有改变运行代码。

## 0. 2026-12-04 修正：舞台是 1280×720，不是 1600×900

这一作的 `game.chb` 头里 `game_mode = 8`。按 RFVP `rfvp_rebuilder::design_resolution`：

```text
game_mode 8 = 1280×720
```

所以 `bs` 的 `x/y`、HZC 的 `offset`、base 的 `PrimSetOP` pivot，都是以 **1280×720** 为坐标系。1600×900 只是窗口/截图分辨率，把它当成虚拟舞台会把整幅画面缩小 1.25 倍：

- 背景 1600×900 在 1280×720 舞台上应按原生像素画，再乘 `v3d` 投影；
- 立绘 `bs.x=-400` 是 1280 坐标系里的 400 像素，不是 1600 里的 400；
- `pos` 的 `l/m/r` 是 640 ∓ 335，即 **305 / 640 / 975**，不是 465 / 800 / 1135。

用游戏实机截图和 `b-985`（`[v3d,0,0,600]`、`[bs,14,...,m,1600,-400,-400]`）逐像素对过：

- 舞台 1280×720 时，背景 `BG500b` 在截图里的等效缩放是 `2050 / (2000 - 600) × 1600/1280 = 1.8304`；
- 立绘 `葉月` 的 `left/top` 是 `312/153`（1280 坐标），乘 1.25 后正好落在实机位置；
- 背景、立绘、文字框的 NCC 从 0.74 提升到 0.998。

还要注意 `bs.x` 和 `pos` 的 ±335 都在 RFVP 的 `pos_x` 里，必须和 `offsetX` 一起乘 `scale`。旧实现把 `bs.x` 直接加在舞台锚点上，`v3d` 缩放后横向会偏；`b-1055` 的 `[bs,3,...,l,1600,-400,-400,3]` 就是靠修正这一项才对上实机。

另外，4 参 `bs` 只换表情，不换身体：`b-1013 [bs,3,1,0,18]` 之后落叶仍是「悲」的身体，只换 face18。旧实现把 pose 改成 1，身体换成「基」，HZC offset 从 1276 变成 965，宽度也从 967 变成 1131，立绘会整体错位。

因此项目设置的默认值、旧项目迁移、测试断言都改为 1280×720。旧的 1600×900 默认值只在“原样默认”时迁移，用户手改过尺寸的工程保持原样。
>
> fvpanalysis 的文档早期由 AI 整理，个别参数顺序/语义可能不完全准确；本文以实际 py 脚本、HZC 字节和实机运行结果为优先依据，文档结论只作为线索。

## 1. 结论摘要

- HZC 头里的 `offsetX / offsetY` 是**图像在游戏画面中的显示偏移**，不是 `bs` 的舞台坐标，也不是 mapping 的字段。
- mapping 只负责逻辑绑定：
  ```text
  cha / pose / cloth / face
  → body 文件名 / sheet 文件名
  ```
- 扫描时从 HZC 读取 offset/pivot，存在资源条目上；不要复制到 mapping，否则资源重打包后容易过期。
- 表情表的 offset 已经参与预览的叠脸；全身图的 offset 目前只读取、不参与舞台定位。
- 直接把全身图 offset 加到预览 `left/bottom` 会明显推出画面，已撤回。
- RFVP 旧测试里“只调用 `bs` 不会创建 Sprite”的结论**不适用于这个可执行版本**：用同版本 `Sakura_cn.exe` + `hcb_build.py` 编译的最小 `game.chb`，`bs` 能直接出立绘；旧测试失败更可能是 `base.chb` / 入口不匹配，而不是 `bs` 本身不创建 Sprite。
- Simple .hcb Editor 的 `hcb_build.py` 里 `bs` 推栈顺序是 `l, pos, nil, z, x, y, nil, lyr, nil, nil`。这一点以 py 脚本为准；早期文档里关于 X/Y 顺序的说法只作为待验证项。

## 1.1 实机验证（2026-11-26，`祈愿与仲夏日之梦`）

测试对象：

```text
D:\Users\Downloads\祈愿与仲夏日之梦
Sakura_cn.exe
game.chb  (SHA256 5225080633E1A8125D98BB46F01B29DB2677D310D4AF733C6AF2AA650D3523B1)
```

该 `game.chb` 与 Simple .hcb Editor 仓库 `示例项目/game.chb` 的 SHA256 完全一致；脚本正文也与 `Script (3).txt` 一致（54334 字节，GBK）。因此可以直接用仓库里的 `hcb_build.py` 离线编译测试脚本，不需要改原游戏。

验证方法：

1. 把原游戏目录的 `graph_*`、`bgm`、`se`、`voice`、`movie` 用 junction 链接到临时目录；
2. 用 `示例项目/base/base.chb` 作为基底，写一个只含 `[bg]` + `[bs]` + `[dia]` 的 `base/Script.txt`，用 `hcb_build.py` 编译成 `.test.chb`；
3. 临时替换 `game.chb`，启动 `Sakura_cn.exe`，用 Win32 `SetCursorPos` / `keybd_event` 过标题，`PrintWindow` 或 `CopyFromScreen` 截图；
4. 不改原目录，不依赖桌面控制工具。

已确认的行为：

- `bs` 能直接创建立绘，不需要额外的 `$chara_disp`。这与第 6 节的旧 RFVP 结论冲突，旧结论应视为测试基座问题。
- 4 参 `[bs,3,1,0,12]` 在场景开始时**不会**创建立绘，画面只有背景；它不会创建；实测只更新表情，姿势/服装保持上一张完整 `bs` 的值。示例脚本里 4 参 `bs` 也都出现在一次完整 `bs` 之后。
- 完整参数 `[bs,3,1,0,12,1,m,1600,0,0,1]` 能出立绘。`z=1600` 时角色明显比 `z=1000` 小；`z` 是深度/缩放，不是屏幕位置。
- `x/y` 是**像素偏移**，不是舞台百分比：`x=-400,y=-400` 会把整张图往左上推，头直接出画，符合“图左上角 + 原始像素偏移”的直觉。
- `pos` 为 `m` 时，立绘并不是以角色中心对齐舞台中心；修复前的 `translateX(-50%)` 与实机不一致。
- 立绘贴图本身很大：`CHR_落葉_基_制服` 为 `1131x2187`，`offset 965,451`，`pivot 0,0`。在 1280×720 设计画面里按 `lFactor/(z-cam.z)` 缩放；修复前的固定 `sprite.height=76%` 与实机尺寸不一致。

`l` 参数的一个实测坑：

```text
[bs,3,1,0,12,1,m,1600,0,0,1]    → 正常显示默认身体
[bs,3,1,0,12,-1,m,1000,0,0,1]   → 报错找不到 graph_bs/CHR_落葉_基_制服U
```

- 这个游戏里 `l=-1` 会去找 `U` 后缀，而 `l=1` 使用默认身体；`hcb_build.py` 注释里“1=U，-1=默认”的说法在这个基座上不成立。至少不能把 `-1` 无条件当默认。
- `CHR_落葉_基_制服U` 确实不存在（该游戏只有 `CHR_落葉_基_制服` 和 `_表情`），所以实机会弹错误框，不是静默回退。预览/导入应对缺失变体做回退，不能假设每个 `l` 都有资源。

`bs` 编号也不是 mapping 里的 `cha`：

```text
脚本 [bs,3,...]   → 实机加载 CHR_落葉_*
mapping cha = 3   → CHR_千和_*
```

- `mappings/sakura.toml` 是原版 Sakura 的表，里面没有 `落葉`，也没有这个同人游戏新增的编号；直接拿它给本作做预览会把角色对错。
- 立绘编号必须以当前游戏的 `chaload` / 基底表为准；mapping 的 `cha` 不能当作 `bs` 的第一个参数直接复用。

当前预览与实机的差异（2026-11-26 已按实机修正，`project-settings` 里可微调）：

| 项目 | 旧预览 | 实机观察 / 现在的实现 |
|---|---|---|
| 水平对齐 | `translateX(-50%)` 以锚点居中 | 图左上角按锚点 + `x`，再用图内 pivot 对齐 |
| 尺寸 | 固定 `sprite.height=76%` | 有 HZC 宽高时按 `lFactor/(z+lZ-cam.z)` 缩放 |
| `x/y` | 按舞台宽高换算 | 原始像素偏移 |
| 4 参 `bs` | 总是创建/覆盖立绘 | 没有已有立绘时不创建；有则只更新表情，pose/cloth 保留 |
| `l` | 按 0/1/2/-1 选变体 | `0/1/2/-1` 同时决定底图后缀和 0.6/1/1.4/0.5 倍率、z±400/0/±500 |
| 背景 | 原图铺满 | 1280×720 舞台按原生 1600×900 画，再乘背景投影 |
| 角色编号 | mapping `cha` | mapping 可显式写 `bs`，旧表缺省等于 `cha` |

## 2. HZC 头字段

标准 44 字节 HZC/NVSG 头：

| 偏移 | 字段 | 说明 |
|---:|---|---|
| `0x18` | `offsetX` | signed int16，游戏内显示偏移 X |
| `0x1A` | `offsetY` | signed int16，游戏内显示偏移 Y |
| `0x1C` | pivot/unknown | 当前按保留处理 |
| `0x1E` | pivot/unknown | 当前按保留处理 |

实测春 制服：

```text
body   offset 678,415   pivot 0,0
sheet  offset 325,157   pivot 0,0
L      offset 583,282
U      offset 358,215
```

- `sheet` 的 offset 是脸格在身体图上的位置，预览已经使用。
- `body` 的 offset 是整张身体图的绘制偏移，当前没有直接用于舞台定位。
- 立绘 L/U 变体的 offset 不同，说明它不是 mapping 里固定的一行数据。

## 3. mapping 是否应存偏移

不存。

原因：

- offset 是 HZC 资源自身的元数据，随图片或重打包变化。
- mapping 存的是逻辑绑定，不是二进制布局。
- 同一立绘的 L/U 变体 offset 不同，写进 mapping 会需要额外变体字段，重复且容易失配。
- 扫描已经能读到 offset；只有没有 HZC 的场景才需要兜底，而那种场景也没有立绘可显示。

如果以后确实需要自定义资源覆盖，可以作为**可选覆盖字段**加入 mapping，但不能作为默认数据源。

## 4. 当前代码状态

- `electron/scan.js` 读取 HZC `24/26` 和 `28/30`，保存为 `offsetX/offsetY/pivotX/pivotY`，同时保留 `faceX/faceY` 兼容字段。
- `src/resource-store.js` 的 body/sheet 元数据带 offset/pivot。
- `src/app/model.js` 的 `stageState` 保存 body offset；`stageCard` 用 `body.offsetX - 1100` 和 `body.offsetY - pivotY` 计算位置。
- 预览中：
  - sheet offset 用于表情合成。
  - body `offsetX/offsetY` 都参与定位，`pivotY` 随 `l` 和角色变化。
- mapping 不存 HZC offset，也不再有 `view_x` 手调偏移。
- 2026-11-26 已实现：
  - `sprite` 行可选 `bs`，旧表省略时等于 `cha`；资源组按 `bs` 建，`cha` 指令仍按角色编号找图。
  - 4 参 `bs` 在没有已有立绘时不创建；有立绘时只更新表情，pose/cloth、位置和 z 都保留。
  - 缺失 `l` 变体回退到默认底图；变体键已按实机改为 `0=L / -1=U / 1=默认 / 2=S`。
  - 预览立绘按 `lFactor/(z+lZ-cam.z)` 缩放，横向按 `HZC offsetX - 1100`，`x/y` 按 1280×720 设计坐标的原始像素偏移；背景按原生 1600×900 画，再乘 `v3d` 投影。
  - `sprite.height/maxWidth` 只作为拿不到 HZC 宽高时的兜底。


## 5. 预览里的位置语义

当前预览（2026-11-26 实机校准后）：

```text
l = 0 / -1 / 1 / 2
lFactor = 600 / 500 / 1000 / 1400
lZ      = -400 / -500 / 0 / +400
factor  = focal * lFactor / 1000
depth   = max(1, z + lZ - camera.z)
scale   = factor / depth
w = body.w * scale
h = body.h * scale
camShiftX = 1000 * camera.x / factor
camShiftY = 1000 * camera.y / factor
slot = -335 / 0 / +335        # pos 的 l / m / r
left = 舞台宽度/2 + scale * (slot + bs.x + body.offsetX - 1100) - scale * camShiftX
top  = 舞台高度/2 + scale * (bs.y + body.offsetY - pivotY) - scale * camShiftY
```

舞台尺寸是 1280×720，所有项都是设计坐标。关键：`slot` 和 `bs.x` 都在 `scale` 里面，不能只缩放 `offsetX`；旧实现把 `bs.x` 直接加在锚点上，v3d 缩放后横向必偏。

- 这组关系来自反编译的 `function_00043f97` 和 RFVP `build_draw_model`：`l=0` 走 `z-400 / factor 600`，`l=-1` 走 `z-500 / factor 500`，`l=1` 保持 `z / factor 1000`，`l=2` 走 `z+400 / factor 1400`。
- `pos` 的 l/m/r 对应舞台横向 `−335 / 0 / +335`，在 1280×720 设计舞台上的默认锚点是 `305 / 640 / 975`。`465 / 800 / 1135` 是误把 1600 当舞台时的旧值。
- `PrimSetOP` 横向 pivot 是 `var_0e = 1100`；纵向 pivot 是 `var_0f`：`l=1` 为 800，`l=-1` 为 850，`l=0` 按角色取 850/777/850/825/775。
- 相机 x/y 不能直接乘 `scale`；RFVP 先算 `cam_shift = 1000 * v3d / factor`，再乘 `scale`。`l != 1` 时这一步会和 `scale * v3d` 明显不同。
- 纵向必须用 `body.offsetY`。叶月 `offsetY=993`，和落叶 451、春 215 差很多；如果所有角色都套同一个 `anchorY`，叶月的上半身会明显偏高/偏低。
- 背景 1600×900 在 1280×720 舞台上按原生像素画；`v3d` 的 z 会改变背景/CG 的缩放：`scale = factor / (z - cam.z)`（背景 `factor=2050`、`z=2000`），x/y 平移是 `1000 * cam / (z - cam.z)`。不能把 `factor` 和 `z` 当成同一个数。CG 仍按舞台 `fit` 后乘 `camDepth`。
- 4 参 `bs` 只改 face；pose/cloth 沿用上一张完整 `bs`，也不会重置 `pos/z/x/y`。
- FVP 默认的 `[black]` / `[white]` 转场会强制清空背景、CG、立绘等图像资源；预览同步清空 `bg/cg/sprites`，只保留颜色屏，后续 `[bg]` / `[bs]` 重新建立画面。

### 5.2 自定义 base 里的 PrimSetOP

仓库 `示例项目/base/base.chb` 就是这作改过的 base（用 `FVPDecompiler ... chs` 反编译可看到 `CHR_ハル / CHR_落葉 / CHR_雪々 / CHR_ナナ / CHR_葉月`）。`function_00043f97` 里 `PrimSetOP` 的实际参数：

```text
l = 0:
  char 2    var_0f = 850
  char 3    var_0f = 777（部分 pose 为 850）
  char 4    var_0f = 850
  char 9    var_0f = 825
  char 14   var_0f = 775（默认分支）

l = -1:
  var_0f = 850

l = 1:
  var_0f = 800

var_0e = 1100
```

`var_0e` 是横向 pivot；预览用 `offsetX - 1100`。之前 mapping 里的 `view_x=233` 已经从 mapping 删除，不再保留手调值。

### 5.1 为什么不是固定 76%

HZC 身体图本身远大于 720p（例：`CHR_落葉_基_制服` 1131×2187）。实机在 `z=1600` 时画面只露出头部到裙摆，腿在画面外；固定 76% 会把立绘缩成小图，和游戏对不上。现在按原图尺寸乘 `lFactor/z`，允许超出舞台，由 `overflow:hidden` 裁掉，行为更接近实机。

## 7. RFVP 对照结论

最终按 RFVP `GpuPrim::build_draw_model` 逐项对过：

- `sx = factor_x / (z - v3d_z)`，`sy = factor_y / (z - v3d_z)`；立绘的 `factor` 就是 `lFactor`，不是百分比。
- `cam_shift = 1000 * v3d / factor`，屏幕偏移是 `scale * cam_shift`；不能直接写 `scale * v3d`。立绘在 `l != 1` 时 `factor` 不是 1000，这一步尤其明显。
- 立绘的 `pos` 是 `parent_x + draw_x`；`draw_x` 来自 `bs` 的 `x` 和 `pos` 的 ±335，`draw_y` 来自 `y`。
- 背景 tile 的 `factor=2050`、图层 `z=2000`，两者不是同一个数；`v3d.z` 用 `factor / (z - cam.z)`，平移用 `1000 * cam / (z - cam.z)`。
- 立绘层排序按 `z + lZ`，不是只按原始 `z`；否则 `l=0/-1/2` 的前后顺序会错。

仍未覆盖的细节：

- `bs_ani`/`motion` 的旋转、缩放关键帧没有进预览；`build_draw_model` 里的 `angle` 目前恒为 0。
- `bs` 的 `l=-10` 小头像没有单独几何，当前会落到默认立绘；它需要引擎的小头像专用分支。
- 背景/立绘的 alpha、blend、dissolve 只影响观感，不影响坐标。

## 6. RFVP 验证记录

### 6.1 能跑通的部分

- Windows 预编译版 RFVP 能启动。
- 用游戏目录 `*.bin` 硬链接可以建立测试目录。
- 完整 `Sakura.hcb` 能进入标题、New Game 和游戏画面。
- 最小 HCB 能显示背景、白屏和 `[dia]`。
- 在测试入口前调用 `0x1e7d` 后，`[dia]` 能正常出字。

### 6.2 没跑通的部分

> 2026-11-26 更正：用同版本 `Sakura_cn.exe` + `示例项目/base/base.chb` 编译的最小 `game.chb` 已经能直接出立绘，说明下面的失败不是“`bs` 本身不创建 Sprite”，而是当时测试 HCB 的基底/入口不匹配。下面的记录只保留为旧实验过程。

用 `base.chb` 拼的测试 HCB：

- `[bs]` 调用返回，但没有创建 Sprite。
- `RFVP_TRACE=prim,prim_tree` 只看到根 Group：
  ```text
  PrimTree(root=0, custom_root=0, ...)
  #0 type=PrimTypeGroup
  ```
- 换角色、`l`、位置参数都没有产生 Sprite。
- 真实游戏 `Sakura.hcb` 的 `bs` 在 `0x58B8C`，`base.chb` 的 `bs` 在 `0x43F97`；两套函数内部辅助调用不同。
- 把测试代码追加到 `Sakura.hcb` 并改入口会黑屏；补 InitStack 也不完整。
- 通过标题 New Game 进入测试场景后，仍然只验证到背景和文字。

### 6.3 fvpanalysis 提供的线索

仓库里的 `立绘相关KS宏与HCB函数对照.txt` 和 `f_00060441详细解析.md` 说明：

```text
$chara       f_00058B8C   立绘登记/加载/更新
$chara_disp  f_00060441   批量提交 alpha、XY、Z、Parts
```

因此 fvpanalysis 推断 `bs` 本身只登记状态，真正创建/提交显示还需要 `$chara_disp`。

> 2026-11-26 更正：这条推断没有在这个可执行版本上复现。用同版本 `Sakura_cn.exe` + `示例项目/base/base.chb` 编译的最小 `game.chb`，`[bs]` 后直接出立绘；更可能的情况是 `base.chb` 的 `bs` 内部已经包含提交逻辑，而真实 `Sakura.hcb` 的 `bs` 因为基座不同需要额外 `$chara_disp`。以实机为准。

旧计划里的调用形式：

```text
bs(...)
chara_disp(...)
```

`f_00060441` 的调用形式是：

```text
f_00060441(unused, a1, a2, a3)
```

常见调用：

```text
f_00060441(1, nil, nil, nil)
```

但具体 HCB 编码仍需以实际 py 脚本和真实调用样本为准。

## 7. 当前未决问题

1. `pivotX/pivotY/anchorY` 是用本作 `落葉` 的两张截图拟合的；换角色后需要再验证是否应该按 HZC offset 或每角色单独配置。
2. `focal` 目前固定 1000，能拟合 `z=1000/1600` 的大致位置；更精确的焦距/相机模型还没有从引擎里确认。
3. body HZC `offsetX/Y` 已确认参与身体图原点（`offsetX - pivotX`、`offsetY - pivotY`）；`u/v` 在身体图上为 0，表情表仍用 sheet 的 offset 做贴脸。
4. `l` 的完整枚举（`-1` / `0` / `1` / `2` / `-10`）需要按角色资源逐项验证；本作大量角色只有一种身体资源，缺变体会直接弹错，预览现在会回退默认底图。
5. `-10` 小头像的实机行为还没有接入预览；目前只避免把它当普通立绘。

## 8. 下一步建议

1. 专用 mapping 已放到 `mappings/zhongxiaye.toml`（5 角色 / 15 立绘 / 18 背景 / 16 CG / 19 BGM / 18 音效 / 266 语音，`bs=2/3/4/9/14` 对应春/落叶/雪雪/七七/叶月）。叶月现在使用独立的 `CHR_葉月_基_制服`，不再借用雪々。后续如果脚本新增 `bs` 编号，继续补这张表，不要拿 `mappings/sakura.toml` 的 `cha` 当 `bs` 编号。
2. 对春/落葉/雪々 分别截 `l` 的各个值，确认哪些变体存在、哪些会弹错；把存在的变体写进 mapping 的 `bs` 行。
3. 用同一角色补 `l/m/r` 三张和 `z=2000/2400`，验证 pivot 和焦距默认值。
4. 给 `-10` 小头像补一个单独的渲染分支。

body offset 现在参与舞台位置：`left = 锚点 + bs.x + (offsetX - 1100) * scale`，`top = 舞台高/2 + (bs.y + offsetY - pivotY) * scale`。`1100` 来自 base 的 `PrimSetOP` 横向 pivot；`pivotY` 按 `l` 和角色号取值。
