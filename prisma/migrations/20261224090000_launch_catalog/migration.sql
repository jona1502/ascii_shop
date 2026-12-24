-- Data migration for the launch catalog. The files of "sakura" must be in R2
-- before this is deployed (scripts/sync-assets).
--
-- An empty catalog stays empty: the server imports content/products only into
-- an empty table, and that import brings the same state.

-- Club names are not cleared yet (issue #45): out of the shop, not deleted.
-- Orders and files stay. The category disappears with its last visible scene.
UPDATE "Product"
SET "status" = 'DRAFT', "updatedAt" = now()
WHERE "slug" IN ('fc_koeln', 'arminia') AND "status" = 'COMING_SOON';

-- Room for the new scene after "underwater".
UPDATE "Product"
SET "sortOrder" = "sortOrder" + 1
WHERE "sortOrder" > (SELECT "sortOrder" FROM "Product" WHERE "slug" = 'underwater')
  AND NOT EXISTS (SELECT 1 FROM "Product" WHERE "slug" = 'sakura');

INSERT INTO "Product"
  ("id", "slug", "name", "description", "categoryId", "status", "price", "featured", "sortOrder", "updatedAt")
SELECT
  gen_random_uuid()::text, 'sakura', 'Sakura',
  'Petals drift from an old cherry tree beside a moonlit lake.',
  u."categoryId", 'LIVE', 300, true, u."sortOrder" + 1, now()
FROM "Product" u
WHERE u."slug" = 'underwater'
ON CONFLICT ("slug") DO NOTHING;

-- Only for a scene without files, so one made in the admin keeps its own.
INSERT INTO "ProductFile" ("id", "productId", "key", "sortOrder")
SELECT gen_random_uuid()::text, p."id", 'sakura' || f.suffix, f."sortOrder"
FROM "Product" p
CROSS JOIN (VALUES
    ('-1920x1080.mp4', 0),
    ('-2560x1440.mp4', 1),
    ('-3840x2160.mp4', 2),
    ('-1920x1080.png', 3),
    ('-art.mp4', 4),
    ('-art.png', 5)
  ) AS f(suffix, "sortOrder")
WHERE p."slug" = 'sakura'
  AND NOT EXISTS (SELECT 1 FROM "ProductFile" x WHERE x."productId" = p."id");
