# MyoGuard · Logo 开场动画（视频片头，单文件 HTML）

logo 各部件顺序出场，约 2.6 秒，奶油底，无声，不依赖任何库、不用图片。**只用于视频，不进前端代码**（前端只是被读取 logo SVG）。

## 文件
| 文件 | 说明 |
|---|---|
| `index.html` | 生成的单文件成品，双击即可播放；录屏时全屏。点击 / Space 重播，`?loop=1` 循环，`?bg=white` 白底 |
| `intro.css` | 动画的唯一来源（keyframes、节奏） |
| `template.html` | 页面骨架，`<!--LOGO-->` 与 intro.css 由脚本填入 |
| `build.py` | 读取 `frontend/public/brand/myoguard-logo-color.svg`，给每个部件打 class，连同 intro.css 内联进模板，写出 `index.html` |

改动画：改 `intro.css` → `python3 build.py`。logo 改了：同样重跑。不要手改 `index.html`。

## 时间轴（秒）
| 时间 | 部件 | 出场方式 |
|---|---|---|
| 0.05–0.95 | 环绕弧线 `.swoosh` | 沿弧方向从左下向右上软边擦出（CSS mask + `@property`） |
| 0.35–1.4 | 躯干笔触 `.stroke.s1–s6` | 淡入 + 上浮 6 px，间隔 70–80 ms |
| 0.70–1.85 | 椎骨 `.vert.v0–v12` | 从上到下逐节由 0.55 倍放大落定，带回弹，间隔 50 ms |
| 1.35–1.95 | 贴片 `.patch` | 0.8 倍放大落位 |
| 1.55–2.7 | 电极 `.dot` / `.dot-ring` | 点先亮，光环扩散一次 |
| 1.7–2.6 | 波形 `.wave` | 真实描边绘制（`stroke-dashoffset`，长度由 JS 读取） |
| 1.95–2.85 | 文字 `.myo` / `.guard` | 从基线下方升起 14 px，Guard 晚 0.1 s |
| 2.35–3.05 | 标语 `.tagline` | 升起 8 px 淡入 |
| 0–2.8 | 整体 | 1.035 → 1 极轻缩放落定 |

## 后续（未做）
- 开场之后接什么还没定（背景介绍 / 导引页）。计划是用一个 HTML 把各段拼起来：本页是第一段。
- 没有声音；音效素材在 `../audio/`。
- 还没输出 mp4；要出片就全屏录屏，或 Playwright 逐帧截图 + ffmpeg。

## 状态 / 限制
- 只在本机 Chrome 验证过能跑、无报错；未在 Safari / Firefox / 手机上验证。`@property` 需要 Chrome/Edge 85+、Safari 16.4+、Firefox 128+，老浏览器弧线直接出现而不是擦出。
- 字体用系统默认中文字体兜底。配色用 logo 原色。
