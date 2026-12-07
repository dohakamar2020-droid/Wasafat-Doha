CREATE TABLE IF NOT EXISTS "reel_likes" (
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "recipe_slug" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "reel_likes_user_id_recipe_slug_pk" PRIMARY KEY("user_id","recipe_slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reel_comments" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "recipe_slug" text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reel_likes_recipe_idx" ON "reel_likes" ("recipe_slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reel_comments_recipe_idx" ON "reel_comments" ("recipe_slug");
