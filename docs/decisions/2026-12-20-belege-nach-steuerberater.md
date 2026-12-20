# Belege erst nach dem Steuerberater

- Datum: 2026-12-20
- Status: angenommen

## Kontext

Gespeichert wird bisher nur `stripeSessionId`. Payment Intent, Land, Netto und Steuer fehlen, es gibt keine Grundlage für OSS und Steuer-Export. Rechnungen mit fortlaufender Nummer haben steuerliche Vorgaben.

## Entscheidung

Beleg-PDFs mit fortlaufender Nummer kommen erst nach dem Gespräch mit dem Steuerberater (Phase 3). Bis dahin gilt die Stripe-Quittung als Zahlungsnachweis. Offene Fragen: Rechnungsformat bei OSS, Kleinbetragsrechnung, Gutschriften.

## Folgen

- Vorteil: Kein Beleg-Format, das später steuerlich falsch ist und nachgebessert werden muss.
- Vorteil: Phase 0–2 werden nicht blockiert.
- Nachteil: Bis Phase 3 gibt es keine eigenen Rechnungen.
- Nachteil: Die Felder für Land, Netto und Steuer müssen schon früher gespeichert werden.
