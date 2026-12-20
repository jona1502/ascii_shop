# Dateien: Upload im Admin, Vorschauen lokal

- Datum: 2026-12-20
- Status: angenommen

## Kontext

Download-Links sind direkt signierte R2-URLs auf den privaten Bucket. Vorschauen mit Wasserzeichen entstehen nur lokal mit `scripts/sync-assets`, weil im Docker-Image kein ffmpeg vorhanden ist. Neue Szenen brauchen einen Weg, ihre Dateien in den Shop zu bekommen.

## Entscheidung

Vollversionen werden im Admin per signiertem Upload direkt in den privaten R2-Bucket hochgeladen. Vorschauen mit Wasserzeichen entstehen weiter lokal mit `scripts/sync-assets` und ffmpeg. Das Server-Image bekommt kein ffmpeg.

## Folgen

- Vorteil: Große Dateien laufen nicht über den Server.
- Vorteil: Das Server-Image bleibt klein und ohne ffmpeg.
- Nachteil: Vorschauen brauchen weiterhin einen lokalen Lauf des Scripts.
- Nachteil: Zwei Wege für Dateien (Admin-Upload, Script) müssen konsistent bleiben.
