-- Additive only: the previous image neither reads nor writes these columns,
-- and its inserts get the defaults, so a rollback keeps working.
ALTER TABLE "Category" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Category" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Category" ADD COLUMN "coverScene" TEXT;

-- The home page had these pictures fixed in code.
UPDATE "Category" SET "coverScene" = 'aurora' WHERE "slug" = 'nature';
UPDATE "Category" SET "coverScene" = 'cologne_day' WHERE "slug" = 'cities';
UPDATE "Category" SET "coverScene" = 'arminia' WHERE "slug" = 'football';
