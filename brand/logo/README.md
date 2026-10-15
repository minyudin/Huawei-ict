# MyoGuard Logo

以用户提供的概念图 `reference/user-concept.png`（躯干轮廓、脊柱、腰部电极贴片、肌电波形、环绕弧线）为基础，重绘为可编辑的矢量 logo。

## 成品（`out/`）

| 文件 | 用途 |
|---|---|
| `myoguard-logo-color.svg` | 横版，全彩，用于白底、米色底 |
| `myoguard-logo-white.svg` | 横版，纯白单色，用于导引页的青绿渐变底、深色底 |
| `myoguard-logo-vertical-color.svg` / `-white.svg` | 竖版（图形在上、文字在下） |
| `myoguard-mark-color.svg` / `-white.svg` | 只有图形，没有文字 |
| `concept-preview.png` | 四种背景（白、米色、青绿渐变、深色）× 多种尺寸的效果预览 |
| `concept-compare.png` | 原概念图 / 矢量版 / 两者叠加的对比图 |

所有 SVG 背景透明，文字已经转成路径，不依赖任何字体。每根笔触、每节椎骨、贴片和波形都是独立的路径，可以单独修改。

## 相对概念图做了哪些修改

- **躯干笔触、环绕弧线**：按原图轮廓精确描边后平滑成贝塞尔曲线，渐变色从原图沿笔触方向逐段取样。
- **椎骨**：原图是 AI 生成的，每节形状都不规整。按原位置、大小、角度和颜色，统一重画成圆角椎体（上下终板略内凹、腰部略收），保留椎间隙，加上纵向渐变带出立体感。
- **贴片**：改成扁平化的圆角方块，加柔和渐变、细描边和内框，中心是青色电极点。
- **波形**：沿原图的峰谷节奏重建为等宽线条，颜色从青绿渐变到橙色，末端渐隐。
- **白色单色版**：原图由浓到淡的层次改用不透明度表现，所以放在彩色背景上依然有深浅变化。

## 文字

- 主名 "MyoGuard" 双色：Myo 用青绿（肌肉），Guard 用深蓝（守护）。整个单词一次排版，保留字体自带的字距。
- 标语 "LUMBAR FATIGUE INTELLIGENCE" 用粗体全大写，拉开字距，使它和主名等宽。
- 字体：参考的 reference logo 用的是 **Myriad Pro**（Adobe 商业字体，本机没有）。这里用 Adobe 开源的同类人文主义无衬线体 **Source Sans 3**（SIL OFL 1.1，可免费用于 logo，许可证见 `fonts/LICENSE.md`）。如果有 Myriad Pro，把 `MyriadPro-Regular.otf` / `MyriadPro-Bold.otf` 放进 `fonts/`，修改 `fonttext.py` 里的 `FONT_WORDMARK` / `FONT_TAGLINE`，重新生成即可。

## 重新生成

```powershell
python -m pip install numpy pillow opencv-python-headless fonttools uharfbuzz
python vectorize_concept.py        # 写出 out/ 下的全部 SVG 和预览图（预览截图需要 Microsoft Edge）
```

- `analyze_concept.py`：把概念图按颜色分割成各个元素并编号（输出 `out/segments.png`），`vectorize_concept.py` 里的元素编号就是据此确定的。
- `fonttext.py`：文字转路径，用 HarfBuzz 处理字距、fontTools 提取字形轮廓。

## 已知限制

这是一个插画式 logo，细节很多，缩到 32px 以下就看不清了。浏览器标签页图标、App 图标需要单独做一个简化版，比如只保留脊柱、贴片和波形。
