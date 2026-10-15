import { Spinner } from '@/components/workspace/ui'

export default function WorkspaceLoading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-ink/45">
      <Spinner className="h-7 w-7 border-[2.5px] text-teal" />
      <span className="text-[13px]">加载中…</span>
    </div>
  )
}
