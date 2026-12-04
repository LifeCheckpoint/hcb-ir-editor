# 模拟预览 M2/M3：时间、合成与音频

## 块切换规则

选中块 N 时：

```text
如果 N 有可播放时长：
  起点 = N-1 块的状态（不是当前预览停留的块）
  播放 N-1 -> N
否则：
  直接显示 N 的状态
```

因此：

```text
当前 1，点 3
→ 立即显示 2
→ 播放 2 -> 3
```

不会从 1 补 1→2。代码在 `src/app/stage-animator.js` 和
`src/app/preview.js` 的 `animated` 分支。

## M2 缓动设置

`文件 → 项目设置… → 预览 → 缓动曲线` 可选：

- 线性
- 缓入（加速）
- 缓出（减速）
- 缓入缓出
- 回弹
- 弹跳

设置保存在项目 `settings.preview.easing`；默认 `linear`。
预览动画在 `src/app/stage-animator.js` 的 `ease()` 中应用。

## 对话文字动画

`文件 → 项目设置… → 预览 → 文字动画时长` 可以调整文字进入和退出动画的时长，单位毫秒，默认 `300`，范围 0 到 3000。设为 0 时关闭动画。

- `middle`：旧文字整体淡出，新文字整体淡入。
- `normal`：旧文字立即移除，新文字从左向右揭开；没有退出动画。
- 动画只在从非文字块进入 `dia` 时播放；连续 `dia` 之间切换直接换字，不重复播放。
- 动画使用 `stage-text-fade-in`、`stage-text-fade-out` 和 `stage-text-wipe` 三个 CSS 动画。

### M2 已完成

- `bs_move`：位置/时长插值。
- `v3d`：相机 x/y/z 插值。
- `motion`：舞台位移插值。
- `bs_fade` / `bsfade`：300ms 消失，保留前一块的立绘做淡出。
- `white` / `black`：400ms 颜色层淡入，结束后按 DSL 清空图像资源。
- `shake`：短促位移。
- `effect`：当前用白色 flash 近似，不做具体 effect 编号。
- 缓动：项目设置里的六种曲线。
- 插值使用 `requestAnimationFrame`，不强制 RFVP 的 16ms tick。

## M3 已完成

- `bs_color`：Canvas tint。
- `eyecatch`：从 `graph.bin` 读取 `eyecatch_BG_1..5` 和 `eyecatch_title_A/B`，全屏绘制背景并叠加标题；进入时清空背景/CG/立绘/snow/fog，过场期间 BGM 音量降到约 18%，离开后恢复。
- 立绘 `alpha` 字段进入层模型；`bs_fade` 会使用。
- `snow`：Canvas 静态粒子；`fog` 用低透明度粒子近似。
- SE / 语音：选中 `se` 或 `cha` 时通过 WebAudio 播放；BGM 仍是单槽。
- BGM 用编号做逻辑键，同一首 BGM 重复 render / 选中同一块不会重新 `new Audio`；只有切换到不同 BGM 或显式停止才换音频。
- 音频必须按归档解析：BGM 只查 `bgm.bin`，SE 只查 `se.bin`，语音只查 `voice.bin`。不能 `RES.find('001')`，否则会先命中 BGM 的同名文件，导致 SE 播 BGM。
- 语音只保留一个播放槽：切到新的语音块时停止上一句语音，再播放新语音；普通对话块和 SE 块不打断当前语音，SE 允许短暂重叠。
- 颜色层和 effect flash 在文字层下方。
- `movie` / `eyecatch` 仍是占位，不是真实视频。

## 尚未完成

- `bs_ani` 的帧动画数据未接入。
- `rotation` / `blend` 没有对应 DSL 字段，预览未开放。
- `effect` 编号只做统一 flash。
- `movie` 真实视频、遮罩 dissolve、复杂粒子尚未接入。
- 音频只有简单播放，没有 4 BGM/256 SE 槽和 volume/pan 状态。
- 预加载可能让动画在点击后延迟数百毫秒才开始；起点状态会先显示。

## 验收

```text
npm run test:preview
npm run test:preview:m2
npm run test:preview:m3

all M1 preview checks passed
all M2 preview checks passed
all M3 preview checks passed
```

M2/M3 测试需要 `GAME_DIR`：

```powershell
$env:GAME_DIR="D:\Users\Downloads\祈愿与仲夏日之梦"
npm run test:preview:m2
npm run test:preview:m3
```

另用 capture `m2` 验证：

```json
{
  "prev": { "type": "bs", "x": "0" },
  "end": { "t": 0.45, "x": 54.44 },
  "v3d": { "t": 0.65, "camera": { "z": 387.25 } }
}
```

说明目标块 `bs_move` 从上一块 x=0 插值，`v3d` 从 0 插值到 600。
