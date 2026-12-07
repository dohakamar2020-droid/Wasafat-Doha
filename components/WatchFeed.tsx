"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageCircle,
  Play,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  creatorById,
  formatViews,
  ytThumb,
  ytWatchUrl,
  type Recipe,
  type VideoSource,
} from "@/lib/data";
import { useSaved, useHidden } from "@/components/ui";
import FoodImage from "@/components/FoodImage";
import { shuffleShorts, spreadShortCreators } from "@/lib/shorts-order";
import { CHIPS_VISIBLE_MS, reelEmbedSrc } from "@/lib/reels";
import {
  ReelCommentsSheet,
  fetchReelStats,
  type ReelNotice,
  type ReelStats,
} from "@/components/ReelEngagement";

type SlideStats = Pick<
  ReelStats,
  "likedByMe" | "likes" | "commentCount" | "available"
>;

const ZERO_STATS: SlideStats = {
  likedByMe: false,
  likes: 0,
  commentCount: 0,
  available: true,
};

export function ShortSlide({
  recipe,
  source,
  index,
  total,
  categories,
  category,
  setCategory,
  chipsVisible,
  revealChips,
  muted,
  setMuted,
}: {
  recipe: Recipe;
  source: VideoSource;
  index: number;
  total: number;
  categories: string[];
  category: string;
  setCategory: (category: string) => void;
  chipsVisible: boolean;
  revealChips: () => void;
  muted: boolean;
  setMuted: (muted: boolean) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const lastTap = useRef(0);
  const touchDbl = useRef(false);
  const player = useRef<HTMLIFrameElement>(null);
  const loadTimer = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  const fetchedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [embedSrc, setEmbedSrc] = useState<string | null>(null);
  const [stats, setStats] = useState<SlideStats>(ZERO_STATS);
  const [sheet, setSheet] = useState(false);
  const [notice, setNotice] = useState<ReelNotice>(null);
  const { has, toggle } = useSaved();
  const saved = has(recipe.slug);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let visible = false;
    const update = () => setPlaying(
      visible && document.visibilityState === "visible",
    );
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.6;
        update();
      },
      { root: el.parentElement, threshold: [0, 0.6] },
    );
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // مصدر الفيديو بيتجمّد وقت الفتح بحالة الصوت الحالية — الريل بيفتح من غير كتم.
  useEffect(() => {
    if (playing) setEmbedSrc(reelEmbedSrc(source.ytId, mutedRef.current));
    else setEmbedSrc(null);
    return () => {
      if (loadTimer.current) window.clearTimeout(loadTimer.current);
    };
  }, [playing, source.ytId]);

  // إرسال حالة الصوت لليوتيوب: بعد تحميل الإطار، وفورًا عند تغيير الكتم.
  const applyMute = useCallback(() => {
    const target = player.current?.contentWindow;
    if (!target) return;
    const send = (func: string, args: unknown[] = []) =>
      target.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "https://www.youtube-nocookie.com",
      );
    if (muted) {
      send("mute");
      return;
    }
    send("unMute");
    send("setVolume", [100]);
    send("playVideo");
  }, [muted]);

  useEffect(() => {
    if (!playing) return;
    applyMute();
  }, [playing, applyMute]);

  // أول لمسة على الشاشة بتشيل كتم المتصفح لو منع الأوتوبلاي الصوتي.
  useEffect(() => {
    if (!playing) return;
    const unlock = () => applyMute();
    document.addEventListener("pointerdown", unlock, { once: true });
    return () => document.removeEventListener("pointerdown", unlock);
  }, [playing, applyMute]);

  // تفاعلات المقطع بتتحمّل أول مرة يتفتح فيها.
  useEffect(() => {
    if (!playing || fetchedRef.current) return;
    fetchedRef.current = true;
    let alive = true;
    fetchReelStats(recipe.slug).then((s) => {
      if (alive)
        setStats({
          likedByMe: s.likedByMe,
          likes: s.likes,
          commentCount: s.commentCount,
          available: s.available,
        });
    });
    return () => {
      alive = false;
    };
  }, [playing, recipe.slug]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const loginHref = `/login?next=${encodeURIComponent(
    `/watch?start=${encodeURIComponent(recipe.slug)}`,
  )}`;

  const like = async () => {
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
      const res = await fetch(
        `/api/reels/${encodeURIComponent(recipe.slug)}/like`,
        { method: "POST" },
      );
      if (res.status === 401) {
        setStats(prev);
        setNotice({
          text: "سجّل دخول عشان تسجّل إعجابك.",
          href: loginHref,
          hrefLabel: "دخول",
        });
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data.likes !== "number") {
        setStats(prev);
        setNotice({ text: data?.error || "حصلت مشكلة في الإعجاب." });
        return;
      }
      setStats((s) => ({
        ...s,
        likes: data.likes,
        likedByMe: !!data.likedByMe,
      }));
      setNotice(null);
    } catch {
      setStats(prev);
      setNotice({ text: "تعذّر الاتصال. جرّب تاني." });
    }
  };

  const share = async () => {
    const url = `${location.origin}/watch/${recipe.slug}`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: recipe.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice({ text: "اتنسخ الرابط ✓" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setNotice({ text: "المشاركة مش متاحة دلوقتي." });
    }
  };

  function toggleSound() {
    setMuted(!muted);
  }

  function doubleTap(e: React.TouchEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button, a")) return;
    const now = Date.now();
    if (now - lastTap.current < 350) {
      touchDbl.current = true;
      void like();
      lastTap.current = 0;
    } else lastTap.current = now;
  }

  function go(offset: number) {
    ref.current?.parentElement?.children[index + offset]?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  const infoDouble = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (touchDbl.current) {
      touchDbl.current = false;
      return;
    }
    void like();
  };

  return (
    <article className="feed-slide" ref={ref}>
      <div className="feed-player">
        {playing && embedSrc && source.embeddable !== false ? (
          <iframe
            ref={player}
            src={embedSrc}
            title={`شاهد ${recipe.title}`}
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              if (loadTimer.current) window.clearTimeout(loadTimer.current);
              loadTimer.current = window.setTimeout(applyMute, 250);
            }}
          />
        ) : (
          <button
            className="feed-poster"
            type="button"
            onClick={() => source.embeddable !== false && setPlaying(true)}
            disabled={source.embeddable === false}
            aria-label={`تشغيل ${recipe.title}`}
          >
            <FoodImage
              src={ytThumb(source.ytId)}
              alt=""
              width={480}
              height={640}
            />
            {source.embeddable !== false && (
              <span className="feed-play">
                <Play fill="currentColor" aria-hidden="true" />
              </span>
            )}
          </button>
        )}
      </div>
      {playing && source.embeddable !== false && (
        <button
          type="button"
          className="feed-sound"
          onClick={toggleSound}
          aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
          aria-pressed={!muted}
        >
          {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
          <span>{muted ? "شغّل الصوت" : "كتم الصوت"}</span>
        </button>
      )}
      {index === 0 && chipsVisible && (
        <div className="feed-first-categories">
          <div className="feed-categories" aria-label="تصنيفات الريلز">
            <button
              type="button"
              aria-pressed={!category}
              onClick={() => setCategory("")}
            >
              الكل
            </button>
            {categories.map((c) => (
              <button
                type="button"
                key={c}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      {index === 0 && !chipsVisible && (
        <button
          type="button"
          className="feed-chips-reveal"
          onClick={revealChips}
        >
          التصنيفات ☰
        </button>
      )}
      <div className="feed-swipe-rail feed-swipe-right" aria-hidden="true" />
      <div className="feed-swipe-rail feed-swipe-left" aria-hidden="true" />
      <div
        className="feed-rail"
        role="group"
        aria-label={`تفاعلات ${recipe.title}`}
      >
        <button
          type="button"
          className={stats.likedByMe ? "is-on" : ""}
          onClick={() => void like()}
          aria-pressed={stats.likedByMe}
          aria-label={
            stats.likedByMe
              ? `إلغاء إعجاب ${recipe.title}`
              : `إعجاب ${recipe.title}`
          }
        >
          <Heart size={25} fill={stats.likedByMe ? "currentColor" : "none"} />
          <span>{formatViews(stats.likes)}</span>
        </button>
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-label={`التعليقات (${stats.commentCount}) على ${recipe.title}`}
        >
          <MessageCircle size={25} />
          <span>{formatViews(stats.commentCount)}</span>
        </button>
        <button
          type="button"
          onClick={() => void share()}
          aria-label={`مشاركة ${recipe.title}`}
        >
          <Share2 size={25} />
          <span>مشاركة</span>
        </button>
        <button
          type="button"
          className={saved ? "is-on" : ""}
          onClick={() => toggle(recipe.slug)}
          aria-pressed={saved}
          aria-label={`${saved ? "إلغاء حفظ" : "حفظ"} ${recipe.title}`}
        >
          <Bookmark size={25} fill={saved ? "currentColor" : "none"} />
          <span>{saved ? "محفوظة" : "حفظ"}</span>
        </button>
      </div>
      <div
        className="feed-info"
        onTouchEnd={(e) => doubleTap(e)}
        onDoubleClick={infoDouble}
      >
        <span className="feed-category">
          {recipe.category} · {index + 1} / {total}
        </span>
        <h2>{recipe.title}</h2>
        <p>
          {creatorById(recipe.creatorId)?.name} · 👁 {formatViews(source.views)}{" "}
          · اضغط مرتين للإعجاب ♥
        </p>
        <p className="feed-tip">
          اسحب من طرف الشاشة للتقليب · الصوت مفتوح على طول
        </p>
        <div className="feed-actions">
          <Link href={`/recipes/${recipe.slug}`}>الوصفة</Link>
          <a
            href={ytWatchUrl(source)}
            target="_blank"
            rel="noopener noreferrer"
          >
            يوتيوب ↗
          </a>
        </div>
      </div>
      {notice && (
        <p className="feed-notice" role="status">
          {notice.text}{" "}
          {notice.href && (
            <Link href={notice.href}>{notice.hrefLabel || "دخول"}</Link>
          )}
        </p>
      )}
      {sheet && (
        <ReelCommentsSheet
          slug={recipe.slug}
          title={recipe.title}
          onClose={() => setSheet(false)}
          onCountChange={(n) => setStats((s) => ({ ...s, commentCount: n }))}
        />
      )}
      <div className="feed-arrows">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => go(-1)}
          aria-label="المقطع السابق"
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => go(1)}
          aria-label="المقطع التالي"
        >
          <ChevronDown />
        </button>
      </div>
    </article>
  );
}

export default function WatchFeed({
  recipes,
  initialCategory = "",
  initialStart = "",
}: {
  recipes: Recipe[];
  initialCategory?: string;
  initialStart?: string;
}) {
  const [category, setCategory] = useState(initialCategory);
  const [shuffled, setShuffled] = useState<Recipe[] | null>(null);
  const [chipsVisible, setChipsVisible] = useState(true);
  const [chipsEpoch, setChipsEpoch] = useState(0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setShuffled(shuffleShorts(recipes));
  }, [recipes]);

  // الترشيحات بتختفي بعد 15 ثانية بالظبط من فتح الريلز.
  useEffect(() => {
    setChipsVisible(true);
    const timer = window.setTimeout(
      () => setChipsVisible(false),
      CHIPS_VISIBLE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [chipsEpoch]);

  const revealChips = useCallback(() => setChipsEpoch((e) => e + 1), []);

  const hidden = useHidden();
  const shorts = recipes.filter(
    (r) => r.sources.some((s) => s.kind === "short") && !hidden.has(r.slug),
  );
  const categories = Array.from(
    new Set(shorts.map((r) => r.category)),
  ).sort();
  const eligible = (shuffled || []).filter(
    (r) =>
      r.sources.some((s) => s.kind === "short") &&
      !hidden.has(r.slug) &&
      (!category || r.category === category),
  );
  const filtered = spreadShortCreators(
    eligible,
    !category ? initialStart : undefined,
  );

  return (
    <section className="feed-shell" aria-label="الشورتس">
      <div className="feed-top">
        <Link href="/" aria-label="العودة للرئيسية">
          ✕
        </Link>
        <h1>الشورتس</h1>
        <Link href="/videos">الفيديوهات</Link>
        <Link href="/kitchen/saved">♥ محفوظاتي</Link>
      </div>
      {!shuffled ? (
        <div className="feed-empty" role="status">
          بنجهز الشورتس…
        </div>
      ) : filtered.length ? (
        <div
          className="feed-scroll"
          key={category}
          aria-label="مقاطع الشورتس"
        >
          {filtered.map((r, i) => (
            <ShortSlide
              key={r.slug}
              recipe={r}
              source={r.sources.find((s) => s.kind === "short")!}
              index={i}
              total={filtered.length}
              categories={categories}
              category={category}
              setCategory={setCategory}
              chipsVisible={chipsVisible}
              revealChips={revealChips}
              muted={muted}
              setMuted={setMuted}
            />
          ))}
        </div>
      ) : (
        <div className="feed-empty">
          مفيش شورتس في التصنيف ده حاليًا.{" "}
          <button type="button" onClick={() => setCategory("")}>
            اختار الكل
          </button>
        </div>
      )}
    </section>
  );
}
