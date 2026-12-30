# Plan: Individuelle Wallpaper bestellen

Stand: 2026-12-30. Gebaut sind alle fünf Pull Requests. Die Hinweise zu Recht und Steuern ersetzen keine Beratung.

Ziel: Kunden bestellen ein eigenes Motiv, zum Beispiel ihre Stadt, ihr Haustier oder ihr Auto, und zahlen sofort. In ihrem Konto gibt es dazu einen Chat mit dem Betreiber. Beide bleiben im Gespräch, bis der Kunde zufrieden ist, dann gibt es die Dateien.

## Entscheidungen des Betreibers (2026-12-30)

- Vorerst 9,99 € je Motiv.
- Der Kunde zahlt direkt bei der Bestellung.
- Der Austausch läuft über einen Chat im Konto, bis der Kunde zufrieden ist. Eine feste Zahl an Korrekturrunden gibt es nicht.

Daraus folgt: Bestellen geht nur mit Konto und bestätigter Adresse.

## Ablauf

1. `/custom` erklärt das Angebot. Angemeldet füllt der Kunde Motivart, Beschreibung und Bildschirm aus, bestätigt die Rechte am Motiv und die Zustimmung und zahlt über Stripe.
2. Der Webhook legt eine normale Bestellung an und öffnet den Auftrag. Der Kunde bekommt eine Bestätigung ohne Download-Links, der Betreiber eine Nachricht.
3. Unter `/account/custom/[id]` schreiben beide im Chat. Der Kunde kann Bilder anhängen, der Betreiber Bilder und kurze Videos als Vorschau.
4. Der Betreiber stellt den Auftrag auf „Preview“. Der Kunde schreibt weiter oder klickt „I'm happy with it“.
5. Der Betreiber lädt das Paket hoch und liefert aus. Der Kunde bekommt die Mail mit den Links, die Dateien liegen auch im Konto.

## Datenmodell

- `CustomOrder`: `userId` (optional, `SetNull`), `motif`, `description`, `screen`, `priceCents`, `status`, `orderId` (optional, eindeutig), `stripeSessionId` (optional, eindeutig), `customerReadAt`, `shopReadAt`, `lastMessageAt`, `approvedAt`, `deliveredAt`
- `CustomMessage`: Auftrag, `author` (`CUSTOMER` oder `SHOP`), Text, Zeitpunkt
- `CustomAttachment`: Nachricht, Schlüssel im privaten Bucket, Name, Typ, Größe
- `Product.customOrderId` (optional, eindeutig): das private Paket. Es bleibt immer Entwurf, der Server lehnt jede Veröffentlichung ab.

| Status | Bedeutung | Übergang durch |
|---|---|---|
| `DRAFT` | Ausgefüllt, nicht bezahlt | Kunde |
| `IN_PROGRESS` | Bezahlt, in Arbeit | Webhook, Betreiber, oder Kunde mit einer Nachricht nach der Vorschau |
| `PREVIEW` | Vorschau liegt vor, Kunde ist dran | Betreiber |
| `APPROVED` | Kunde ist zufrieden | Kunde |
| `DELIVERED` | Dateien ausgeliefert | Betreiber, auch ohne `APPROVED` mit Rückfrage |

Jeder Wechsel ist ein `updateMany` mit Bedingung auf den alten Status. Erstattung und Streitfall stehen an der `Order`, der Chat bleibt danach lesbar, neue Nachrichten des Kunden sind gesperrt.

## Regeln

