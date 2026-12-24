# Downloads im Konto

- Datum: 2026-12-24
- Status: angenommen

## Kontext

Links aus Mails laufen nach 7 Tagen ab. Wer ein Konto hat, musste danach neue per Mail anfordern.

## Entscheidung

Angemeldete Käufer laden unter „My wallpapers“ ohne Link und ohne Ablauf. `POST /api/account/download` prüft bei jedem Download: Anfrage aus dem Shop (Origin), Sitzung mit bestätigter Adresse, Bestellposition des Kontos, Bestellung darf laden (`canDownload`), nicht widerrufen, Datei gehört zum Paket. Dann antwortet der Shop mit einer 10 Minuten gültigen R2-Adresse. Fremde und unbekannte Positionen bekommen dieselbe Antwort.

- **Keine neuen Links:** Würde jeder Klick einen Link erzeugen, begänne der Zähler jedes Mal bei null.
- **Limit:** 50 Downloads je Bestellposition und Datei in 30 Tagen, gezählt in `RateLimit` in einer einzigen Anweisung. Ein Limit für immer würde Käufer irgendwann aussperren.
- **Getrennt von Mail-Links:** Deren Regeln (7 Tage, 50 je Link) bleiben. Beide Wege zählen getrennt.
- **POST statt Link:** Anzeigen und Vorausladen der Seite zählen nichts. Das Formularziel wäre wegen `form-action 'self'` nicht bis R2 gekommen, daher holt ein Skript die Adresse.
- **Widerruf:** „Revoke links“ setzt `Order.downloadsRevokedAt` und sperrt auch das Konto, selbst wenn alle Links schon abgelaufen oder gelöscht sind. Neue Links (Admin oder „Request new links“) heben die Sperre auf, so wie schon bisher neue Links möglich waren.

## Folgen

- Downloads aus dem Konto stehen mit Ergebnis im Download-Protokoll.
- Wer das Konto löscht, verliert diesen Weg. Mails mit Links bleiben möglich.
- Die Rechtstexte nennen nur die Links mit 7 Tagen. Wortlaut noch prüfen.
