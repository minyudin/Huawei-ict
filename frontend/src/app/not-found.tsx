import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
      <div className="num text-6xl font-light text-lime">404</div>
      <div className="text-dim">页面不存在</div>
      <Link href="/dashboard" className="btn btn-primary">返回总览</Link>
    </div>
  )
}