- **Preis nur vom Server** (`customPriceCents = 999` in `lib/custom-order-rules.ts`). Keine Rabatte, keine Codes, nur Karte.
- **Eine Bestellung wie jede andere:** Position mit Szene `custom_<id>`, Paket `komplett`, Name „Custom wallpaper“. So laufen Erstattung, Berichte und Exporte weiter. Slug und Name enthalten nichts Persönliches.
- **Keine Links vor der Lieferung:** Bestellmail, erneutes Senden und Download-Links erkennen einen offenen Auftrag und verschicken stattdessen die passende Mail oder lehnen mit klarer Meldung ab.
- **Doppelt zahlen verhindern:** eine offene Stripe-Sitzung je Auftrag, vorherige zuerst beenden. Ein zweites Zahlungsereignis zum selben Auftrag warnt den Betreiber.
- **Zugriff:** Nur der Besitzer und Admins sehen Auftrag, Chat und Anhänge. Fremde Aufträge ergeben 404.
- **Mails bei Nachrichten** nennen nur den Link, nie den Text. Höchstens eine Mail, solange der Empfänger nicht gelesen hat.
- **Anhänge:** privater Bucket unter `custom-orders/<auftrag>/`. Kunden: JPEG, PNG, WebP bis 10 MB, höchstens 4 je Nachricht, Typ am Inhalt geprüft, neu kodiert, damit Ortsdaten verschwinden. Betreiber zusätzlich MP4. Ausgeliefert wird über eine Route mit Prüfung des Zugriffs. Was zu keiner Nachricht gehört, steht in `PendingFile` und geht mit dem täglichen Aufräumlauf.
- **Text im Chat** bleibt Text: kein HTML, Links werden nicht anklickbar gemacht.
- **Schalter** „Custom orders“ in den Einstellungen, ab Werk aus. Aus heißt: keine neuen Aufträge, laufende Chats funktionieren weiter. Dazu eine Obergrenze für offene Aufträge.
- **Nicht angenommen** werden Vereinswappen, Logos, Figuren aus Filmen und Spielen, erkennbare Personen und fremde Kunstwerke. Dann lehnt der Betreiber ab und erstattet.

## Pull Requests

| Nr. | Branch | Inhalt | Hängt ab von |
|---|---|---|---|
| 1 | `feat/customorders` | Modell, Regeln, Schalter, personenbezogene Daten, Tests | |
| 2 | `feat/customcheckout` | `/custom`, Bezahlen, Webhook, Bestellmail | 1 |
| 3 | `feat/customchat` | Chat im Konto und im Admin, Benachrichtigungen | 1 |
| 4 | `feat/customfiles` | Anhänge | 3 |
| 5 | `feat/customdelivery` | Privates Paket, Auslieferung, End-to-End-Test | 2, 3 |

Wie die Auslieferung gebaut ist: Der Betreiber rendert und lädt mit `scripts/publish-scene --private <auftrags-id> <szene>` hoch, nicht über den Admin. „Deliver files“ verlangt alle zehn Dateien, legt das Paket als Entwurf in der versteckten Kategorie `custom-orders` an und verschickt danach die Download-Mail. Der Ablauf steht im [Betriebshandbuch](../betrieb.md#individuelle-wallpaper).

2 und 3 laufen parallel. Der Bezahlweg bekommt ein zweites Review.

## Vor dem Einschalten zu klären

**Anwalt**

1. Kunden können vermutlich bis zur Lieferung widerrufen. Die Ausnahme für Einzelanfertigungen in [§ 312g Abs. 2 Nr. 1 BGB](https://www.gesetze-im-internet.de/bgb/__312g.html) nennt nur Waren. Gilt das Motiv als digitaler Inhalt oder als Dienstleistung, und wird geleistete Arbeit bezahlt?
2. Der Zustimmungstext für individuelle Aufträge ist ein eigener Entwurf. Der Text aus dem Warenkorb passt nicht, weil die Lieferung nicht sofort beginnt.
3. AGB ergänzen: Ablauf, Änderungen, Nutzungsrecht, Rechte am Motiv, Ablehnung mit Erstattung.
4. Löschfristen für Chat und Anhänge.

**Betreiber**

- „Bis der Kunde zufrieden ist“ ist bei 9,99 € ein offenes Versprechen. Der Text auf der Seite beschreibt deshalb die Zusammenarbeit im Chat und garantiert keine unbegrenzten Änderungen.
- Stripe im Livebetrieb (#39), Impressum und Datenschutz (#35).
