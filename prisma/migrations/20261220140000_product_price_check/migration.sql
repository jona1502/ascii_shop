-- A scene must never be sold for nothing or for a negative amount.
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positive" CHECK ("price" > 0);
