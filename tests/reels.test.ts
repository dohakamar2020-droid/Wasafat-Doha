import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFile, readdir } from "node:fs/promises";
import { count, eq } from "drizzle-orm";
import * as schema from "../lib/db/schema";
import { CHIPS_VISIBLE_MS, reelEmbedSrc } from "../lib/reels";
import { safeNextPath } from "../lib/safe-next";
import { ShortSlide } from "../components/WatchFeed";
import { recipes } from "../lib/data";

// tsx بيحوّل الـ JSX لـ React.createElement الكلاسيكي من غير import —
// نفس منهج tests/chat-popup.test.ts.
Object.assign(globalThis, { React });

const short = recipes.find((r) => r.sources.some((s) => s.kind === "short"))!;
const source = short.sources.find((s) => s.kind === "short")!;

test("reels open with sound, preference chips hide after exactly 15s", () => {
  assert.equal(CHIPS_VISIBLE_MS, 15000);
  const src = reelEmbedSrc(source.ytId);
  assert.match(src, /autoplay=1/);
  assert.match(src, /mute=0/);
  assert.doesNotMatch(src, /mute=1/);
  // كتم الصوت بيتطلب صراحة من المستخدم.
  assert.match(reelEmbedSrc(source.ytId, true), /mute=1/);
});

test("reels chips visibility and engagement controls render in the feed slide", () => {
  const props = {
    recipe: short,
    source,
    index: 0,
    total: 3,
    categories: ["فطار", "عشاء وسندويشات"],
    category: "",
    setCategory: () => {},
    chipsVisible: true,
    revealChips: () => {},
    muted: false,
    setMuted: () => {},
  };
  const html = renderToStaticMarkup(React.createElement(ShortSlide, props));
  // الترشيحات ظاهرة في الـ15 ثانية الأولى.
  assert.match(html, /feed-first-categories/);
  assert.match(html, /عشاء وسندويشات/);
  // شريط التفاعلات: إعجاب + تعليقات + مشاركة.
  assert.match(html, /feed-rail/);
  assert.match(html, /aria-label="إعجاب /);
  assert.match(html, /aria-label="التعليقات \(/);
  assert.match(html, /aria-label="مشاركة /);
  // الفيديو لسه على البلايستر قبل الفتح — الصوت مش مكتوم في المصدر.
  assert.match(html, /feed-poster/);

  const hidden = renderToStaticMarkup(
    React.createElement(ShortSlide, { ...props, chipsVisible: false }),
  );
  assert.doesNotMatch(hidden, /feed-first-categories/);
  assert.match(hidden, /feed-chips-reveal/);
});

test("login next stays inside the site", () => {
  assert.equal(safeNextPath(null), "/kitchen");
  assert.equal(safeNextPath("", "/watch"), "/watch");
  assert.equal(safeNextPath("/watch?start=x"), "/watch?start=x");
  assert.equal(safeNextPath("//evil.com"), "/kitchen");
  assert.equal(safeNextPath("/\\evil.com"), "/kitchen");
  assert.equal(safeNextPath("https://evil.com"), "/kitchen");
  assert.equal(safeNextPath("javascript:alert(1)"), "/kitchen");
});

test("reel likes and comments persist server-side and read publicly", async () => {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  try {
    for (const file of (await readdir("drizzle"))
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const text = await readFile(`drizzle/${file}`, "utf8");
      for (const statement of text.split("--> statement-breakpoint"))
        if (statement.trim()) await pg.exec(statement);
    }
    await db.insert(schema.creators).values({
      id: "nadia",
      name: "نادية",
      style: "x",
      tagline: "x",
      channelHint: "x",
    });
    await db.insert(schema.recipes).values({
      slug: "three-potatoes",
      title: "three potatoes",
      creatorId: "nadia",
      category: "x",
      why: "x",
      stage: "published",
    });
    const [u] = await db
      .insert(schema.users)
      .values({
        name: "سارة",
        email: "sara@example.test",
        passwordHash: "x",
      })
      .returning({ id: schema.users.id });

    // إعجاب متسجَّل — يتكرر مرة واحدة بس لكل مستخدم (PK مركّب).
    await db
      .insert(schema.reelLikes)
      .values({ userId: u.id, recipeSlug: "three-potatoes" });
    await assert.rejects(() =>
      db
        .insert(schema.reelLikes)
        .values({ userId: u.id, recipeSlug: "three-potatoes" }),
    );
    const [likesRow] = await db
      .select({ value: count() })
      .from(schema.reelLikes)
      .where(eq(schema.reelLikes.recipeSlug, "three-potatoes"));
    assert.equal(Number(likesRow.value), 1);

    // إعجاب مستخدم تاني بيزيد العدد العام.
    const [u2] = await db
      .insert(schema.users)
      .values({
        name: "أحمد",
        email: "ahmed@example.test",
        passwordHash: "x",
      })
      .returning({ id: schema.users.id });
    await db
      .insert(schema.reelLikes)
      .values({ userId: u2.id, recipeSlug: "three-potatoes" });
    const [likesRow2] = await db
      .select({ value: count() })
      .from(schema.reelLikes)
      .where(eq(schema.reelLikes.recipeSlug, "three-potatoes"));
    assert.equal(Number(likesRow2.value), 2);

    // تعليق بيتخزن باسم صاحبه ويظهر في القراءة العامة (join على users).
    await db.insert(schema.reelComments).values({
      userId: u.id,
      recipeSlug: "three-potatoes",
      body: "بالظبط كده!",
    });
    const rows = await db
      .select({
        body: schema.reelComments.body,
        name: schema.users.name,
      })
      .from(schema.reelComments)
      .innerJoin(schema.users, eq(schema.reelComments.userId, schema.users.id))
      .where(eq(schema.reelComments.recipeSlug, "three-potatoes"));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].body, "بالظبط كده!");
    assert.equal(rows[0].name, "سارة");
  } finally {
    await pg.close();
  }
});
