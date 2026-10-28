# MyoGuard · Logo 开场动画

logo 各部件顺序出场（约 2.6 秒），正式用在导引页 preloader：首次进入导引页先播开场，然后 logo 飞到页眉位置、奶油遮罩揭开 Hero。
不依赖任何库，不用图片素材；视频片头也直接录这段。

## 文件
| 文件 | 说明 |
|---|---|
| `build.py` | 读取 `frontend/public/brand/myoguard-logo-color.svg`，给每个部件打 class，输出两份：本目录 `index.html`（单文件预览）和 `frontend/src/components/landing/introLogo.ts`（前端用的 SVG 标记常量） |
| `template.html` | 预览页模板；build.py 会把 `intro.css` 内联进去 |
| `index.html` | 生成的预览页，可直接双击打开。点击 / Space 重播，`?loop=1` 循环，`?bg=white` 白底 |
| `frontend/src/components/landing/intro.css` | **动画的唯一来源**（keyframes、节奏、preloader 遮罩与落位样式） |
| `frontend/src/components/landing/IntroPreloader.tsx` | 导引页 preloader 组件 + `useIntroWanted()` |
| `frontend/src/components/landing/Landing.tsx` | 接入点：播放开场时导引页延后到 2.3 s 挂载 |

改动画：改 `intro.css` → `python3 build.py`。logo 改了：同样重跑 build.py。不要手改 `index.html` / `introLogo.ts`。

## 开场时间轴（秒）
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

## 导引页 preloader（IntroPreloader.tsx）
| 时间 | 动作 |
|---|---|
| 0 | 奶油遮罩盖住全屏，居中播开场 |
| 2.3 s | 挂载导引页（在遮罩下面）；Hero 的 GSAP 进场延迟 1 s，正好接在揭开时 |
| 3.3 s | 测量页眉 `header img[alt="MyoGuard"]` 的位置，整个 logo 用 transform 飞过去（FLIP，1.05 s，`cubic-bezier(.7,0,.15,1)`），彩色 logo 淡出、白色 logo 淡入；遮罩用 clip-path 从下往上揭开 |
| 4.5 s | 卸载 preloader，页眉 logo 原位显示；`sessionStorage` 记为已看 |

- 每个会话只播一次；`?intro=1` 强制播，`?intro=0` 跳过；`prefers-reduced-motion` 时跳过。
- 落位坐标在运行时测量，所以页眉布局 / 视口尺寸变化都不用改代码。

## 状态 / 限制
- 本机 Chrome（Next dev，1920×1080）验证：无运行时报错，落位后 logo 与页眉 logo 位置一致，preloader 按时卸载。未在 Safari / Firefox / 手机上验证。
- `@property` 需要 Chrome/Edge 85+、Safari 16.4+、Firefox 128+，老浏览器弧线直接出现而不是擦出。
- 字体：目前用系统默认中文字体兜底；导引页原有的 HarmonyOS Sans SC 字体文件缺失（404）是既有问题，与本次无关。
- 配色用 logo 原色（青→蓝渐变 + 橙色波形），没有改成工作台配色。无声。
