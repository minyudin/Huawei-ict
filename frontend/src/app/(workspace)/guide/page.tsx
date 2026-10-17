'use client'
// =============================================================================
// 使用说明 (/guide) — the operating manual, in the order a user meets things: quick start → wearing → three ways
// to monitor → reading the live page → risk & alerts → interventions → analysis/report/export → baseline →
// account & data → FAQ. Left: sticky contents (tracks the section in view); right: text. Sections are deep-linkable
// (/guide#signal) and listed in the command palette.
// =============================================================================
import { useEffect, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import PatchMap from '@/components/workspace/PatchMap'
import { PageHeading } from '@/components/workspace/ui'
import type { ChannelType } from '@/lib/types'

const GUIDE_SECTIONS = [
  { id: 'quick', title: '快速开始' },
  { id: 'wear', title: '佩戴贴片' },
  { id: 'modes', title: '三种监测方式' },
  { id: 'signal', title: '看懂实时页' },
  { id: 'risk', title: '风险等级与提醒' },
  { id: 'intervention', title: '干预与效果对比' },
  { id: 'report', title: '分析、报告与导出' },
  { id: 'baseline', title: '个人基线' },
  { id: 'account', title: '账号与数据' },
  { id: 'faq', title: '常见问题' }
] as const

type Id = (typeof GUIDE_SECTIONS)[number]['id']

function Block({ id, n, children }: { id: Id; n: number; children: React.ReactNode }) {
  const title = GUIDE_SECTIONS.find((s) => s.id === id)!.title
  return (
    <section id={id} data-guide className="scroll-mt-10 border-t border-[#EAE7DF] pt-8 first:border-t-0 first:pt-0">
      <p className="text-[12px] tabular-nums tracking-[0.12em] text-teal">{String(n).padStart(2, '0')}</p>
      <h2 className="mt-1.5 text-[19px] font-medium text-ink">{title}</h2>
      <div className="mt-4 space-y-4 text-[14px] leading-[1.85] text-ink/75">{children}</div>
    </section>
  )
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-2.5">
      {items.map((t, i) => (
        <li key={i} className="grid grid-cols-[22px_1fr] gap-2">
          <span className="pt-[1px] text-[12px] tabular-nums text-teal">{i + 1}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  )
}

function Rows({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-[#EAE7DF] border-y border-[#EAE7DF]">
      {rows.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[112px_1fr] gap-4 py-2.5 text-[13px] leading-relaxed">
          <dt className="text-ink/50">{k}</dt>
          <dd className="text-ink/80">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="text-teal underline-offset-4 hover:underline">
    {children}
  </Link>
)

export default function GuidePage() {
  const [at, setAt] = useState<Id>('quick')
  const [ch, setCh] = useState<ChannelType | null>(null)

  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-guide]'))
    const io = new IntersectionObserver(
      (es) => {
        const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (v) setAt(v.target.id as Id)
      },
      { rootMargin: '-15% 0px -70% 0px' }
    )
    els.forEach((e) => io.observe(e))
    const h = window.location.hash.slice(1)
    if (h) window.setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: 'start' }), 60)
    return () => io.disconnect()
  }, [])

  const go = (id: Id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.history.replaceState(null, '', `#${id}`)
  }

  return (
    <div className="space-y-10">
      <PageHeading title="使用说明" subtitle="从佩戴贴片到看懂报告，按使用顺序排列。遇到问题可以先看最后的常见问题。" />

      <div className="grid gap-10 lg:grid-cols-[168px_1fr] lg:gap-14">
        <nav className="hidden lg:block" aria-label="目录">
          <ul className="sticky top-10 space-y-1 border-l border-[#EAE7DF]">
            {GUIDE_SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => go(s.id)}
                  className={clsx(
                    '-ml-px block border-l-2 py-1 pl-4 text-left text-[13px] transition-colors',
                    at === s.id ? 'border-teal text-ink' : 'border-transparent text-ink/45 hover:text-ink/75'
                  )}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="max-w-[720px] space-y-10">
          <Block id="quick" n={1}>
            <p>没有贴片也可以先用仿真把整个流程走一遍，大约 3 分钟：</p>
            <Steps
              items={[
                <>
                  点左上角「开始监测」，选择「仿真」，再点「开始仿真」。系统会创建一个会话并开始产生仿真数据，页面上会标注「仿真数据」。
                </>,
                <>进入会话的实时页，看波形、信号质量和风险评分随时间变化。仿真按 ×20 加速，几分钟就能看到疲劳累积。</>,
                <>需要时点「结束」，再切到「分析」和「报告」查看这次的结果。</>
              ]}
            />
          </Block>

          <Block id="wear" n={2}>
            <div className="grid items-center gap-6 md:grid-cols-[1fr_260px]">
              <Steps
                items={[
                  <>双手叉腰，拇指所在的高度大约就是 L4–L5 腰椎，贴片中线对准脊柱。</>,
                  <>贴之前用酒精棉擦拭皮肤，等皮肤干了再贴，可以减少接触不良。</>,
                  <>12 个电极分成左右两组，每侧 6 个，分别覆盖左右两侧的竖脊肌。贴好后从中间向两边按压，让每个电极都贴牢。</>,
                  <>把排线接到采集模块，打开电源，在「设备」页确认设备在线。</>
                ]}
              />
              <figure>
                <PatchMap quality={null} active={ch} onActive={setCh} />
                <figcaption className="mt-1 text-center text-[12px] text-ink/40">贴片位置示意，背面视角</figcaption>
              </figure>
            </div>
          </Block>

          <Block id="modes" n={3}>
            <Rows
              rows={[
                ['连接设备', <>实时采集。在「开始监测」里选择一台在线设备。正在被其他会话使用的设备会显示「使用中」，不能选择。可以选监测时长（30 分钟 / 1 小时 / 2 小时 / 不限），到时间自动结束。</>],
                ['仿真', <>不需要硬件，后端生成仿真信号，按 ×20 加速。默认时长 1 小时（仿真时间，约 3 分钟跑完），到时间自动结束并生成报告。仿真会话不占用任何设备，数据都会标注为仿真。</>],
                [
                  '上传 CSV',
                  <>
                    上传已录好的文件，系统逐窗口分析。表头为 <code className="text-[12px]">CH1…CH12</code>（12 通道）或{' '}
                    <code className="text-[12px]">LEFT,RIGHT</code>（双通道），每行一个采样点；采样率在页面上填写，默认 1000 Hz。可以先
                    下载示例 CSV 看格式。导入的会话不关联设备。
                  </>
                ]
              ]}
            />
            <p>
              现在就去 <A href="/start">开始监测</A>。
            </p>
          </Block>

          <Block id="signal" n={4}>
            <p>实时页从上到下依次是：风险评分、各通道波形、信号质量。鼠标移到波形下方的电极条上，贴片图里对应的电极会高亮。</p>
            <p>电极颜色表示信号质量（SQI）：青绿色为良好（≥ 70），浅青为一般（40–69），浅红为较差（&lt; 40）。信号质量差的窗口会标记为「低置信度」，不参与基线对比。</p>
            <Rows
              rows={[
                ['电极接触', '按压贴片边缘，必要时用酒精棉擦拭皮肤后重新贴附。'],
                ['工频干扰', '远离充电器、电源线和显示器，确认参考电极贴牢。'],
                ['基线漂移', '多为出汗或贴片松动，稍等片刻或重新按压贴片。'],
                ['运动伪迹', '保持坐姿稳定，避免频繁扭动或拉扯导线。'],
                ['信号饱和', '检查采集模块的增益设置，或重新上电。']
              ]}
            />
          </Block>

          <Block id="risk" n={5}>
            <p>风险评分（0–100）综合了模型判断的疲劳概率、多峰事件比例、连续久坐时长和与个人基线的偏离程度。</p>
            <Rows
              rows={[
                ['0–30 低', '状态良好，继续保持。'],
                ['31–60 中', '疲劳开始累积，建议近期安排一次起身活动。'],
                ['61–100 高', '系统会发出提醒，建议立即起身拉伸 3–5 分钟。']
              ]}
            />
            <p>提醒会出现在左上角的通知铃铛和实时页里。为了不打扰，同一会话的提醒有间隔，不会每个窗口都提醒。</p>
          </Block>

          <Block id="intervention" n={6}>
            <Steps
              items={[
                <>收到提醒后，在实时页的「提醒与干预」里点「开始干预」，按建议的动作活动。</>,
                <>活动结束后点「完成并复测」，然后坐回去继续监测一分钟左右。</>,
                <>报告页会对比干预前后的风险和疲劳概率，并写明各用了多少个分析窗口。窗口少于 3 个时结果只供参考。</>
              ]}
            />
          </Block>

          <Block id="report" n={7}>
            <Rows
              rows={[
                ['分析', '疲劳阶段时间线、频谱移位（中值频率下降代表疲劳）和各项特征的变化。'],
                ['报告', '本次的结论、风险演化、干预效果和与基线的对比。可以生成 AI 文字总结。'],
                ['回放', '会话结束后，可以按时间轴回看原始波形。'],
                [
                  '导出',
                  <>
                    报告页右上角：「窗口特征 CSV」每个分析窗口一行；「原始信号 CSV」是各通道采样值，数据量很大时会自动降采样并提示；「打印 / PDF」用浏览器打印。
                  </>
                ]
              ]}
            />
            <p>
              以往的会话、每天的汇总和一段时间的趋势在 <A href="/history">会话记录</A> 里。跨过零点的会话，时长会按实际时间分到两天。
            </p>
          </Block>

          <Block id="baseline" n={8}>
            <p>个人基线是你不疲劳时的肌电状态，由已结束会话里判定为非疲劳的窗口取平均得到。之后的会话会和它对比，比如中值频率比基线低了多少。</p>
            <p>
              刚开始使用时还没有基线。积累几次完整的会话后，在 <A href="/baseline">个人基线</A> 页勾选要用的会话，点「建立基线」即可。
            </p>
          </Block>

          <Block id="account" n={9}>
            <Rows
              rows={[
                ['修改密码', <>在 <A href="/profile">健康档案</A> →「账号安全」里修改，需要输入当前密码。</>],
                ['忘记密码', '联系管理员。管理员会给你一个临时密码，登录后请马上改成自己的密码。'],
                ['知情同意', '第一次登录时需要同意数据使用说明。如需撤回同意或注销账号，请联系管理员。'],
                ['删除数据', '在会话记录里可以删除自己的会话，删除后不能恢复。']
              ]}
            />
          </Block>

          <Block id="faq" n={10}>
            <Rows
              rows={[
                ['设备显示离线', '确认采集模块已开机并连上 Wi-Fi，设备页每 5 秒刷新一次状态。'],
                ['设备显示「使用中」', '这台设备正被另一个会话采集，先结束那个会话，或换一台设备。'],
                ['风险一直很高', '先看信号质量是否正常；信号正常的话，说明确实久坐过久，起身活动一下。'],
                ['导入 CSV 失败', '检查表头是否为 CH1…CH12 或 LEFT,RIGHT，数据里不能有空值或非数字。'],
                ['结果能当诊断吗', '不能。本系统用于肌电疲劳监测与健康管理辅助，不作为临床诊断依据。']
              ]}
            />
          </Block>
        </div>
      </div>
    </div>
  )
}
