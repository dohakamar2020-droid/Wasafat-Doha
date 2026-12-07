import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { reelLikes } from "@/lib/db/schema";
import { currentUser } from "@/lib/auth";
import { sameOrigin, error, allowRequest } from "@/lib/http";

const slugPattern = /^[a-z0-9-]{1,100}$/;

// تبديل إعجاب المستخدم على المقطع — يتسجل في القاعدة ويظهر للكل.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!sameOrigin(req)) return error("الطلب غير مسموح.", 403);
  const { slug } = await params;
  if (!slugPattern.test(slug)) return error("مقطع غير صالح.");
  const db = getDb();
  if (!db) return error("الإعجاب مش متاح دلوقتي. جرّب بعد شوية.", 503);
  try {
    const user = await currentUser();
    if (!user) return error("سجّل دخول الأول.", 401);
    if (!(await allowRequest(req, "reel-like", 60, 60)))
      return error("برّوح شوية… جرّب بعد ساعة.", 429);
    const existing = await db
      .select({ userId: reelLikes.userId })
      .from(reelLikes)
      .where(
        and(eq(reelLikes.recipeSlug, slug), eq(reelLikes.userId, user.id)),
      )
      .limit(1);
    if (existing.length) {
      await db
        .delete(reelLikes)
        .where(
          and(eq(reelLikes.recipeSlug, slug), eq(reelLikes.userId, user.id)),
        );
    } else {
      await db.insert(reelLikes).values({
        userId: user.id,
        recipeSlug: slug,
      });
    }
    const [likesRow] = await db
      .select({ value: count() })
      .from(reelLikes)
      .where(eq(reelLikes.recipeSlug, slug));
    return NextResponse.json(
      {
        likes: Number(likesRow?.value ?? 0),
        likedByMe: !existing.length,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return error("الإعجاب متسجلش. جرّب مرة تانية.", 503);
  }
}
