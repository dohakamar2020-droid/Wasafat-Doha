"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Heart, MessageCircle, Share2, Send, Trash2, X } from "lucide-react";
import { formatViews } from "@/lib/data";
import { useSync } from "@/components/SyncProvider";

export type ReelComment = {
  id: number;
  body: string;
  createdAt: string;
  name: string;
  mine: boolean;
};
export type ReelStats = {
  likes: number;
  likedByMe: boolean;
  commentCount: number;
  comments: ReelComment[];
  available: boolean;
};

export const EMPTY_STATS: ReelStats = {
  likes: 0,
  likedByMe: false,
  commentCount: 0,
  comments: [],
  available: true,
};

// قراءة عامة لتفاعلات الريل — الإعجاب والتعليقات بيتعرضوا للكل.
export async function fetchReelStats(slug: string): Promise<ReelStats> {
  try {
    const res = await fetch(`/api/reels/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!res.ok) return { ...EMPTY_STATS, available: false };
    const data = await res.json();
    return { ...EMPTY_STATS, ...data };
  } catch {
    return { ...EMPTY_STATS, available: false };
  }
}

export type ReelNotice = { text: string; href?: string; hrefLabel?: string } | null;

function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "دلوقتي";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `منذ ${days} يوم`;
  return new Date(iso).toLocaleDateString("ar-EG", { dateStyle: "medium" });
}

// ورقة التعليقات — القراءة للكل، الكتابة بتحتاج تسجيل دخول.
export function ReelCommentsSheet({
  slug,
  title,
  loginNext,
  onClose,
  onCountChange,
}: {
  slug: string;
  title?: string;
  loginNext?: string;
  onClose: () => void;
  onCountChange?: (count: number) => void;
}) {
  const { user, status } = useSync();
  const [list, setList] = useState<ReelComment[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [available, setAvailable] = useState(true);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const countRef = useRef(onCountChange);
  useEffect(() => {
    countRef.current = onCountChange;
  });

  const nextPath = loginNext ?? `/watch?start=${encodeURIComponent(slug)}`;
  const loginHref = `/login?next=${encodeURIComponent(nextPath)}`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/reels/${encodeURIComponent(slug)}/comments`,
        { cache: "no-store" },
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setList(data.comments);
        setTotal(data.commentCount);
        setAvailable(data.available !== false);
        countRef.current?.(data.commentCount);
        setErr("");
      } else {
        setList([]);
        setErr(data?.error || "تعذّر تحميل التعليقات.");
      }
    } catch {
      setList([]);
      setErr("تعذّر تحميل التعليقات.");
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(
        `/api/reels/${encodeURIComponent(slug)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        setErr("سجّل دخول عشان تكتب تعليقك.");
        setBusy(false);
        return;
      }
      if (!res.ok || !data?.comment) {
        setErr(data?.error || "التعليق متسجلش. جرّب تاني.");
        setBusy(false);
        return;
      }
      setList((old) => [data.comment, ...(old || [])]);
      const next = (total ?? list?.length ?? 0) + 1;
      setTotal(next);
      countRef.current?.(next);
      setDraft("");
    } catch {
      setErr("تعذّر الاتصال. جرّب تاني.");
    }
    setBusy(false);
  };

  const remove = async (id: number) => {
    setErr("");
    try {
      const res = await fetch(
        `/api/reels/${encodeURIComponent(slug)}/comments`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErr(data?.error || "التعليق اتحذفش. جرّب تاني.");
        return;
      }
      setList((old) => (old || []).filter((c) => c.id !== id));
      const next = Math.max(0, (total ?? 1) - 1);
      setTotal(next);
      countRef.current?.(next);
    } catch {
      setErr("تعذّر الاتصال. جرّب تاني.");
    }
  };

  return (
    <div className="reel-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="reel-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title ? `تعليقات ${title}` : "تعليقات الريل"}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reel-sheet-head">
          <strong>التعليقات ({total ?? 0})</strong>
          <button type="button" onClick={onClose} aria-label="إغلاق التعليقات">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="reel-sheet-list">
          {list === null ? (
            <p className="reel-sheet-empty" role="status">
              بنحمّل التعليقات…
            </p>
          ) : !available ? (
            <p className="reel-sheet-empty">
              التعليقات مش متاحين دلوقتي. جرّب بعد شوية.
            </p>
          ) : list.length === 0 ? (
            <p className="reel-sheet-empty">
              لا توجد تعليقات بعد — كن أول واحد يعلّق!
            </p>
          ) : (
            list.map((c) => (
              <article className="reel-comment" key={c.id}>
                <div className="reel-comment-meta">
                  <b>{c.name}</b>
                  <time dateTime={c.createdAt}>{timeAgo(c.createdAt)}</time>
                  {c.mine && (
                    <button
                      type="button"
                      onClick={() => void remove(c.id)}
                      aria-label="حذف تعليقي"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p>{c.body}</p>
              </article>
            ))
          )}
          {err && (
            <p className="reel-sheet-err" role="alert">
              {err}{" "}
              {err.includes("سجّل دخول") && <Link href={loginHref}>دخول</Link>}
            </p>
          )}
        </div>
        {!available ? null : status === "loading" ? (
          <div className="reel-sheet-login">بنجهز…</div>
        ) : user ? (
          <form className="reel-sheet-form" onSubmit={submit}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={600}
              placeholder="اكتب تعليقك…"
              aria-label="نص التعليق"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="إرسال التعليق"
            >
              <Send size={18} aria-hidden="true" />
            </button>
          </form>
        ) : (
          <div className="reel-sheet-login">
            سجّل دخول عشان تكتب تعليقك ويتظهر للكل —{" "}
            <Link href={loginHref}>دخول</Link>
          </div>
        )}
      </div>
    </div>
  );
}

// شريط تفاعلات أفقي لصفحة المقطع المنفردة.
export function ReelBar({ slug, title }: { slug: string; title?: string }) {
  const { user, status } = useSync();
  const [stats, setStats] = useState<ReelStats>(EMPTY_STATS);
  const [notice, setNotice] = useState<ReelNotice>(null);
  const [sheet, setSheet] = useState(false);
  const loginHref = `/login?next=${encodeURIComponent(`/watch/${slug}`)}`;

  useEffect(() => {
    let alive = true;
    fetchReelStats(slug).then((s) => {
      if (alive) setStats(s);
    });
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const toggleLike = async () => {
    if (!stats.available) {
      setNotice({ text: "التفاعل مش متاح دلوقتي. جرّب بعد شوية." });
      return;
    }
    const prev = stats;
    setStats({
      ...stats,
      likedByMe: !stats.likedByMe,
      likes: stats.likes + (stats.likedByMe ? -1 : 1),
    });
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(slug)}/like`, {
        method: "POST",
      });
      if (res.status === 401) {
        setStats(prev);
        setNotice({ text: "سجّل دخول عشان تسجّل إعجابك.", href: loginHref, hrefLabel: "دخول" });
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data.likes !== "number") {
        setStats(prev);
        setNotice({ text: data?.error || "حصلت مشكلة في الإعجاب." });
        return;
      }
      setStats((s) => ({ ...s, likes: data.likes, likedByMe: !!data.likedByMe }));
      setNotice(null);
    } catch {
      setStats(prev);
      setNotice({ text: "تعذّر الاتصال. جرّب تاني." });
    }
  };

  const share = async () => {
    const url = `${location.origin}/watch/${slug}`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: title || document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice({ text: "اتنسخ الرابط ✓" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setNotice({ text: "المشاركة مش متاحة دلوقتي." });
    }
  };

  return (
    <>
      <div className="reel-bar" role="group" aria-label="تفاعلات الريل">
        <button
          type="button"
          className="reel-bar-btn"
          onClick={() => void toggleLike()}
          aria-pressed={stats.likedByMe}
          aria-label={
            stats.likedByMe
              ? `إلغاء إعجاب ${title || "المقطع"}`
              : `إعجاب ${title || "المقطع"}`
          }
        >
          <Heart
            size={18}
            fill={stats.likedByMe ? "currentColor" : "none"}
            aria-hidden="true"
          />
          <span>{formatViews(stats.likes)}</span>
        </button>
        <button
          type="button"
          className="reel-bar-btn"
          onClick={() => setSheet(true)}
          aria-label={`التعليقات (${stats.commentCount})`}
        >
          <MessageCircle size={18} aria-hidden="true" />
          <span>{formatViews(stats.commentCount)}</span>
        </button>
        <button
          type="button"
          className="reel-bar-btn"
          onClick={() => void share()}
          aria-label="مشاركة الريل"
        >
          <Share2 size={18} aria-hidden="true" />
          <span>مشاركة</span>
        </button>
      </div>
      {notice && (
        <p className="reel-bar-notice" role="status">
          {notice.text}{" "}
          {notice.href && status !== "loading" && user === null && (
            <Link href={notice.href}>{notice.hrefLabel || "دخول"}</Link>
          )}
        </p>
      )}
      {sheet && (
        <ReelCommentsSheet
          slug={slug}
          title={title}
          loginNext={`/watch/${slug}`}
          onClose={() => setSheet(false)}
          onCountChange={(n) => setStats((s) => ({ ...s, commentCount: n }))}
        />
      )}
    </>
  );
}
