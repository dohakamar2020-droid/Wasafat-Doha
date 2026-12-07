import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { reelComments, reelLikes, users } from "@/lib/db/schema";
import { currentUser } from "@/lib/auth";

const slugPattern = /^[a-z0-9-]{1,100}$/;

// بيانات الريل عامة للكل: عدد الإعجابات والتعليقات بلا تسجيل دخول.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slugPattern.test(slug))
    return NextResponse.json(
      { error: "مقطع غير صالح." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  const db = getDb();
  if (!db)
    return NextResponse.json(
      {
        likes: 0,
        likedByMe: false,
        commentCount: 0,
        comments: [],
        available: false,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  try {
    const user = await currentUser();
    const [likesRow] = await db
      .select({ value: count() })
      .from(reelLikes)
      .where(eq(reelLikes.recipeSlug, slug));
    const [commentsRow] = await db
      .select({ value: count() })
      .from(reelComments)
      .where(eq(reelComments.recipeSlug, slug));
    const likedByMe = user
      ? (
          await db
            .select({ userId: reelLikes.userId })
            .from(reelLikes)
            .where(
              and(
                eq(reelLikes.recipeSlug, slug),
                eq(reelLikes.userId, user.id),
              ),
            )
            .limit(1)
        ).length > 0
      : false;
    const comments = await db
      .select({
        id: reelComments.id,
        body: reelComments.body,
        createdAt: reelComments.createdAt,
        name: users.name,
        userId: reelComments.userId,
      })
      .from(reelComments)
      .innerJoin(users, eq(reelComments.userId, users.id))
      .where(eq(reelComments.recipeSlug, slug))
      .orderBy(desc(reelComments.createdAt))
      .limit(100);
    return NextResponse.json(
      {
        likes: Number(likesRow?.value ?? 0),
        likedByMe,
        commentCount: Number(commentsRow?.value ?? 0),
        comments: comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt.toISOString(),
          name: c.name,
          mine: c.userId === user?.id,
        })),
        available: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "تعذّر تحميل تفاعلات الريل." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
