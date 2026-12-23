# Eigene Download-Route

- Datum: 2026-12-22
- Status: angenommen

## Kontext

Kunden bekamen direkt signierte R2-Adressen mit 7 Tagen Laufzeit. Nach einer Erstattung ließ sich keine davon zurückziehen, und der Shop wusste nicht, ob geladen wurde.

## Entscheidung

Alle Links zeigen auf `/download/<Link-ID>.<Signatur>`. Die Route prüft die Bestellung und leitet auf eine 10 Minuten gültige R2-Adresse weiter.

- Signatur statt gespeichertem Zufalls-Token: Ein Token in der Datenbank stünde auch in jedem Backup. Nur seinen Hash zu speichern ginge nicht, weil Konto, Erfolgsseite und die Wiederholung der Bestellmail dieselbe Adresse erneut bauen müssen. Der Schlüssel ist aus `BETTER_AUTH_SECRET` mit eigenem Präfix abgeleitet, wie beim Warenkorb.
- Zähler am Link statt Zählen im Protokoll: Er wird in einer einzigen Anweisung erhöht, parallele Anfragen kommen nicht über das Limit, und das Löschen alter Protokolle setzt ihn nicht zurück.
- Limit 50 pro Link: Scanner und fortgesetzte Downloads sollen niemanden aussperren. Das Limit bremst das Weitergeben eines Links, verhindert es aber nicht.
- 180 Tage Aufbewahrung: Kartenstreitfälle sind meist bis etwa 120 Tage nach der Zahlung möglich.

## Folgen

- Vorteil: Erstattung, Streitfall und Widerruf wirken sofort, der Admin sieht Downloads.
- Nachteil: Ohne laufenden Shop und Datenbank lässt sich nichts laden.
- Nachteil: Ein Wechsel von `BETTER_AUTH_SECRET` beendet alle verschickten Links.
- Nachteil: Das Protokoll belegt nur die Weiterleitung. Aufrufe von Mail-Scannern sehen aus wie die des Kunden.
- Offen: Aufbewahrung und Wortlaut der Datenschutzerklärung muss noch ein Anwalt prüfen.
