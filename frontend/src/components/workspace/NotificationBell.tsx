"use client";
// =============================================================================
// Inbox: bell in the left rail (also kept in the folded icon column) with an unread badge; the panel lists high-risk events and finished sessions
// (stored by the backend, so read state follows the account). Polls every 20 s and on every live alert.
// =============================================================================
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Bell } from "lucide-react";
import { api, asList, errMsg } from "@/lib/api";
import type { AppNotification } from "@/lib/types";
import { useApi } from "@/hooks/useApi";
import { useLive } from "@/context/SessionContext";
import { startNav } from "./NavPending";
import { TextTabs } from "./ui";

function ago(v?: string) {
  const t = v ? new Date(v).getTime() : NaN;
  if (Number.isNaN(t)) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export default function NotificationBell({ folded = false }: { folded?: boolean }) {
  const router = useRouter();
  const live = useLive();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [ver, setVer] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const alerts = live.alerts.length;

  const count = useApi(() => api.notifications.unreadCount(), [ver, alerts], {
    interval: 20000,
    keepPrevious: true,
    cache: false,
  });
  const list = useApi(
    () =>
      open
        ? api.notifications.list({
            page: 1,
            pageSize: 30,
            unreadOnly: tab === "unread",
          })
        : null,
    [open, tab, ver, alerts],
    {
      keepPrevious: true,
      cache: false,
    },
  );
  const unread = count.data?.unread ?? 0;
  const items = asList<AppNotification>(list.data);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panelRef.current?.contains(t))
        setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const run = async (p: Promise<unknown>) => {
    setErr(null);
    try {
      await p;
      setVer((v) => v + 1);
    } catch (e) {
      setErr(errMsg(e));
    }
  };
  const pick = (n: AppNotification) => {
    if (!n.read) void run(api.notifications.read(String(n.notificationId)));
    if (n.sessionId) {
      const href =
        n.type === "SESSION_FINISHED"
          ? `/s/${n.sessionId}/report`
          : `/s/${n.sessionId}`;
      setOpen(false);
      startNav(href);
      router.push(href);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread ? `通知（${unread} 条未读）` : "通知"}
        title="通知"
        className={clsx(
          "relative flex h-8 w-8 items-center justify-center rounded-md text-ink/50 transition-colors hover:bg-[#E9E6DF] hover:text-ink",
          open && "bg-[#E9E6DF] text-ink",
        )}
      >
        <Bell className="h-[17px] w-[17px]" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B8625C] px-1 text-[10px] font-medium leading-none text-white ring-2 ring-[#F5F3EE]">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className={clsx(
              "font-hmos fixed left-3 top-14 z-[70] w-[360px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[#EAE7DF] bg-white shadow-[0_12px_36px_rgba(20,20,20,0.10)] lg:top-3",
              folded ? "lg:left-[80px]" : "lg:left-[252px]",
            )}
          >
            <div className="flex items-center justify-between px-4 pb-1 pt-3">
              <p className="text-[14px] font-medium text-ink">通知</p>
              <button
                type="button"
                disabled={!unread}
                onClick={() => void run(api.notifications.readAll())}
                className="text-[12px] text-ink/50 transition-colors hover:text-ink disabled:text-ink/25"
              >
                全部已读
              </button>
            </div>
            <div className="px-4 [&>div]:mb-0">
              <TextTabs
                tabs={[
                  { key: "all", label: "全部" },
                  { key: "unread", label: unread ? `未读 ${unread}` : "未读" },
                ]}
                value={tab}
                onChange={setTab}
              />
            </div>
            {err && (
              <p className="px-4 pt-2 text-[12px] text-[#9E4A44]">{err}</p>
            )}
            <ul className="max-h-[60vh] overflow-y-auto py-1">
              {list.loading && !list.data && (
                <li className="px-4 py-6 text-center text-[13px] text-ink/40">
                  加载中…
                </li>
              )}
              {list.data !== undefined && items.length === 0 && (
                <li className="px-4 py-8 text-center text-[13px] text-ink/40">
                  {tab === "unread" ? "没有未读通知" : "还没有通知"}
                </li>
              )}
              {items.map((n) => {
                const high = n.level === "HIGH";
                return (
                  <li key={n.notificationId}>
                    <button
                      type="button"
                      onClick={() => pick(n)}
                      className="flex w-full items-start gap-3 border-b border-[#F1EEE8] px-4 py-3 text-left transition-colors last:border-0 hover:bg-[#FBFAF7]"
                    >
                      <span
                        className={clsx(
                          "mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full",
                          n.read
                            ? "bg-transparent"
                            : high
                              ? "bg-[#B8625C]"
                              : "bg-teal",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span
                            className={clsx(
                              "truncate text-[13px]",
                              n.read
                                ? "text-ink/60"
                                : high
                                  ? "font-medium text-[#9E4A44]"
                                  : "font-medium text-ink",
                            )}
                          >
                            {n.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-ink/35">
                            {ago(n.updatedAt ?? n.createdAt)}
                          </span>
                        </span>
                        {n.message && (
                          <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-ink/50">
                            {n.message}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
