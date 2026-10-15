import WorkspaceShell from '@/components/workspace/WorkspaceShell'

// New three-column workspace (left rail · centre · inspector). Pages move here from (console) one by one;
// URLs do not change (route groups are not part of the path).
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>
}
