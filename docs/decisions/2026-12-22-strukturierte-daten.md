# Strukturierte Daten

- Datum: 2026-12-22
- Status: angenommen

## Kontext

Suchmaschinen sollen Preis, Verfügbarkeit und Pfad der Seiten lesen können (#69). Grundlage ist Google Search Central, gelesen am 2026-12-22:

| Seite unter `developers.google.com/search/docs/appearance/` | Stand laut Seite |
|---|---|
| `structured-data/product` | 2025-12-10 |
| `structured-data/product-snippet` | 2026-09-08 |
| `structured-data/merchant-listing` | 2026-09-08 |
| `structured-data/product-variants` | 2026-09-08 |
| `structured-data/breadcrumb` | 2026-09-08 |
| `structured-data/organization` | 2026-09-08 |
| `site-names` | 2025-12-10 |
| `structured-data/sd-policies` | 2026-07-10 |

## Entscheidung

- Nur Aussagen, die die Seite selbst zeigt. Keine Bewertungen, keine Marke, keine Anschrift, keine Rückgabe- und Versandangaben.
- Eine Szene ohne Preis und Kaufbutton („Coming soon“, nicht verkaufbar) bekommt keine Produktdaten, nur den Breadcrumb. Google verlangt Angebot, Bewertung oder Rezension, und keins davon wäre wahr. `PreOrder` wäre falsch, vorbestellen geht nicht.
- Wartungsmodus oder Checkout-Stopp: Das Angebot bleibt mit `OutOfStock`. Der Preis steht weiter auf der Seite, kaufen geht nicht. Die Daten ganz wegzulassen, ließe die Seite bei jeder kurzen Pause aus den Produktergebnissen fallen.
- Varianten (Tag und Nacht) sind eine `ProductGroup` mit einer kanonischen Adresse, wie Google es für Varianten auf einer Seite beschreibt. Jede Variante ist über `?variant=` vorwählbar und hat eigenes Bild, eigenen Text und eigenes Angebot. `variesBy` fehlt, weil Google keine Eigenschaft für die Tageszeit kennt.
- Eine ausgeblendete Kategorie hat keine Seite und fehlt deshalb im Breadcrumb der Daten.
- Alle `<`, `>` und `&` werden als Unicode-Escape geschrieben, damit Texte aus dem Admin das Script-Element nicht verlassen. Die Content-Security-Policy des Shops nennt keine Skriptquellen, ein JSON-LD-Block ist zudem kein ausführbares Skript.

## Folgen

- Der Rich-Results-Test braucht eine öffentliche Adresse und steht nach dem Deploy noch aus.
- Die Händlereinträge empfehlen Angaben, die nur der Betreiber oder ein Anwalt liefern kann: Rückgaberegel (bei digitalen Inhalten zusammen mit dem Widerrufsrecht), Anschrift und Kontakt, gegebenenfalls Marke. Sie kommen erst dazu, wenn sie feststehen.
- Bilder werden nicht zur Laufzeit geprüft. Eine Live-Szene ohne hochgeladene Vorschau nennt eine Bildadresse, die nicht antwortet.
