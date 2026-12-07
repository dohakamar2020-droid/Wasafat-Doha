import { NextResponse } from "next/server";
import { desc, eq, count } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { reelComments, users } from "@/lib/db/schema";
import { currentUser } from "@/lib/auth";
import { sameOrigin, jsonBody, error, allowRequest } from "@/lib/http";

const slugPattern = /^[a-z0-9-]{1,100}$/;
const input = z.object({
  body: z.string().trim().min(1).max(600),
});

// إضافة تعليق على الريل — يتسجل باسم صاحبه ويظهر للكل.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!sameOrigin(req)) return error("الطلب غير مسموح.", 403);
  const { slug } = await params;
  if (!slugPattern.test(slug)) return error("مقطع غير صالح.");
  const db = getDb();
  if (!db) return error("التعليقات مش متاحة دلوقتي. جرّب بعد شوية.", 503);
  try {
    const user = await currentUser();
    if (!user) return error("سجّل دخول الأول.", 401);
    if (!(await allowRequest(req, "reel-comment", 15, 60)))
      return error("برّوح شوية… جرّب بعد ساعة.", 429);
    const p = input.safeParse(await jsonBody(req, 4000));
    if (!p.success) return error("اكتب تعليق من حرف لـ600 حرف.");
    const [created] = await db
      .insert(reelComments)
      .values({ userId: user.id, recipeSlug: slug, body: p.data.body })
      .returning({
        id: reelComments.id,
        body: reelComments.body,
        createdAt: reelComments.createdAt,
      });
    return NextResponse.json(
      {
        comment: {
          id: created.id,
          body: created.body,
          createdAt: created.createdAt.toISOString(),
          name: user.name,
          mine: true,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return error("التعليق متسجلش. جرّب مرة تانية.", 503);
  }
}

// حذف تعليقك — أو أي تعليق لو أنت أدمن.
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!sameOrigin(req)) return error("الطلب غير مسموح.", 403);
  const { slug } = await params;
  if (!slugPattern.test(slug)) return error("مقطع غير صالح.");
  const db = getDb();
  if (!db) return error("التعليقات مش متاحة دلوقتي.", 503);
  try {
    const user = await currentUser();
    if (!user) return error("سجّل دخول الأول.", 401);
    const p = z
      .object({ id: z.number().int().positive() })
      .safeParse(await jsonBody(req, 1000));
    if (!p.success) return error("بيانات غير صحيحة.");
    const target = await db
      .select({ id: reelComments.id, userId: reelComments.userId })
      .from(reelComments)
      .where(eq(reelComments.id, p.data.id))
      .limit(1);
    if (!target.length) return error("التعليق مش موجود.", 404);
    if (target[0].userId !== user.id && !user.isAdmin)
      return error("مش تقدر تحذف تعليق غيرك.", 403);
    await db.delete(reelComments).where(eq(reelComments.id, p.data.id));
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return error("التعليق اتحذفش. جرّب مرة تانية.", 503);
  }
}

// قراءة التعليقات لوحدها (مفيد للتحديث السريع).
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slugPattern.test(slug)) return error("مقطع غير صالح.");
  const db = getDb();
  if (!db)
    return NextResponse.json(
      { comments: [], commentCount: 0, available: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  try {
    const user = await currentUser();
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
    const [commentsRow] = await db
      .select({ value: count() })
      .from(reelComments)
      .where(eq(reelComments.recipeSlug, slug));
    return NextResponse.json(
      {
        comments: comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt.toISOString(),
          name: c.name,
          mine: c.userId === user?.id,
        })),
        commentCount: Number(commentsRow?.value ?? 0),
        available: true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return error("تعذّر تحميل التعليقات.", 503);
  }
}
