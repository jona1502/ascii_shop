# Zahlungsarten und verzögerte Zahlungen

Datum: 2026-12-22

## Gebühren bei 3 € je Bestellung

Stand 22.12.2026, deutsche Preisseiten von Stripe: [stripe.com/de/pricing](https://stripe.com/de/pricing) und [stripe.com/de/pricing/local-payment-methods](https://stripe.com/de/pricing/local-payment-methods). Gerechnet auf 3,00 € in Euro, ohne Währungsumrechnung (sonst 2 % zusätzlich).

| Zahlungsart | Preis laut Seite | bei 3,00 € | wenn etwas schiefgeht |
|---|---|---|---|
| Karte, Standard aus dem EWR (auch Apple Pay, Google Pay) | 1,5 % + 0,25 € | 0,30 € | Gebühr für Streitfälle: nicht auf diesen Seiten gefunden |
| Karte, Premium aus dem EWR | 2,8 % + 0,25 € | 0,33 € | |
| Karte aus dem Vereinigten Königreich | 2,5 % + 0,25 € | 0,33 € | |
| Andere ausländische Karte | 3,15 % + 0,25 € | 0,34 € | |
| Link | 1,5 % + 0,25 €, Premium 2,8 % + 0,25 € | 0,30 € bzw. 0,33 € | wie Karte |
| SEPA-Lastschrift | 0,35 € | 0,35 € | 3,50 € je fehlgeschlagener Zahlung, 15,00 € je angefochtener |
| PayPal | 0,2 % + 0,10 € **zuzüglich PayPal-Gebühren** | **nicht bestimmbar** | Gebühr für Streitfälle: nicht auf diesen Seiten gefunden |
| Klarna (Deutschland, Österreich, Schweiz, Belgien, Niederlande) | 2,99 % + 0,35 € | 0,44 € | 20,00 € je erfolgloser Zahlungsanfechtung |

- Der Anteil von Stripe an einer PayPal-Zahlung wären 0,11 €. Die Gebühr von PayPal selbst steht nicht auf der Seite und wird hier nicht geschätzt. Sie steht bei PayPal und muss vor dem Einschalten gelesen werden.
- Die Übersichtsseite nennt für Klarna ohne Länderangabe „5,99 % + 0,30 €“. Die Detailseite ordnet diesen Satz den USA und Kanada zu und nennt für Deutschland 2,99 % + 0,35 €.
- Erstattungen kosten laut Stripe nichts (außer bei Banküberweisungen), die ursprünglichen Gebühren kommen aber nicht zurück.
- Stripe kann laut Preisseite lokale Methoden wie Klarna befristet zu reduzierten Gebühren selbst aktivieren. Der Shop bietet trotzdem nur an, was in `STRIPE_PAYMENT_METHODS` steht.

## Empfehlung

- **Karte** bleibt. Apple Pay und Google Pay gehören dazu: Apple Pay braucht im gehosteten Checkout laut Stripe keine Einrichtung, Google Pay wird im Dashboard bei den Zahlungsmethoden aktiviert. Eine Domain muss nur für eingebettete Formulare registriert werden, die der Shop nicht nutzt. Ob die Wallets erscheinen, hängt vom Gerät der Kundschaft ab.
- **PayPal** einschalten, sobald die PayPal-Gebühr gelesen und bei 3 € tragbar ist. Viele Kunden in Deutschland erwarten es, und die Zahlung wird sofort bestätigt.
- **Link** ist unbedenklich (Preis wie Karte, sofort bestätigt), bringt aber wenig.
- **SEPA-Lastschrift** nicht einschalten. Sie ist teurer als die Karte, eine einzige geplatzte Lastschrift kostet mehr als eine Bestellung bringt, eine Rücklastschrift lässt sich acht Wochen lang ohne Begründung und ohne Widerspruch auslösen, und die Lieferung wartet mindestens sechs Werktage.
- **Klarna** nicht einschalten. Rund 15 % Gebühr und 20 € je verlorenem Streit passen nicht zu 3 €.

Der Shop verarbeitet verzögerte Zahlungen trotzdem, damit keine dieser Entscheidungen beim Ändern der Einstellung zu bezahlten Bestellungen ohne Lieferung führt.

## Einstellung: Umgebungsvariable statt Admin

`STRIPE_PAYMENT_METHODS` steht in der `.env` neben Key, Webhook-Secret und Live-Schalter.

- Eine Zahlungsart gehört zur Einrichtung bei Stripe: erst die Webhook-Ereignisse und die Aktivierung im Dashboard, dann die Variable.
- Der Admin hat noch keine zweite Anmeldestufe. Eine übernommene Sitzung soll nicht ändern können, wie Geld angenommen wird.
- Ein älteres Image kennt die Variable nicht und bietet nur Karte an.
- Nachteil: Ändern braucht einen Neustart des Containers. Was eingestellt ist, zeigt die Health-Seite.

## Ungültige oder nicht aktivierte Zahlungsarten

Die Karte wird immer angeboten, der Checkout fällt wegen einer Zusatzmethode nie aus.

- Ein unbekannter Eintrag wird nie an Stripe geschickt.
- Eine bekannte, aber nicht aktivierte Methode lässt Stripe stillschweigend weg, weil `allowed_payment_method_types` nur filtert. Der Shop vergleicht die Antwort mit der Liste.
- Lehnt Stripe die Anfrage mit den Zusatzmethoden ab, wird sie einmal nur mit Karte wiederholt.

In allen drei Fällen geht eine Mail an den Betreiber, höchstens einmal am Tag je Art des Problems und bei weggelassenen Methoden je Methode. Eine weggelassene Methode kann auch an Betrag oder Währung liegen.

## Ausstehende Zahlungen

- Eine unbezahlte Sitzung wird als Bestellung mit Status `PENDING` gespeichert. Sie gibt keine Downloads und zählt in keinem Umsatz und keiner Statistik.
- Schlägt die Zahlung fehl, bleibt der Status und `paymentFailedAt` wird gesetzt. Ein neuer Status im Enum hätte ältere Images beim Lesen solcher Zeilen scheitern lassen. Gelöscht wird nichts, damit man den Fall nachvollziehen kann.
- Geld schlägt Fehlermeldung: Eine Bestätigung nach einem Fehlschlag liefert aus.
- Erstattung und Streitfall vor der Bestätigung werden vermerkt, ändern aber den Status nicht. Stripe erlaubt Erstattungen einer noch laufenden Lastschrift, und eine Teilerstattung hätte sonst die Downloads geöffnet.
- Mit der Bestätigung wird `createdAt` auf den Zeitpunkt des Geldeingangs gesetzt, wie bei Kartenzahlungen. So ändert sich ein bereits gemeldeter Zeitraum nicht nachträglich. Der Zeitpunkt der Zustimmung bleibt in `consentAt`.
- Der Warenkorb wird schon beim Abschluss des Checkouts geleert, nicht erst mit der Bestätigung. Sonst bezahlt man leicht ein zweites Mal. Nach einem Fehlschlag legt man die Pakete neu in den Warenkorb.

## Grenzen

- Kundinnen und Kunden bekommen keine Mail über eine ausstehende oder fehlgeschlagene Zahlung. Gäste sehen den Stand nur auf der Erfolgsseite.
- Schlägt eine Erstattung nachträglich fehl (`refund.failed`), muss man die Bestellung weiter von Hand korrigieren. Bei Methoden außer Karte schlägt eine Erstattung auch fehl, wenn das Stripe-Guthaben nicht reicht.
- PayPal und Klarna können eine Zahlung mehrfach anfechten. Der Shop verfolgt weiter nur einen Streitfall je Bestellung.
- Ob für die Umsatzsteuer der Geldeingang der richtige Zeitpunkt ist, mit dem Steuerberater klären.
