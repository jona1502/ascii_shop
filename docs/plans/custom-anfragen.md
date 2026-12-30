# Plan: Individuelle Wallpaper bestellen

Stand: 2026-12-30. Gebaut, aber noch nicht gemergt und nicht ausgerollt. Die Hinweise zu Recht und Steuern ersetzen keine Beratung.

Ziel: Kunden bestellen ein eigenes Motiv, zum Beispiel ihre Stadt, ihr Haustier oder ihr Auto, und zahlen sofort. In ihrem Konto gibt es dazu einen Chat mit dem Betreiber. Darüber läuft alles, auch die fertigen Dateien.

## Entscheidungen des Betreibers (2026-12-30)

- Vorerst 9,99 € je Motiv.
- Der Kunde zahlt direkt bei der Bestellung.
- **Ein ganz einfacher Chat:** beide Seiten schicken Nachrichten und Dateien hin und her, sonst nichts. Keine Vorschau-Stufe, kein Bestätigen, kein eigenes Liefern.
- Die fertigen Wallpaper kommen als Dateien im Chat, unverändert.

Damit entfallen gegenüber dem ersten Stand: die Status „Preview“ und „Approved“, das private Paket als `Product`, `scripts/publish-scene --private`, die Lieferung im Admin, die Download-Mail und die Einträge unter „My wallpapers“.

Daraus folgt: Bestellen geht nur mit Konto und bestätigter Adresse.

## Ablauf

1. `/custom` erklärt das Angebot. Angemeldet füllt der Kunde Motivart, Beschreibung und Bildschirm aus, bestätigt die Rechte am Motiv und die Zustimmung und zahlt über Stripe.
2. Der Webhook legt eine normale Bestellung an und öffnet den Auftrag. Der Kunde bekommt die Bestellbestätigung mit dem Link zum Chat, der Betreiber eine Nachricht.
3. Unter `/account/custom/[id]` und `/admin/custom/[id]` schreiben beide im selben Chat und hängen Dateien an. Der Kunde kommt über „Orders“ in seinem Konto dorthin: Der Auftrag ist eine Bestellung wie jede andere, mit Motiv, Beschreibung, Bildschirm, Stand und „Open the chat“. Der Betreiber sieht neben dem Chat Kunde, Wunsch und Zahlung.
4. Der Betreiber schickt die fertigen Dateien in den Chat und klickt „Mark as done“. „Reopen“ nimmt das zurück.

## Datenmodell

- `CustomOrder`: `userId` (optional, `SetNull`), `motif`, `description`, `screen`, `priceCents`, `status`, `orderId` (optional, eindeutig), `stripeSessionId` (optional, eindeutig), `customerReadAt`, `shopReadAt`, `lastMessageAt`, `deliveredAt`
- `CustomMessage`: Auftrag, `author` (`CUSTOMER` oder `SHOP`), Text, Zeitpunkt
- `CustomAttachment`: Nachricht, Schlüssel im privaten Bucket, Name, Typ, Größe

| Status | Bedeutung | Übergang durch |
|---|---|---|
| `DRAFT` | Ausgefüllt, nicht bezahlt | Kunde |
| `IN_PROGRESS` | Bezahlt, in Arbeit | Webhook, oder Betreiber mit „Reopen“ |
| `DELIVERED` | Erledigt („Done“), Schreiben geht weiter | Betreiber |

Jeder Wechsel ist ein `updateMany` mit Bedingung auf den alten Status. Erstattung und Streitfall stehen an der `Order`, der Chat bleibt danach lesbar, neue Nachrichten des Kunden sind gesperrt.

## Regeln

- **Preis nur vom Server** (`customPriceCents = 999` in `lib/custom-order-rules.ts`). Keine Rabatte, keine Codes, nur Karte.
- **Eine Bestellung wie jede andere:** Position mit Szene `custom_<id>`, Paket `komplett`, Name „Custom wallpaper“. So laufen Erstattung, Berichte und Exporte weiter. Zu dieser Szene gibt es kein Produkt, also nie Download-Links und nichts im Warenkorb.
- **Eine Bestellmail:** die Bestätigung mit Verkäufer, Zustimmung, Rechtstexten und Link zum Chat. „Resend“ schickt sie erneut, mit den Rechtstexten nur, wenn die erste nie rausging.
- **Doppelt zahlen verhindern:** eine offene Stripe-Sitzung je Auftrag, vorherige zuerst beenden. Ein zweites Zahlungsereignis zum selben Auftrag warnt den Betreiber.
- **Zugriff:** Nur der Besitzer und Admins sehen Auftrag, Chat und Anhänge. Fremde Aufträge ergeben 404. Ist die Zahlung keinem oder einem anderen Konto zugeordnet (Adresse während der Zahlung geändert), steht die Bestellung trotzdem unter „Orders“ des Bestellers, die Angaben zum Auftrag sieht nur dieser.
- **Mails bei Nachrichten** nennen nur den Link, nie den Text. Höchstens eine Mail, solange der Empfänger nicht gelesen hat. „Mark as done“ schickt nichts.
- **Dateien des Kunden:** JPEG, PNG, WebP bis 10 MB, höchstens 4 je Nachricht, Typ am Inhalt geprüft, neu kodiert, damit Ortsdaten verschwinden.
- **Dateien des Betreibers:** PNG, JPEG, WebP, MP4, ZIP bis 500 MB, höchstens 12 je Nachricht, direkt vom Browser nach R2, unverändert. Der Server prüft Größe und Typ, bevor er sie anhängt. Der Dateiname bleibt für den Download erhalten.
- **Speicher:** privater Bucket unter `custom-orders/<auftrag>/`. Was zu keiner Nachricht gehört, steht in `PendingFile` und geht mit dem täglichen Aufräumlauf.
- **Text im Chat** bleibt Text: kein HTML, Links werden nicht anklickbar gemacht.
- **Schalter** „Custom orders“ in den Einstellungen, ab Werk aus. Aus heißt: keine neuen Aufträge, laufende Chats funktionieren weiter. Dazu eine Obergrenze für offene Aufträge.
- **Nicht angenommen** werden Vereinswappen, Logos, Figuren aus Filmen und Spielen, erkennbare Personen und fremde Kunstwerke. Dann lehnt der Betreiber ab und erstattet.

Der Ablauf für den Betreiber steht im [Betriebshandbuch](../betrieb.md#individuelle-wallpaper).

## Vor dem Einschalten zu klären

**Anwalt**

1. Kunden können vermutlich bis zur Lieferung widerrufen. Die Ausnahme für Einzelanfertigungen in [§ 312g Abs. 2 Nr. 1 BGB](https://www.gesetze-im-internet.de/bgb/__312g.html) nennt nur Waren. Gilt das Motiv als digitaler Inhalt oder als Dienstleistung, und wird geleistete Arbeit bezahlt?
2. Der Zustimmungstext für individuelle Aufträge ist ein eigener Entwurf. Der Text aus dem Warenkorb passt nicht, weil die Lieferung nicht sofort beginnt.
3. AGB ergänzen: Ablauf, Änderungen, Nutzungsrecht, Rechte am Motiv, Ablehnung mit Erstattung.
4. Löschfristen für Chat und Anhänge.

**Betreiber**

- Der Text auf der Seite verspricht die Zusammenarbeit im Chat und keine unbegrenzten Änderungen.
- Stripe im Livebetrieb (#39), Impressum und Datenschutz (#35).
