-- Existing databases were seeded with featured = false everywhere. These five
-- scenes are the home page's Popular list (and the hero target) today; the
-- JSON catalog now carries the flag, so fresh imports have it too.
UPDATE "Product" SET featured = true WHERE slug IN ('campfire', 'nyc', 'cologne', 'aurora', 'underwater');
