import Link from 'next/link'
import '@/styles/harmonyos.css'

export default function NotFound() {
  return (
    <div className="font-hmos flex min-h-screen flex-col items-center justify-center gap-3 bg-[#FBFAF7] text-center text-ink [color-scheme:light]">
      <p className="text-[56px] font-medium tabular-nums leading-none text-ink/80">404</p>
      <p className="text-[14px] text-ink/50">页面不存在</p>
      <Link
        href="/dashboard"
        className="mt-4 inline-flex h-9 items-center rounded-full bg-teal px-4 text-[14px] text-white transition-colors hover:bg-[#3E9E96]"
      >
        返回总览
      </Link>
    </div>
  )
}
