# Zweiter Faktor für den Admin

- Datum: 2026-12-22
- Status: angenommen
- Löst ein: [2026-12-20-2fa-spaeter.md](2026-12-20-2fa-spaeter.md)

## Kontext

Der Admin kann Kundendaten exportieren, anonymisieren und Geld erstatten. Jeder Push auf main wird sofort ausgerollt, und in Produktion hat das Admin-Konto noch keinen zweiten Faktor.

## Entscheidung

- TOTP und Backup-Codes über das Two-Factor-Plugin von Better Auth. Keine Codes per Mail oder SMS, keine vertrauten Geräte.
- Die Wächter (`requireAdmin`, `adminRoute`) prüfen, ob diese Sitzung den Code gesehen hat (`Session.twoFactorVerifiedAt`), nicht nur, ob das Konto einen Faktor hat.
- Die Einrichtung wird nach dem Deploy erzwungen, nicht vorausgesetzt. So sperrt der Deploy niemanden aus.
- Die HTTP-Endpunkte des Plugins sind abgeschaltet, weil sie nur je IP-Adresse begrenzen, App-Codes zweimal annehmen und nichts protokollieren.
- Wiederherstellung über ein Skript mit Server-Zugriff statt über eine Umgebungsvariable.
- Neue Abhängigkeit `qr` (paulmillr, MIT oder Apache-2.0, ohne eigene Abhängigkeiten), damit der QR-Code auf dem Server entsteht und das Geheimnis den Shop nicht verlässt.

## Folgen

- Wer das Passwort kennt, kann vor der Einrichtung ein eigenes Gerät registrieren. Deshalb direkt nach dem Deploy und nach jedem Reset einrichten.
- Höchstens 20 falsche Codes je Konto in 24 Stunden, damit auch dauerhaftes Raten nichts bringt.
- Wer das Passwort kennt, kann die Code-Eingabe durch falsche Codes für 15 Minuten oder einen Tag sperren. Das Reset-Skript hebt die Sperre auf.
- Neue Backup-Codes gibt es nur durch Reset und neue Einrichtung.
