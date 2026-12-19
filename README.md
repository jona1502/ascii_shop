# ascii_shop

Webshop für animierte ASCII-Art-Wallpaper aus dem Repo [ascii_art](https://github.com/jona1502/ascii_art).

Dieses Dokument beschreibt Ziel, Aufbau und offene Entscheidungen. Es ist der Ausgangspunkt für die Umsetzung und wird mit dem Projekt aktualisiert.

## Ziel

Kunden kaufen fertige, nahtlos loopende ASCII-Wallpaper als digitalen Download, als Video für den Desktop oder als Standbild. Der Shop zeigt jede Szene mit animierter Vorschau und liefert nach der Zahlung die Dateien in der gewählten Auflösung aus.

## Produkte

Jede Szene aus `ascii_art` ist ein Produkt. Jede Szene liegt in diesen Formaten vor:

| Format | Datei | Auflösung |
|---|---|---|
| Desktop FHD | `<szene>-1920x1080.mp4` | 1920x1080 |
| Desktop 2K | `<szene>-2560x1440.mp4` | 2560x1440 |
| Desktop 4K | `<szene>-3840x2160.mp4` | 3840x2160 |
| Hochformat (Handy) | `<szene>.mp4` | 1080x1920 |
| Quadrat | `<szene>-art.mp4` | 1080x1080 |
| Standbilder | `<szene>.png`, `<szene>-art.png`, `<szene>-1920x1080.png` | wie oben |

Alle Videos: H.264, 60 fps, 12 Sekunden, nahtloser Loop.

### Pakete

Auf der Produktseite wählt der Kunde ein Paket. Jedes Paket hat einen eigenen Preis; Komplett ist pro Format am günstigsten.

| Paket | Enthält |
|---|---|
| Desktop | FHD, 2K und 4K als Video, Standbild 1920x1080 |
| Handy | Hochformat 1080x1920 als Video und Standbild |
| Komplett | alle Formate inklusive Quadrat und aller Standbilder |

### Kategorien

Jede Szene gehört zu einer Kategorie. Die Kategorien erscheinen in der Navbar.

| Kategorie | Slug | Szenen |
|---|---|---|
| Natur | `nature` | `aurora`, `campfire`, `underwater`, `waves` |
| Städte | `cities` | `cologne`, `cologne_day`, `bielefeld`, `nyc` |
| Fußball | `football` | `fc_koeln`, `arminia` (bald verfügbar, siehe unten) |

Weitere Kategorien kommen mit neuen Szenen dazu.

Mögliche Erweiterungen, später zu entscheiden:

- Bundle aller Szenen zum Paketpreis
- Szenen-Pakete nach Thema (Städte, Natur, Fußball)
- Auftragsarbeiten: eigene Stadt oder eigenes Motiv als Wallpaper

## Rechtlicher Hinweis zu den Fußball-Szenen

`fc_koeln` und `arminia` nutzen keine offiziellen Wappen, zeigen aber Vereinsfarben, Stadien und Vereinsnamen. Der Verkauf solcher Motive kann Marken- und Namensrechte der Vereine verletzen. Bevor diese Szenen in den Shop kommen, muss geklärt sein, ob sie verkauft werden dürfen, zum Beispiel über eine Lizenz des Vereins. Bis dahin werden sie nicht verkauft, oder nur ohne Vereinsnamen und Vereinsbezug.

## Empfohlener Stack

| Teil | Wahl | Begründung |
|---|---|---|
| Frontend | Next.js (App Router) mit TypeScript | Statische Produktseiten, schnelle Vorschauen, einfaches Hosting |
| Styling | Tailwind CSS | Passt zum dunklen, monospaced ASCII-Look |
| Zahlung | Lemon Squeezy oder Paddle (Merchant of Record) | Übernimmt EU-Umsatzsteuer auf digitale Güter (OSS), Rechnungen und Rückerstattungen |
| Alternative Zahlung | Stripe Checkout | Mehr Kontrolle, aber die Umsatzsteuer muss selbst abgeführt werden |
| Dateien | Cloudflare R2 (S3-kompatibel) | Keine Kosten für ausgehenden Traffic, wichtig bei 4K-Videos |
| Auslieferung | Signierte, zeitlich begrenzte Download-Links | Dateien sind nicht öffentlich abrufbar |
| Hosting | Vercel oder Cloudflare Pages | Kostenloser Einstieg, automatische Deploys aus GitHub |

Die Wahl des Merchant of Record ist die wichtigste Entscheidung: Beim Verkauf digitaler Güter an Privatkunden in der EU gilt die Umsatzsteuer des Kundenlandes. Ein Merchant of Record nimmt einem diese Pflicht ab.

## Ablauf eines Kaufs

1. Kunde öffnet eine Produktseite und sieht die animierte Vorschau (kleine, komprimierte Version mit Wasserzeichen).
2. Kunde klickt auf „Kaufen“ und wird zum Checkout des Zahlungsanbieters weitergeleitet.
3. Vor der Zahlung stimmt der Kunde ausdrücklich zu, dass die Lieferung sofort beginnt und er damit sein Widerrufsrecht verliert (Pflicht bei digitalen Inhalten).
4. Der Zahlungsanbieter meldet den erfolgreichen Kauf per Webhook an den Shop.
5. Der Shop erzeugt signierte Download-Links für alle Dateien der Szene und schickt sie per E-Mail. Zusätzlich erscheinen sie auf der Bestätigungsseite.
6. Die Links laufen nach einer festen Zeit ab (Vorschlag: 7 Tage). Über die Bestellnummer lassen sich neue Links anfordern.

## Verbindung zum ascii_art-Repo

Die beiden Repos bleiben getrennt. Der Shop enthält keine Videos im Git.

- Gerenderte Dateien werden aus `ascii_art` nach Cloudflare R2 hochgeladen, in einen privaten Bucket für die Vollversionen und einen öffentlichen für die Vorschauen.
- Ein Skript in diesem Repo (`scripts/sync-assets`) liest die Szenen-Ordner von `ascii_art`, erzeugt Vorschauen mit Wasserzeichen und lädt alles hoch.
- Produktdaten (Name, Beschreibung, Preis, Dateiliste) liegen als Datei pro Szene in `content/products/`.

Eine spätere Zusammenführung beider Repos ist per `git subtree` möglich. Vorher müssen die Videos in `ascii_art` auf Git LFS oder Releases umgestellt werden, weil die Git-Historie sonst sehr groß wird.

## Geplante Ordnerstruktur

```
ascii_shop/
├── app/                 # Next.js-Seiten: Start, Produkt, Checkout-Erfolg, Rechtliches
├── components/          # UI-Bausteine, z. B. Video-Vorschau und Produktkarte
├── content/products/    # Eine Datei pro Szene mit Name, Preis und Dateien
├── lib/                 # Zahlung, Webhook-Prüfung, signierte Links
├── scripts/             # Asset-Sync und Erzeugung der Vorschauen
├── public/              # Logo, Favicon, statische Bilder
└── README.md
```

## Rechtliche Seiten (Pflicht in Deutschland)

- Impressum
- Datenschutzerklärung (Zahlungsanbieter, Hosting, E-Mail-Versand, Analytics)
- AGB
- Widerrufsbelehrung mit dem Hinweis auf das Erlöschen des Widerrufsrechts bei digitalen Inhalten
- Preisangaben inklusive Umsatzsteuer

Diese Texte sollten von einem Generator oder Anwalt stammen, nicht selbst formuliert sein.

## Umgebungsvariablen

Werden in `.env.local` gesetzt und niemals committet:

```
PAYMENT_API_KEY=
PAYMENT_WEBHOOK_SECRET=
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_PRIVATE=
R2_BUCKET_PUBLIC=
EMAIL_API_KEY=
```

## Meilensteine

1. Grundgerüst: Next.js-Projekt, Startseite und Produktseiten aus `content/products/`.
2. Vorschauen: Asset-Sync-Skript, Videos mit Wasserzeichen, Upload nach R2.
3. Zahlung: Checkout beim Zahlungsanbieter, Webhook, Bestellbestätigung.
4. Auslieferung: signierte Download-Links, E-Mail-Versand.
5. Rechtliches: Impressum, Datenschutz, AGB, Widerruf.
6. Launch: eigene Domain, Testkäufe, erste Szenen live.

## Offene Entscheidungen

- Zahlungsanbieter: Lemon Squeezy, Paddle oder Stripe
- Preise pro Szene und für das Bundle
- Domain und Shop-Name
- Ob und wie die Fußball-Szenen verkauft werden dürfen
- Sprache des Shops: Deutsch, Englisch oder beides
- Analytics: keine, Plausible oder ähnlich datenschutzfreundlich
