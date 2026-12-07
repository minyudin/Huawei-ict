# brand/video/audio

演示视频音频素材的生成脚本。

**仓库不保存任何 `.mp3` 文件。** 需要重新录制视频时，先在本机生成音频：

```bash
python3 brand/video/audio/generate_audio.py
```

`generate_audio.py` 只用正弦波、滤波噪声和包络在本地合成底乐与音效，不使用第三方采样、素材站音频或外部录音。生成结果用于本地录制/导出，不要提交回仓库。

`../guide/vo/gen_vo.sh` 可生成旁白 MP3；这些旁白文件同样只留在本机，不提交。仓库中最终只保留 `提交材料/演示视频/MyoGuard-guide-1080p.mp4` 这一个成品视频。
