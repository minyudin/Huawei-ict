import type { Metadata } from 'next'
import './globals.css'
import Providers from '@/components/Providers'

export const metadata: Metadata = {
  title: 'MyoGuard · 腰部肌电疲劳智能监测平台',
  description: '基于柔性 sEMG 与多视图 CNN 的腰部神经肌肉疲劳早期监测、风险评估与干预闭环平台'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-void font-sans text-[#e6eef0] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
