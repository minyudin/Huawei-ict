#!/usr/bin/env bash
# 导引页解说配音 g01–g09 · Edge TTS 晓晓 +18% · +6 dB 限幅 · 24 kHz 128 kbps（与 draft 同参数）
# 依赖: pip install edge-tts · ffmpeg。改台词后重跑 (可只跑指定段: ./gen_vo.sh g07 g08), 再把输出的时长填进 index.html 的 VO_DUR。
set -e
cd "$(dirname "$0")"
declare -A T=(
  [g01]="MyoGuard，腰部神经肌肉疲劳的早期监测与干预平台。腰痛出现之前，疲劳早已开始。"
  [g02]="从贴片到云端，平台构建在华为云、MindSpore 与盘古大模型之上，覆盖设备接入、存储、推理与智能体。"
  [g03]="十二个功能中心，从实时监测、信号质量、AI 分析，到风险预警、干预与复测，连成一个闭环。"
  [g04]="科研基础来自 InfoMat 2025：柔性肌电传感器与原位凝胶水凝胶，体温下成胶，久坐几个小时依然贴合稳定。"
  [g05]="十二通道贴片贴在腰椎 L4 到 L5，双侧竖脊肌同步采集。经过信号质量把关、三视图特征和疲劳模型，输出零到一百的风险分。"
  [g06]="程序员、学生、职业司机，还有科研与康复人员。每一个需要久坐的人，都能提前看见自己的腰部疲劳。"
  [g07]="常见问题，页面也提前回答了：它不是医疗器械；贴在哪里、怎样区分疲劳、准确率多少、数据存在哪里；没有硬件，也能用模拟会话体验。"
  [g08]="腰部疲劳，提前看见。MyoGuard，华为 ICT 创新大赛参赛作品。"
  [g09]="准备好了，就从这里登录，开始第一次监测。"
)
KEYS=("$@"); [ ${#KEYS[@]} -eq 0 ] && KEYS=("${!T[@]}")
for k in "${KEYS[@]}"; do
  edge-tts --voice zh-CN-XiaoxiaoNeural --rate=+18% --text "${T[$k]}" --write-media "/tmp/${k}_raw.mp3"
  ffmpeg -v error -y -i "/tmp/${k}_raw.mp3" -af "volume=6dB,alimiter=limit=1.0:level=false" -ar 24000 -b:a 128k "${k}.mp3"
done
for k in g01 g02 g03 g04 g05 g06 g07 g08 g09; do printf "%s %s\n" "$k" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$k.mp3")"; done
