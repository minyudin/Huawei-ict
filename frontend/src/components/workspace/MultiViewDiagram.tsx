'use client'
import { C } from './palette'
// Structure of the paper's multi-view branch network (InfoMat 2025, Fig.5H / S20–S22), as reproduced in
// backend-ai/app/models/paper_multiview.py: three views, each Stem → 3 ConvBlocks + spatial attention → GAP,
// learnable weighted fusion (A2+B2+C2), classifier. A schematic, not a claim about which model is in production.
const VIEWS = [
  { name: 'V1 时域', shape: '[C, 6, 1]', note: '时域特征' },
  { name: 'V2 频域', shape: '[C, 10, 10]', note: '频谱特征' },
  { name: 'V3 小波', shape: '[C, 4, 1]', note: '小波能量' }
]
const TEAL = C.teal600
const LINE = '#B9DED6'
const ROW = 64
const TOP = 26

function Box({ x, y, w, h, title, sub, strong }: { x: number; y: number; w: number; h: number; title: string; sub?: string; strong?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} fill={strong ? C.teal100 : C.white} stroke={strong ? TEAL : '#D9E9E4'} />
      <text x={x + w / 2} y={y + (sub ? h / 2 - 3 : h / 2 + 4)} fontSize={12} fill="#22302E" textAnchor="middle">
        {title}
      </text>
      {sub && (
        <text x={x + w / 2} y={y + h / 2 + 13} fontSize={10} fill={C.ink4} textAnchor="middle">
          {sub}
        </text>
      )}
    </g>
  )
}

export default function MultiViewDiagram() {
  const ys = VIEWS.map((_, i) => TOP + i * ROW)
  const mid = TOP + ROW + 22
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 980 230" className="h-auto w-full min-w-[760px]" role="img" aria-label="论文多视图分支网络结构示意">
        <Box x={0} y={mid - 30} w={120} h={60} title="12 通道 sEMG" sub="分析窗口" />
        {ys.map((y, i) => (
          <g key={i}>
            <path d={`M120 ${mid} C150 ${mid} 150 ${y + 22} 180 ${y + 22}`} fill="none" stroke={LINE} strokeWidth={1.5} />
            <Box x={180} y={y} w={140} h={44} title={VIEWS[i].name} sub={`${VIEWS[i].shape} · ${VIEWS[i].note}`} />
            <line x1={320} x2={350} y1={y + 22} y2={y + 22} stroke={LINE} strokeWidth={1.5} />
            <Box x={350} y={y} w={250} h={44} title="Stem → 3×ConvBlock（k = 3/5/3）" sub="残差连接 A2 · 空间注意力 · 通道拼接 B2" />
            <line x1={600} x2={630} y1={y + 22} y2={y + 22} stroke={LINE} strokeWidth={1.5} />
            <Box x={630} y={y} w={56} h={44} title="GAP" />
            <path d={`M686 ${y + 22} C710 ${y + 22} 710 ${mid} 732 ${mid}`} fill="none" stroke={LINE} strokeWidth={1.5} />
          </g>
        ))}
        <circle cx={762} cy={mid} r={30} fill={C.teal100} stroke={TEAL} />
        <text x={762} y={mid - 2} fontSize={10.5} fill="#22302E" textAnchor="middle">加权融合</text>
        <text x={762} y={mid + 12} fontSize={10} fill={C.ink4} textAnchor="middle">C2</text>
        <line x1={792} x2={810} y1={mid} y2={mid} stroke={LINE} strokeWidth={1.5} />
        <Box x={810} y={mid - 30} w={170} h={60} title="分类器 FC128 → 64 → 2" sub="疲劳 / 非疲劳" strong />
        <text x={0} y={222} fontSize={10.5} fill={C.ink4}>
          每个视图另有辅助分类头，与主输出相加得到最终结果。对照基线：1D CNN、随机森林。
        </text>
      </svg>
    </div>
  )
}
