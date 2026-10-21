'use client'
// =============================================================================
// Live 12-channel waveform on a light canvas (~20 fps). Reads the shared WebSocket ring buffers through
// getWaveform(); CH1–CH6 (left erector spinae) teal, CH7–CH12 (right) deep teal, a hairline between the
// groups; each trace auto-scales to its own amplitude so none flattens or overflows.
// =============================================================================
import { useEffect, useRef } from 'react'
import { LEFT_GROUP, PATCH_CHANNELS } from '@/lib/channels'
import type { WaveSeries } from '@/hooks/useSessionSocket'
import { C } from './palette'

const LABEL_W = 46
const SIDE_W = 34

export default function LiveWaveform({ getWaveform, height = 420 }: { getWaveform: () => WaveSeries; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const getRef = useRef(getWaveform)
  getRef.current = getWaveform

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = 0

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw)
      if (ts - last < 50) return
      last = ts

      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const data = getRef.current()
      const present = Object.keys(data.channels)
      const chans = PATCH_CHANNELS.filter((c) => present.includes(c))
      const rows: string[] = chans.length ? chans : PATCH_CHANNELS
      const rowH = h / rows.length
      const plotW = w - LABEL_W - SIDE_W

      // time window from the longest trace
      let tMin = 0
      for (const c of rows) {
        const pts = data.channels[c]
        if (pts?.length && pts[0][0] < tMin) tMin = pts[0][0]
      }
      const span = -tMin || 1

      ctx.font = '11px "HarmonyOS Sans SC", "PingFang SC", sans-serif'
      ctx.textBaseline = 'middle'

      rows.forEach((c, i) => {
        const y0 = rowH * (i + 0.5)
        const left = (LEFT_GROUP as string[]).includes(c)

        // baseline + label
        ctx.strokeStyle = 'rgba(20,20,20,0.06)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(LABEL_W, y0)
        ctx.lineTo(LABEL_W + plotW, y0)
        ctx.stroke()
        ctx.fillStyle = 'rgba(20,20,20,0.42)'
        ctx.fillText(c, 6, y0)

        const pts = data.channels[c]
        if (!pts || pts.length < 2) return
        let peak = 0
        for (let k = 0; k < pts.length; k++) {
          const a = Math.abs(pts[k][1])
          if (a > peak) peak = a
        }
        const amp = (rowH * 0.42) / (peak || 1)
        ctx.strokeStyle = left ? C.teal : C.teal700
        ctx.lineWidth = 1.1
        ctx.beginPath()
        for (let k = 0; k < pts.length; k++) {
          const x = LABEL_W + ((pts[k][0] - tMin) / span) * plotW
          const y = y0 - pts[k][1] * amp
          if (k === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      })

      // group divider + side labels (left / right erector spinae)
      if (rows.length === 12) {
        const yDiv = rowH * 6
        ctx.strokeStyle = 'rgba(20,20,20,0.14)'
        ctx.beginPath()
        ctx.moveTo(0, yDiv)
        ctx.lineTo(w, yDiv)
        ctx.stroke()
        ctx.fillStyle = 'rgba(20,20,20,0.38)'
        ctx.textAlign = 'center'
        ctx.fillText('左', w - SIDE_W / 2, rowH * 3)
        ctx.fillText('右', w - SIDE_W / 2, rowH * 9)
        ctx.textAlign = 'start'
      }

      if (!chans.length) {
        ctx.fillStyle = 'rgba(20,20,20,0.4)'
        ctx.textAlign = 'center'
        ctx.font = '13px "HarmonyOS Sans SC", "PingFang SC", sans-serif'
        ctx.fillText('等待信号…', LABEL_W + plotW / 2, h / 2)
        ctx.textAlign = 'start'
      }
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="mg-reveal">
      <canvas ref={canvasRef} className="block w-full" style={{ height }} aria-label="12 通道实时肌电波形" role="img" />
    </div>
  )
}
