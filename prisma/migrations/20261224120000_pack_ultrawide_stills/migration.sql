-- Data migration: add ultrawide video and the extra stills to every pack and
-- fix the file order. Idempotent. The new files must exist in R2 before this
-- is deployed (scripts/sync-assets, scripts/publish-scene).
--
-- Only the scenes listed here get rows, because only their files are rendered
-- and uploaded: the seed scenes of content/products, and koi_pond, published
-- with the six file pack. koi_pond may not exist; then nothing happens for it.
-- A scene created in the admin keeps its own list, as does a listed scene that
-- no longer sells all six standard files.

WITH wanted(suffix, "sortOrder") AS (
  VALUES
    ('-1920x1080.mp4', 0),
    ('-2560x1440.mp4', 1),
    ('-3440x1440.mp4', 2),
    ('-3840x2160.mp4', 3),
    ('-1920x1080.png', 4),
    ('-2560x1440.png', 5),
    ('-3440x1440.png', 6),
    ('-3840x2160.png', 7),
    ('-art.mp4', 8),
    ('-art.png', 9)
)
INSERT INTO "ProductFile" ("id", "productId", "key", "sortOrder")
SELECT gen_random_uuid()::text, p."id", p."slug" || w.suffix, w."sortOrder"
FROM "Product" p
CROSS JOIN wanted w
WHERE p."slug" IN (
    'arminia', 'aurora', 'bielefeld', 'campfire', 'cologne', 'cologne_day',
    'fc_koeln', 'koi_pond', 'nyc', 'sakura', 'underwater'
  )
  -- and only while it still sells the standard files
  AND (
    SELECT count(*) FROM "ProductFile" x
    WHERE x."productId" = p."id" AND x."key" IN (
      p."slug" || '-1920x1080.mp4',
      p."slug" || '-2560x1440.mp4',
      p."slug" || '-3840x2160.mp4',
      p."slug" || '-1920x1080.png',
      p."slug" || '-art.mp4',
      p."slug" || '-art.png'
    )
  ) = 6
ON CONFLICT ("productId", "key") DO NOTHING;

-- Existing rows (conflicts above) get the new order.
UPDATE "ProductFile" f
SET "sortOrder" = w."sortOrder"
FROM "Product" p,
  (VALUES
    ('-1920x1080.mp4', 0),
    ('-2560x1440.mp4', 1),
    ('-3440x1440.mp4', 2),
    ('-3840x2160.mp4', 3),
    ('-1920x1080.png', 4),
    ('-2560x1440.png', 5),
    ('-3440x1440.png', 6),
    ('-3840x2160.png', 7),
    ('-art.mp4', 8),
    ('-art.png', 9)
  ) AS w(suffix, "sortOrder")
WHERE f."productId" = p."id"
  AND p."slug" IN (
    'arminia', 'aurora', 'bielefeld', 'campfire', 'cologne', 'cologne_day',
    'fc_koeln', 'koi_pond', 'nyc', 'sakura', 'underwater'
  )
  AND f."key" = p."slug" || w.suffix
  -- the scenes that sell the whole pack now
  AND (
    SELECT count(*) FROM "ProductFile" x
    WHERE x."productId" = p."id" AND x."key" IN (
      p."slug" || '-1920x1080.mp4',
      p."slug" || '-2560x1440.mp4',
      p."slug" || '-3440x1440.mp4',
      p."slug" || '-3840x2160.mp4',
      p."slug" || '-1920x1080.png',
      p."slug" || '-2560x1440.png',
      p."slug" || '-3440x1440.png',
      p."slug" || '-3840x2160.png',
      p."slug" || '-art.mp4',
      p."slug" || '-art.png'
    )
  ) = 10
  AND f."sortOrder" <> w."sortOrder";
