-- Additive: the old image neither reads nor writes the column.
ALTER TABLE "Order" ADD COLUMN "downloadsRevokedAt" TIMESTAMP(3);

-- Orders whose links were revoked and never renewed stay blocked in the account.
UPDATE "Order" AS o
SET "downloadsRevokedAt" = latest."revokedAt"
FROM (
  SELECT DISTINCT ON (i."orderId") i."orderId", l."revokedAt"
  FROM "DownloadLink" l
  JOIN "OrderItem" i ON i."id" = l."orderItemId"
  ORDER BY i."orderId", l."createdAt" DESC, l."revokedAt" DESC NULLS LAST
) AS latest
WHERE o."id" = latest."orderId" AND latest."revokedAt" IS NOT NULL;
