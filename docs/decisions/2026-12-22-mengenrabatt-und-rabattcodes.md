# Mengenrabatt und Rabattcodes

Datum: 2026-12-22. Zu [#68](https://github.com/jona1502/ascii_shop/issues/68).

## Entscheidung

- **Mengenrabatt statt Bundle-Produkt.** Der Betreiber legt unter `/admin/settings` Stufen fest, etwa „ab 3 Szenen 15 %, ab 5 Szenen 25 %“. Ohne Stufen ändert sich nichts. Damit braucht es kein eigenes Produkt, keine Zusage über später erscheinende Szenen, und Bestellungen speichern weiter einzelne Szenen.
- **Rabattcodes sind Promotion-Codes von Stripe**, als Schalter in den Einstellungen, ab Werk aus. Codes, Laufzeit und Einlösegrenzen pflegt man unter `/admin/discounts` oder im Stripe-Dashboard (Ergänzung vom 24.12.2026, siehe unten).

## Zählregel

- Gezählt wird jeder Eintrag im Warenkorb eines Checkouts. Tag und Nacht eines Motivs sind zwei Szenen und zählen als zwei.
- Frühere Bestellungen zählen nicht.
- Die höchste erreichte Stufe gilt für alle Szenen dieses Checkouts.
- Stufen: höchstens 5, ab 2 bis 40 Szenen, 1 bis 90 %. Anzahl und Prozentsatz müssen von Stufe zu Stufe steigen.

## Rechnung

- Die Regel steht in `lib/discount-rules.ts` und gilt für Warenkorb und Checkout.
- Jeder Preis wird einzeln gesenkt und auf den Cent abgerundet, zugunsten der Kundschaft. Kein Preis fällt unter 1 Cent. Der Rabatt drückt eine zahlbare Summe nicht unter 0,50 €, den Mindestbetrag von Stripe in Euro ([Währungen und Mindestbeträge](https://docs.stripe.com/currencies#minimum-and-maximum-charge-amounts)).
- Der Mengenrabatt steckt in den Positionspreisen der Checkout Session. Grund: Nach unserem Kenntnisstand lehnt Stripe `discounts` (vorgegebener Rabatt) zusammen mit `allow_promotion_codes` (Code durch die Kundschaft) ab; die gelesenen Dokumentationsseiten sagen es nicht ausdrücklich. Gesenkte Positionspreise kommen ohne `discounts` aus, so lassen sich beide Rabatte kombinieren.
- **Ein Code wirkt zusätzlich zum Mengenrabatt**, auf die bereits gesenkte Summe.
- Der Checkout bekommt die angezeigte Summe mit. Ist die neue Summe höher (Preis oder Stufen geändert), wird nichts an Stripe geschickt, und der Warenkorb zeigt die neue Summe.

## Webhook und gespeicherte Werte

- Akzeptiert wird nur, was Stripe in `total_details.amount_discount` der signierten Session meldet: Positionssumme minus diesen Betrag muss genau `amount_total` sein.
- Ein Code über 100 % endet mit `payment_status = no_payment_required` und Summe 0, ohne Payment Intent ([kostenlose Bestellungen](https://docs.stripe.com/payments/checkout/no-cost-orders)). Die Bestellung gilt als bezahlt und wird geliefert. Erstatten lässt sie sich nicht.
- Der Code-Rabatt wird im Verhältnis der Preise auf die Szenen verteilt, Restcents nach größtem Rest. `OrderItem.price` ist, was die Szene wirklich gekostet hat, `OrderItem.listPrice` der Preis ohne Rabatt. An der Bestellung stehen `discount`, `codeDiscount`, `discountCode` und `discountPercent`. Alle Spalten sind optional und bleiben ohne Rabatt leer.
- Umsatz, Exporte und Erstattungen rechnen mit dem gezahlten Betrag. Es lässt sich nie mehr erstatten, als gezahlt wurde. Freie Bestellungen fehlen in der Auswertung nach Land und Steuersatz.
- Der Name des Codes wird bei Stripe nachgefragt. Gelingt das nicht, bleibt er leer, die Bestellung wird trotzdem angelegt.

## Darstellung und Rechtliches

Der Warenkorb zeigt Summe vor Rabatt, Rabatt und Summe sowie, wie viele Szenen zur nächsten Stufe fehlen. Durchgestrichene „frühere Preise“ gibt es nicht: Ein Mengenrabatt ist eine Bedingung, keine Preissenkung. Ob diese Darstellung und die Hinweise auf der Hilfeseite den Preisangabenregeln genügen, ist noch rechtlich zu prüfen. Ebenso zu klären ist mit dem Steuerberater, wie Rabatte und kostenlose Bestellungen zu behandeln sind.

## Grenzen

- Die Preise der Produktseiten nennen den Mengenrabatt nicht. Er erscheint im Warenkorb und auf der Hilfeseite.
- Codes, die im Dashboard auf bestimmte Produkte beschränkt sind, greifen nicht, weil der Shop die Positionen je Checkout neu anlegt.
- Auch ein Code kann nur einen Rest von 0 € oder mindestens 0,50 € bezahlbar lassen. Was Stripe dazwischen anzeigt, ist nicht erprobt.

## Ergänzung 24.12.2026: Verwaltung im Admin und Aktionsbanner

- **Codes legt man auch im Admin an.** `/admin/discounts` erzeugt je Code einen Gutschein (`percent_off`, `duration: once`) und einen Promotion-Code, listet alle Codes und schaltet sie ab oder wieder ein. **Stripe bleibt die einzige Quelle**, die Datenbank hat keine Kopie. Idempotency Keys verhindern doppeltes Anlegen; scheitert der Promotion-Code, wird der Gutschein gelöscht.
- Damit braucht ein eingeschränkter Key Schreibrecht auf Coupons und Promotion Codes.
- **Aktionsbanner:** Schalter, Text und Id des Promotion-Codes stehen in der Tabelle `Setting`. Der Zustand des Codes wird etwa eine Minute im Speicher des Prozesses gehalten. Keine Seite wartet länger als 800 ms darauf, das Banner wird nachgestreamt, und im Zweifel bleibt es aus.
- Für Promotion-Codes ist der Bezahlablauf unverändert.

## Ergänzung 24.12.2026: Codes nur für die erste Bestellung

### Warum nicht `first_time_transaction`

Ist kein `customer` angegeben, gilt der Kauf für Stripe als erstmalig, auch für Gäste ([Limit by first-time order](https://docs.stripe.com/payments/checkout/discounts#limit-by-first-time-order)). Der Shop übergibt nie einen `customer`. Die Option begrenzt hier also nichts.

### Entscheidung

- Ein solcher Code ist **nur ein Gutschein** mit Id `first-order-<CODE>` und Metadaten (`kind`, `code`, `active`), ohne Promotion-Code. Stripe unterscheidet: Gutscheine wendet das System an, Promotion-Codes gibt die Kundschaft ein ([Coupons versus promotion codes](https://docs.stripe.com/billing/subscriptions/coupons#coupons-versus-promotion-codes)). Ablauf (`redeem_by`), Einlösegrenze (`max_redemptions`) und Zähler führt Stripe; abgeschaltet wird über `active`, weil Gutscheine sich nur löschen lassen. Stripe bleibt die einzige Quelle.
- Der Shop prüft Anmeldung und Bestellhistorie und übergibt `discounts: [{ coupon }]` ohne `allow_promotion_codes`.
- **Gewöhnliche Codes bleiben auf der Zahlungsseite.** Sie im Warenkorb anzunehmen hieße, Mindestbeträge, Beschränkungen und Festbeträge nachzubauen.
- Angezeigt wird ein Rabatt, der je Position einzeln abgerundet ist. Er ist höchstens so groß wie der von Stripe, die Kundschaft zahlt also nie mehr als angezeigt. Weicht Stripes `amount_total` nach oben ab, lässt der Shop die Sitzung verfallen.
- **Parallele Checkouts:** je Konto läuft nur eine Anfrage zugleich (Zähler in `RateLimit`), offene Sitzungen mit dem Rabatt werden verfallen gelassen ([expire](https://docs.stripe.com/api/checkout/sessions/expire)), eine gerade abgeschlossene Sitzung sperrt, und neue laufen nach 31 Minuten ab (Stripe erlaubt 30 Minuten bis 24 Stunden, [expires_at](https://docs.stripe.com/api/checkout/sessions/create#create_checkout_session-expires_at)).
- **Der Webhook prüft die Berechtigung nicht.** Was bezahlt ist, wird gespeichert und geliefert. Der Name des Codes kommt aus den Metadaten.
- Raten ist begrenzt: 10 Versuche je 15 Minuten und Netz oder Konto, 300 insgesamt.

### Was möglich bleibt

- Neues Konto mit anderer Adresse.
- Wer eine Zahlungsseite mit Rabatt offen hat, kann innerhalb ihrer 31 Minuten zuerst eine andere ohne Code bezahlen und danach die mit Rabatt. Der Rabatt gilt dann für die zweite Bestellung, aber weiterhin nur einmal.
- Mehr Einlösungen als `max_redemptions`, falls Stripe erst bei Zahlung zählt und viele Sitzungen offen sind (nicht geprüft).

### Nur mit Test-Key zu bestätigen

Dass Stripe ein Gutschein-Kürzel nicht als Code auf der Zahlungsseite annimmt, die Rundung des Prozentrabatts, wann `times_redeemed` steigt, dass `valid` nach Ablauf und Grenze `false` wird, `customer_email` fest vorbelegt ist und das Auflisten und Verfallen der Sitzungen wie erwartet wirkt.
