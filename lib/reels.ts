// ثوابت واجهة الريلز — مفروضة في الاختبارات عشان متتسهاش بالصدفة.
export const CHIPS_VISIBLE_MS = 15000;

// الفيديو في الريلز بيفتح بالصوت (mute=0) مش مكتوم —
// mute=1 بيتبعث بس لو المستخدم كتم الصوت بنفسه.
export function reelEmbedSrc(ytId: string, muted = false): string {
  return `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&mute=${muted ? 1 : 0}&rel=0&playsinline=1&enablejsapi=1`;
}
