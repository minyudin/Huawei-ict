# MyoGuard ESP32 Wi-Fi 固件（参考实现）

> 尚未在真实硬件上验证。没有板子时，用 `simulator/simulator.py` 走同一套接口联调。

**硬件**：ESP32 DevKit + 2 片 ADS1298（菊花链，SPI）+ FES 12 电极贴片（L4–L5）。
- 芯片 A IN1–IN6 → CH1–CH6（左侧竖脊肌）；芯片 B IN1–IN6 → CH7–CH12（右侧）。
- 1000 SPS，增益 12，内部 2.4 V 参考；上传单位 mV。
- 接线：SCLK 18、MISO 19、MOSI 23、CS 5、DRDY 4、START 16、RESET 17。

**流程**
1. 在工作台「设备」页注册设备，记下 `deviceId` 和一次性密钥。
2. `cp config.example.h config.h`，填入 Wi-Fi、`API_BASE`、`DEVICE_ID`、`DEVICE_SECRET`。
3. Arduino IDE / arduino-cli 选 ESP32 Dev Module，编译烧录。
4. 设备每 5 s 心跳，在「开始监测 → 连接设备」点「开始监测」后，下一次心跳返回 `currentSessionId`，设备开始每 250 ms 上传一块 12 通道数据。

**注意**
- 双缓冲：Wi-Fi 上传一块约需几十毫秒，长时间网络阻塞超过 250 ms 会丢块；后端用 `sequence` 统计丢包。
- `tls.setInsecure()` 只用于联调，正式部署请用 `setCACert()` 校验证书。
- 滤波（20–450 Hz 带通、50 Hz 陷波）由 AI 服务的预处理完成，固件上传原始数据。
