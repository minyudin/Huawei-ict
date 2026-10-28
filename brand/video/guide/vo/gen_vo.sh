#!/usr/bin/env bash
# 导引页解说配音 g01–g08 · Edge TTS 晓晓 +18% · +6 dB 限幅 · 24 kHz 128 kbps（与 draft 同参数）
# 依赖: pip install edge-tts · ffmpeg。改台词后重跑 (可只跑指定段: ./gen_vo.sh g07 g08), 再把输出的时长填进 index.html 的 VO_DUR。
set -e
cd "$(dirname "$0")"
declare -A T=(
  [g01]="MyoGuard，腰部肌肉疲劳的早期监测与干预平台。腰疼之前，肌肉其实早就累了。"
  [g02]="从贴片到云端，用的是华为云、MindSpore 和盘古大模型，设备接入、存储、推理和智能体都在上面。"
  [g03]="十二个功能中心：实时监测、信号质量、AI 分析，再到风险预警、干预和复测，一步接一步。"
  [g04]="传感器方案来自 InfoMat 2025 的论文：柔性肌电电极加水凝胶，体温下成胶，坐几个小时也贴得稳。"
  [g05]="十二通道贴片贴在腰椎 L4 到 L5，左右两侧同时采集。信号先过质量检查，再看三视图特征，最后给出零到一百的风险分。"
  [g06]="程序员、学生、职业司机，还有科研和康复人员，一坐就是几个小时的人，都用得上。"
  [g07]="常见问题也写在这里：它不是医疗器械；贴在哪、怎么判断疲劳、准确率多少、数据存哪；没有硬件，也能先用模拟数据试。"
  [g08]="少坐一会，早点发现。MyoGuard，华为 ICT 创新大赛参赛作品。"
)
KEYS=("$@"); [ ${#KEYS[@]} -eq 0 ] && KEYS=("${!T[@]}")
for k in "${KEYS[@]}"; do
  edge-tts --voice zh-CN-XiaoxiaoNeural --rate=+18% --text "${T[$k]}" --write-media "/tmp/${k}_raw.mp3"
  ffmpeg -v error -y -i "/tmp/${k}_raw.mp3" -af "volume=6dB,alimiter=limit=1.0:level=false" -ar 24000 -b:a 128k "${k}.mp3"
done
for k in g01 g02 g03 g04 g05 g06 g07 g08; do printf "%s %s\n" "$k" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$k.mp3")"; done
