# Kategorien im Admin

- Datum: 2026-12-22
- Status: angenommen

## Kontext

Die Kategorien standen in der Datenbank, der Shop nutzte aber eine feste Liste im Code. Eine neue Kategorie brauchte einen Deploy.

## Entscheidung

- Der Shop liest die Kategorien aus der Datenbank, eine Abfrage pro Anfrage wie bei Katalog und Einstellungen.
- Sichtbar ist eine Kategorie, wenn sie nicht ausgeblendet ist und eine sichtbare Hauptszene hat. Sonst 404 statt Weiterleitung: Eine dauerhafte Weiterleitung bliebe im Browser, auch wenn die Kategorie zurückkommt.
- Ausblenden nimmt Szenen nicht aus dem Verkauf. Dafür gibt es den Status der Szene. So kann das Aufräumen der Navigation weder Warenkörbe noch Checkouts brechen.
- Titelbild ist die Vorschau einer Szene (`Category.coverScene`), kein Upload. Vorschauen liegen schon im öffentlichen Bucket, es braucht keinen neuen Speicherweg.

## Folgen

- Vorteil: neue Kategorien ohne Deploy.
- Nachteil: Eine Kategorie ohne eigene Szene hat kein Bild und ist nicht sichtbar.
- Nachteil: Nach einem Rollback zeigt das vorige Image Szenen neuer Kategorien nicht.
