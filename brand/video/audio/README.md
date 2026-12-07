# brand/video/audio

MyoGuard 演示视频的底乐和音效。

当前目录中的 MP3 全部由 `generate_audio.py` 在本仓库内用正弦波、滤波噪声和包络合成，不包含第三方采样、素材站音频或外部录音。需要调整音色时修改脚本并重新运行：

```bash
python3 brand/video/audio/generate_audio.py
```

| 文件 | 类型 | 用途 | 许可/来源 |
|---|---|---|---|
| `ambient.mp3` | 合成氛围底乐 | 演示视频底乐，可循环 | 本仓库脚本生成，随项目 MIT License |
| `click.mp3` | 合成短促点击 | 点击、落定 | 同上 |
| `hover.mp3` | 合成高频 tick | 读数跳动、刷新 | 同上 |
| `scroll.mp3` | 合成 whoosh | 切镜、推拉 | 同上 |
| `hover_old.mp3` | 合成 chime | 干预完成、就绪 | 同上 |
| `sfx-impact.mp3` | 合成低频落点 | 转场落点 | 同上 |
| `sfx-rewind.mp3` | 合成下行扫频 | 回退/倒带转场 | 同上 |
| `sfx-rise.mp3` | 合成上行扫频 | 高潮/上升转场 | 同上 |

历史版本曾临时使用过来历不明的第三方音频；这些文件已在当前版本中被合成音频覆盖。若需要追查旧提交，仍可能在过去 Git 历史中看到旧文件，当前工作区与后续导出不应再使用它们。
