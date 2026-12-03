# 模拟预览 M4：清理与性能

## 清理

- 删除旧的 DOM 舞台回退 `stageCard()`。
- 预览固定走 `StageModel → Canvas` 一条路径；不再保留两套渲染器。
- Agent CLI 的 `render` 也改走同一个 Canvas 渲染器，不再依赖 `stageCard` / DOM 图片水合。
- 删除预览侧对 `hydrateSpriteImages()` / `hydrateSpriteCanvases()` 的回退调用。
  Inspector 仍独立使用这批函数，不受影响。
- 删除未使用的 `voiceKey` 状态。

## 性能

### Canvas backing store 不再每帧重建

`canvas.width = w; canvas.height = h` 会清空并重建画布。
现在只在尺寸真正变化时设置，动画帧只做 `clearRect`。

### 对话框 DOM 不再每帧重建

每帧比较消息签名（说话人、文字、模式、boxout 状态）；
签名不变就跳过 `overlay.innerHTML` 和重新生成 `<div class="stage__box">`。

### tint 单独缓存

`bs_color` 的着色 canvas 不再塞进图片加载缓存，使用独立 LRU（最多 8 个）。
图片和 composite 缓存维持原有上限：
- 图片 16
- 立绘 composite 8

### 可观测统计

`window.STAGE_RENDERER.stats`：

```js
{
  renders,          // 最近一段的 render 次数
  canvasResizes,    // 真正设置 canvas.width/height 的次数
  overlayRebuilds   // 真正重建对话框 DOM 的次数
}
```

M2 的 capture 验证结果：

```json
{
  "renders": 44,
  "canvasResizes": 0,
  "overlayRebuilds": 2
}
```

即 44 帧只重建了 2 次对话框 DOM，画布尺寸没有在动画里反复重置。

## 验收

```text
npm run test:preview
npm run test:preview:m2
npm run test:preview:m3
```

M2 额外断言：

```text
ok canvas resized once per stage
ok message DOM not rebuilt every frame
```

## 文字与浮窗同步缩放

预览对话框文字以浮窗宽度为容器查询基准：

```css
.preview__body { container-type: inline-size; }
.preview__stage .stage__box { font-size: clamp(8px, 2.17cqw, 22px); }
```

- 461px 宽时正文约 10px（与旧基准一致）。
- 800px 宽时约 17.3px。
- speaker、ruby、对话框内边距都按 em 一起缩放。
- 320px 以下用 8px 下限保证可读。

验收：

```text
npm run test:preview:scale

ok small preview clamps text
ok medium preview matches base size
ok large preview scales text
ok box padding scales with text
all preview scale checks passed
```

## 后续可选优化

- 首帧预加载仍有数百毫秒延迟；可在项目导入后预热当前场景资源。
- Canvas 绘制仍在主线程，复杂场景可改用 OffscreenCanvas。
- 音频解码仍按需进行，可做语音预取。
