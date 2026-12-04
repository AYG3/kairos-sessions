CREATE TABLE "organizations" (
    "id" UUID PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL
);
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");
-- This schema may be exposed through Supabase's Data API.
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
