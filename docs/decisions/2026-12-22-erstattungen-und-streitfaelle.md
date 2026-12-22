# Erstattungen und Streitfälle

Datum: 2026-12-22

## Entscheidung

- Teilweise erstattete Bestellungen behalten ihre Downloads. Voll erstattete und strittige Bestellungen nicht.
- Vor jeder Erstattung aus dem Admin wird die Zahlung bei Stripe gelesen. Weicht der erstattete Betrag vom Stand im Shop ab, wird nicht erstattet.
- Ein verlorener Streitfall wird wie eine Erstattung gebucht: Der strittige Betrag zählt zu `refundedAmount`, der Status wird `REFUNDED`.
- Der Stand eines Streitfalls steht an der Bestellung (`disputeId`, `disputeState`, `disputeLostAmount`).

## Warum

- Bei einem verlorenen Streitfall ist das Geld weg. Als Erstattung gebucht stimmen Umsatz und Steuer ohne eigene Spalte in Berichten und Exporten.
- Stripe liefert Ereignisse nicht in fester Reihenfolge. Ohne gespeicherten Stand würde ein verspätetes `charge.dispute.created` eine gewonnene Bestellung dauerhaft sperren, und eine verspätete Teilerstattung würde nach einem verlorenen Streitfall den Zugriff wieder öffnen.
- Die Datenbank hinkt Stripe hinterher und bekommt ohne abonnierte Ereignisse nichts mit. Allein darauf gestützt ließ sich derselbe Betrag zweimal erstatten.
- Ein eigener Status für verlorene Streitfälle brächte nichts, weil er sich beim Zugriff und in den Berichten wie `REFUNDED` verhält. Die Detailseite im Admin zeigt den Streitfall zusätzlich an.

## Grenzen

- Nur ein Streitfall pro Bestellung wird verfolgt. Laufen zu einer Zahlung zwei gleichzeitig, bestimmt das zuletzt empfangene Ereignis, ob die Bestellung als strittig gilt.
- Auch eine bloße Rückfrage der Bank (`warning_needs_response`) sperrt die Downloads, bis sie geschlossen ist. Erstatten lässt sie sich. Eskaliert sie, erfährt der Shop das erst mit dem Ende des Streitfalls, Stripe lehnt eine Erstattung aber sofort ab.
