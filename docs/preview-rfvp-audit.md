# 预览与 RFVP：实现对照

本文记录 RFVP 的实际渲染模型和当前模拟预览的边界。目标不是复刻 RFVP 的 prim 树，而是在 HTML 里最大化视觉一致。

## RFVP 的模型

- 4096 个 prim 槽位：Group、Tile、Sprt、Text、Snow。
- prim 有父子/兄弟链，绘制顺序按树遍历；z 只参与 v3d 投影，不是层序。
- alpha 是 0..255；factor 是千分比（1000 = 1.0）；rotation 单位 0.1°。
- `PrimSetZ` 把 z 夹到 100..10000；整数 z 同时打开 `attr & 0x04` 的 3D 投影，`nil` 关闭投影。
- v3d：`depth = prim.z - cam.z`，`scale = factor / depth`，相机平移是 `1000 * cam.xy / factor`。
- 帧序：root 0 prim 树 → 遮罩 dissolve → 颜色 dissolve → custom root → 文字/菜单。
- 运动按固定 16ms tick 推进，使用整数截断和 0..5 缓动。
- BGM 4 槽、SE/语音 256 槽；文本有 32 个文字槽和逐列打字机。
- `msg` / `dia` / `white` / `black` 不是引擎 syscall，而是脚本宏；引擎只有 prim / graph / text / dissolve / motion 等原语。

## 当前预览

已做：

- 背景、差分、CG（真实图）
- 立绘 HZC 偏移、L/U/S 变体、表情 sheet、左中右站位
- 静态 v3d 相机；舞台按 HCB `game_mode` 的设计分辨率（本作 1280×720）建模，背景按原生像素再乘投影
- white/black 颜色层 + 清空图像资源
- 对话框、台词、ruby、`~` 换行
- 单 BGM 播放

尚未做：

- 时间轴（`bs_move` / `v3d` / fade 的中间状态）
- alpha、rotation、加算混合、tint
- effect / dissolve / snow / fog
- SE / 语音
- 视频
- prim 树式的跨层 z 遮挡
- 26 个文字槽/打字机的精确模型
- 选项、跳转、变量和存读档

## M1 采用的结构

```text
StageModel:
  layers[]：bg / sprite / cg / screen，带插入顺序
  camera
  message { boxVisible, textVisible }
StageRenderer:
  Canvas 2D：图像层
  DOM：文字/对话框
```

它不是 RFVP 的 prim 树，但保留了三个关键语义：

1. 插入顺序决定层序；
2. z 只参与投影；
3. 文字层始终在图像层上方。

## 关键差异

| 项 | RFVP | 当前预览 |
|---|---|---|
| z | 深度，不排序 | z 只做投影；层序用 layers |
| alpha | 0..255 | 尚未实现 |
| rotation | 0.1° | 尚未实现 |
| boxout | 引擎不管；宏决定 | 框和文字一起隐藏（项目 DSL 约定） |
| white/black | 颜色 dissolve，不清 prim | 颜色层 + 清空图像资源（项目 DSL 约定） |
| 文字 | 32 个 text prim | DOM 文字层 |
| 表情 | PartsSelect 按 parts offset 做矩形像素拷贝 | Canvas 先清目标矩形，再贴 sheet 格 |
| motion | 16ms tick + 缓动 | 静态终态，后续 M2 加时间 |
| 音频 | 4 BGM + 256 SE | 单 BGM |

## 后续优先级

- P0：时间轴、CG 参数、alpha/rotation/blend、颜色屏语义。
- P1：effect/dissolve、snow/fog、SE/语音、视频。
- P2：prim 树近似跨层遮挡、复杂遮罩、parts/lip、选项/存读档。
