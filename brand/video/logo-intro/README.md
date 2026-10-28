# MyoGuard · Logo 开场动画（简约版）

单文件 HTML，直接用 logo SVG 的各个部件做顺序出场，奶油底、无声、约 2.6 秒。不依赖任何库。

## 文件
| 文件 | 说明 |
|---|---|
| `index.html` | 成品，可直接双击打开或放到任何静态服务下；录屏时用全屏 |
| `template.html` | 动画的 CSS/JS 在这里；`<!--DEFS-->` / `<!--BODY-->` 两处由脚本填入 logo |
| `build.py` | 读取 `frontend/public/brand/myoguard-logo-color.svg`，给部件打 class，填进模板生成 `index.html` |

logo 改了或要改动画：改 `template.html`，然后 `python3 build.py`。不要直接改 `index.html`。

## 时间轴（秒）
| 时间 | 部件 | 出场方式 |
|---|---|---|
| 0.05–0.95 | 环绕弧线 `.swoosh` | 沿弧方向从左下向右上软边擦出（CSS mask + `@property` 动画） |
| 0.35–1.4 | 躯干笔触 `.stroke.s1–s6` | 淡入 + 上浮 6 px，间隔 70–80 ms |
| 0.70–1.85 | 椎骨 `.vert.v0–v12` | 从上到下逐节由 0.55 倍放大落定，带回弹，间隔 50 ms |
| 1.35–1.95 | 贴片 `.patch` | 0.8 倍放大落位 |
| 1.55–2.7 | 电极 `.dot` / `.dot-ring` | 点先亮，光环扩散一次停在原透明度 |
| 1.7–2.6 | 波形 `.wave` | 真实描边绘制（`stroke-dashoffset`，长度由 JS 读取） |
| 1.95–2.85 | 文字 `.myo` / `.guard` | 从基线下方升起 14 px，Guard 比 Myo 晚 0.1 s |
| 2.35–3.05 | 标语 `.tagline` | 升起 8 px 淡入 |
| 0–2.8 | 整体 `.logo` | 1.035 → 1 极轻缩放落定 |

## 操作
- 点击或 Space 重播；`?loop=1` 每 4.2 s 自动循环；`?bg=white` 换白底（任意 CSS 颜色）。

## 限制 / 状态
- 只在本机 Chrome 验证过能跑、无报错；`@property` 需要 Chrome/Edge 85+、Safari 16.4+、Firefox 128+，老浏览器弧线会直接出现而不是擦出。
- 配色用 logo 原色（青→蓝渐变 + 橙色波形），没有改成工作台配色。
- 没有声音；如需音效见 `../audio/`。
- 还没有输出 mp4；要做视频就全屏录屏，或用 Playwright 逐帧截图再用 ffmpeg 合成。
