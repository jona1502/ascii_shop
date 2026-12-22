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
| Quadrat | `<szene>-art.mp4` | 1080x1080 |
| Standbilder | `<szene>-art.png`, `<szene>-1920x1080.png` | wie oben |

Alle Videos: H.264, 60 fps, 12 Sekunden, nahtloser Loop.

### Pakete

Jede Szene wird als genau ein Paket verkauft, dem „Wallpaper pack“ (Paket-ID `komplett`), für 3,00 € inklusive Umsatzsteuer. Eine Paketauswahl gibt es nicht.

Hochformat (1080x1920) wird nicht verkauft. Die Hochformat-Videos entstehen nur für eigene Social-Media-Beiträge.

| Paket | Preis | Enthält |
|---|---|---|
| Wallpaper pack (`komplett`) | 3,00 € | FHD, 2K und 4K als Video, Standbild 1920x1080, Quadrat (`<szene>-art.mp4` und `-art.png`) |

### Kategorien

Jede Szene gehört zu einer Kategorie. Die Kategorien erscheinen in der Navbar.

| Kategorie | Slug | Szenen |
|---|---|---|
| Natur | `nature` | `aurora`, `campfire`, `underwater` |
| Städte | `cities` | `cologne`, `cologne_day`, `bielefeld`, `nyc` |
| Fußball | `football` | `fc_koeln`, `arminia` (bald verfügbar, siehe unten) |

Weitere Kategorien kommen mit neuen Szenen dazu.

Mögliche Erweiterungen, später zu entscheiden:

- Bundle aller Szenen zum Paketpreis
- Szenen-Pakete nach Thema (Städte, Natur, Fußball)
- Auftragsarbeiten: eigene Stadt oder eigenes Motiv als Wallpaper

## Rechtlicher Hinweis zu den Fußball-Szenen

`fc_koeln` und `arminia` nutzen keine offiziellen Wappen, zeigen aber Vereinsfarben, Stadien und Vereinsnamen. Der Verkauf solcher Motive kann Marken- und Namensrechte der Vereine verletzen. Bevor diese Szenen in den Shop kommen, muss geklärt sein, ob sie verkauft werden dürfen, zum Beispiel über eine Lizenz des Vereins. Bis dahin ist die Kategorie Fußball sichtbar und die Szenen haben eine Produktseite mit Vorschau, aber keinen Kaufbutton, sondern den Hinweis „Coming soon“.

## Empfohlener Stack

| Teil | Wahl | Begründung |
|---|---|---|
| Frontend | Next.js (App Router) mit TypeScript | Statische Produktseiten, schnelle Vorschauen, einfaches Hosting |
| Styling | Tailwind CSS mit den Tokens aus [DESIGN.md](DESIGN.md) | Schlichter weißer Shop, ASCII nur in der Hero |
| Zahlung | Stripe Checkout mit Stripe Tax | Volle Kontrolle über Checkout und Daten, Stripe Tax berechnet die Umsatzsteuer je Kundenland |
| ORM | Prisma | Schema, Migrationen und typsicherer Zugriff auf Postgres |
| Login | Better Auth mit Prisma-Adapter | E-Mail und Passwort, Verifizierung und Passwort-Reset per Resend, Sessions in Postgres |
| E-Mail | Resend | Einfache API für die Bestellmails mit den Download-Links |
| Datenbank | PostgreSQL (Docker-Container auf dem Server) | Bestellungen, Kunden-E-Mails und ausgestellte Download-Links |
| Dateien | Cloudflare R2 (S3-kompatibel) | Keine Kosten für ausgehenden Traffic, wichtig bei 4K-Videos |
| Auslieferung | Signierte, zeitlich begrenzte Download-Links | Dateien sind nicht öffentlich abrufbar |
| Hosting | Eigener Server bei Hetzner, Docker-Container | Volle Kontrolle, feste niedrige Kosten |
| Build und Deploy | GitHub Actions, Image in GitHub Container Registry (ghcr.io) | Jeder Push auf `main` baut ein neues Image, der Server zieht es |
| DNS und Proxy | Cloudflare | DNS, TLS und Schutz vor dem Server, passt zu R2 |

Stripe ist kein Merchant of Record. Beim Verkauf digitaler Güter an Privatkunden in der EU gilt die Umsatzsteuer des Kundenlandes. Stripe Tax berechnet sie und weist sie aus, abführen muss sie der Shop-Betreiber selbst, in der Regel über das OSS-Verfahren beim Bundeszentralamt für Steuern. Bei Kleinunternehmerregelung und unter 10.000 € EU-Auslandsumsatz pro Jahr gelten Ausnahmen. Das vor dem Launch mit einem Steuerberater klären.

Die Datenbank wird täglich verschlüsselt nach R2 gesichert, siehe „Betrieb“.

## Seiten und Navigation

Die Website ist vollständig auf Englisch: Texte, Routen, Mails und Rechtsseiten. Die Rechtsseiten müssen trotzdem deutschem Recht genügen (Impressum, Widerrufsbelehrung).

### Navbar (auf allen Seiten)

- Links: Logo, führt zur Startseite.
- Mitte: Kategorien (Natur, Städte, Fußball, weitere).
- Rechts: Warenkorb-Symbol mit Anzahl der Positionen, daneben „Sign in“ und „Sign up“. Eingeloggt ersetzt ein Konto-Menü die beiden Links (Bestellungen, Kontoeinstellungen, Abmelden).
- Mobil: Kategorien im Menü hinter einem Burger-Symbol, Warenkorb bleibt sichtbar.

### Routen

| Route | Inhalt |
|---|---|
| `/` | Showcase: große animierte Szene als Hero, Bereiche „New“ und „Popular“, eine Kachel pro Kategorie. Hero-Link und Listen kommen aus dem Katalog (siehe „Katalog im Admin“) |
| `/category/[slug]` | Raster aller Szenen der Kategorie, Vorschau läuft beim Hover |
| `/product/[slug]` | Links die Vorschau (Video oder Bild, umschaltbar zwischen Desktop und Quadrat). Rechts Titel, Beschreibung, Paketname mit Inhalt, Preis, Button „Add to cart“, Liste der enthaltenen Dateien |
| `/cart` | Positionen mit Paket und Preis, entfernen, Summe inklusive Umsatzsteuer, weiter zum Checkout |
| `/sign-in`, `/sign-up`, `/forgot-password` | Login über Better Auth |
| `/account` | Bestellungen mit Download-Links, neue Links anfordern |
| `/account/settings` | Name, E-Mail, Passwort ändern, Konto löschen |
| `/checkout/success` | Bestätigung mit Download-Links |
| `/imprint`, `/privacy`, `/terms`, `/withdrawal` | Rechtliche Seiten (Impressum, Datenschutz, AGB, Widerruf) |

### Warenkorb und Konto

- Kaufen geht auch ohne Konto (Gastkauf). Die Download-Links kommen dann nur per E-Mail.
- Der Warenkorb eines Gastes liegt in einem Cookie. Beim Anmelden wird er mit dem Warenkorb des Kontos zusammengeführt.
- Registriert sich jemand später mit der E-Mail-Adresse eines Gastkaufs, wird die Bestellung nach der E-Mail-Verifizierung dem Konto zugeordnet.
- Dieselbe Szene im selben Paket kann nur einmal im Warenkorb liegen.

### Datenmodell (Prisma)

- `User`, `Session`, `Account`, `Verification`: von Better Auth vorgegeben
- `Cart`, `CartItem` (Szene, Paket): nur für eingeloggte Kunden
- `Order` (Stripe-Session-ID, Payment-Intent-ID, E-Mail, optional `User`, Summe, Status, erstatteter Betrag, Stand eines Streitfalls), `OrderItem` (Szene, Paket, Preis)
- `DownloadLink` (Bestellposition, Datei, Ablaufdatum)
- `Category`, `Product`, `ProductFile`: der Katalog. Pro Szene gibt es ein Wallpaper-Pack: `Product.price` ist der Preis in Cent, `ProductFile` listet die Dateinamen im privaten Bucket (unter `<slug>/`). Varianten wie Cologne Day/Night hängen per `primaryId` an der Hauptszene.

Der Katalog liegt in der Datenbank. `content/products/` ist nur noch die Quelle für den ersten Import:

- Beim Serverstart importiert `ensureCatalog()` die JSON-Dateien, aber nur wenn die Tabelle `Product` leer ist. Spätere Änderungen werden nie überschrieben.
- `npm run db:seed-catalog` legt nur fehlende Szenen aus den JSON-Dateien an. Vorhandene Szenen (Status, Preis, Dateien, Änderungen im Admin) bleiben unberührt. `npm run db:seed-catalog -- --overwrite` setzt vorhandene Szenen auf den Stand der JSON-Dateien zurück und überschreibt Änderungen daran. Das Skript braucht einen Checkout des Repositories, im Runner-Image ist es nicht enthalten.
- Die Reihenfolge der Szenen steht in `content/products/order.json`.
- Status eines Produkts: `DRAFT` und `ARCHIVED` sind im Shop unsichtbar (die Produktseite gibt 404). `COMING_SOON` steht in den Listen, ist aber nicht kaufbar. Nur `LIVE` landet im Warenkorb und im Checkout.
- Bezahlte Bestellungen bleiben immer ladbar: Downloads, Namen im Konto und im Webhook suchen die Szene ohne Statusfilter. Eine archivierte Szene bricht keine Downloads.
- `revalidateCatalog(slug?)` in `lib/catalog-revalidate.ts` wird nach jeder Änderung im Admin aufgerufen. Die Routen sind derzeit dynamisch und lesen bei jeder Anfrage aus der Datenbank, deshalb hat der Aufruf noch keine sichtbare Wirkung.
- Der Build greift nie auf die Datenbank zu. Die Seiten rendern zur Laufzeit.

### Katalog im Admin (`/admin/catalog`)

- Die Liste zeigt alle Szenen in jedem Status mit Kategorie, Preis, Dateien, Reihenfolge und Featured. Filter nach Status und Kategorie, Pfeile für die Reihenfolge, Schalter für Featured.
- Eine Szene anlegen: Der Slug (`^[a-z0-9_]+$`, eindeutig, `new` ist reserviert) wird einmal beim Anlegen gesetzt und ist danach nicht mehr änderbar, weil Bestellungen ihn verwenden. Preis in Euro (gespeichert in Cent, größer als 0). Neue Szenen starten als Entwurf, weil sie noch keine Dateien haben.
- Status `LIVE` verlangt ein verkaufbares Pack: mindestens eine Datei und einen Preis größer als 0 (`isSellablePack`). Sonst lehnt der Server mit einer klaren Meldung ab. Die letzte Datei einer Live-Szene lässt sich nicht entfernen.
- Löschen geht nur für Szenen ohne Bestellung und ohne Varianten. Sonst bleibt „Archivieren“. Archivierte Szenen sind im Shop unsichtbar, bezahlte Bestellungen behalten ihre Downloads. Dateien im Bucket bleiben beim Löschen einer Szene liegen.
- Varianten: Die Hauptszene bekommt Gruppenname und Label, jede Variante wählt die Hauptszene und braucht ein Label. Es gibt nur eine Ebene.
- Startseite: „Popular“ zeigt die Szenen mit Featured (nach Reihenfolge), „New“ die ersten Live-Szenen nach Reihenfolge, beide ohne Entwürfe und Archiviertes. Der Hero-Link zeigt auf die erste Featured-Live-Szene, sonst auf die erste Live-Szene, und fehlt ohne Live-Szene. Ohne gesetztes Featured ist „Popular“ ausgeblendet.
- Jede Änderung schreibt einen Eintrag in `AuditLog` (in derselben Transaktion) und ruft `revalidateCatalog` auf.

#### Datei-Upload

1. Der Browser fragt `/api/admin/catalog/files/presign` nach einer URL. Der Server prüft Dateiname (`isValidFileKey`), Typ (`video/mp4` oder `image/png`, passend zur Endung) und Größe (höchstens 500 MB) und liefert eine 15 Minuten gültige URL. Typ und genaue Größe sind Teil der Signatur.
2. Der Browser lädt die Datei per `PUT` direkt in den privaten Bucket nach `<slug>/<Dateiname>`. Große Dateien laufen nicht über den Server.
3. Danach ruft er `/api/admin/catalog/files/confirm` auf. Der Server prüft das Objekt per `HeadObject` (Größe, Typ), löscht ein ungültiges Objekt wieder und legt erst dann die Zeile `ProductFile` an.
4. Beim Entfernen einer Datei lässt sich das Objekt optional mit löschen. Bei Szenen mit Bestellungen ist das gesperrt, weil bestehende Download-Links die Datei brauchen.

Der private Bucket braucht eine CORS-Regel für den Shop, sonst blockiert der Browser den Upload:

```json
[
  {
    "AllowedOrigins": ["https://<shop-domain>"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Ohne R2-Einstellungen (lokale Entwicklung) zeigt der Admin „Storage not configured“ statt Dateistatus und sperrt den Upload. Vorschauen mit Wasserzeichen entstehen weiter mit `scripts/sync-assets`.

## Ablauf eines Kaufs

1. Kunde öffnet eine Produktseite, sieht die animierte Vorschau (kleine, komprimierte Version mit Wasserzeichen), legt das Paket in den Warenkorb.
2. Im Warenkorb klickt der Kunde auf „Checkout“ und wird zu Stripe Checkout weitergeleitet. Preise werden dabei serverseitig aus der Datenbank gelesen, nie aus dem Browser übernommen.
3. Vor der Zahlung stimmt der Kunde ausdrücklich zu, dass die Lieferung sofort beginnt und er damit sein Widerrufsrecht verliert (Pflicht bei digitalen Inhalten).
4. Stripe meldet den erfolgreichen Kauf per Webhook (`checkout.session.completed`) an den Shop. Der Shop prüft die Signatur und speichert die Bestellung in Postgres.
5. Der Shop erzeugt signierte Download-Links für alle Dateien der gekauften Pakete und schickt sie per Resend als E-Mail. Zusätzlich erscheinen sie auf der Bestätigungsseite.
6. Die Links laufen nach einer festen Zeit ab (Vorschlag: 7 Tage). Über die Bestellnummer oder im Konto lassen sich neue Links anfordern.
7. Erstattungen und Zahlungsstreitfälle meldet Stripe ebenfalls per Webhook, siehe „Erstattungen und Streitfälle“.

## Erstattungen und Streitfälle

Der Status einer Bestellung kommt allein aus dem Webhook, egal ob im Admin oder im Stripe-Dashboard erstattet wurde.

| Stand | Status | Downloads, neue Links, Bestellmail |
|---|---|---|
| bezahlt | `PAID` | ja |
| teilweise erstattet | `PARTIALLY_REFUNDED` | ja |
| voll erstattet | `REFUNDED` | nein |
| Rückfrage der Bank (Inquiry) oder Streitfall offen | `DISPUTED` | nein |
| Streitfall ohne Verlust beendet | wie vor dem Streitfall, nach erstattetem Betrag | je nach Status |
| Streitfall verloren | `REFUNDED` | nein |

- Ein verlorener Streitfall zählt als erstattetes Geld: Der Betrag kommt zu `refundedAmount` dazu (höchstens bis zur Bestellsumme) und erscheint so in Umsatz und Exporten als Erstattung. Gebühren von Stripe für den Streitfall erfasst der Shop nicht. Deckt der Streitfall nur einen Teil ab, endet der Zugriff trotzdem.
- Ereignisse dürfen doppelt und in beliebiger Reihenfolge ankommen. Der Betrag stammt aus `amount_refunded` der Zahlung und sinkt nie, ein verlorener Streitfall bleibt verloren. Das heißt auch: Schlägt eine Erstattung bei Stripe nachträglich fehl (`refund.failed`), muss man die Bestellung von Hand korrigieren.
- Kommt ein Ereignis zu einer Zahlung des Shops an, bevor die Bestellung gespeichert ist, antwortet der Webhook mit 503 und Stripe sendet es erneut. Erkannt werden eigene Zahlungen an `metadata.source` am Payment Intent. Zahlungen anderer Anwendungen im selben Stripe-Konto werden mit 2xx ignoriert.
- Exporte und Übersicht ordnen Erstattungen dem Zeitraum zu, in dem die Bestellung angelegt wurde, nicht dem Tag der Erstattung. Ob das für die OSS-Meldung genügt, mit dem Steuerberater klären.

Der Webhook-Endpunkt in Stripe (`/api/webhooks/stripe`) muss diese Ereignisse abonnieren:

- `checkout.session.completed`
- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.closed`

Ein eingeschränkter API-Key (`rk_…`) braucht Schreibrecht auf Checkout Sessions und Refunds sowie Leserecht auf Payment Intents und Charges. Das Leserecht auf Charges ist für die Erstattung im Admin nötig: Sie liest vorher bei Stripe, was schon erstattet ist.

Ist eine Bestellung nach der Rückfrage oder dem Streitfall wieder ladbar und wurde die Bestellmail noch nie versendet, geht sie dann raus.

### Bekannte Grenzen

- Erstattung vor der Bestellung: Erstattet man, bevor `checkout.session.completed` verarbeitet ist, wird die Bestellung zunächst als bezahlt angelegt und gemailt. Erst die Wiederholung des Erstattungs-Ereignisses durch Stripe sperrt sie. Verschickte Links bleiben bis zu 7 Tage gültig.
- Zwei Streitfälle zu einer Zahlung: Verfolgt wird nur einer. Das zuletzt empfangene Ereignis bestimmt, ob die Bestellung als strittig gilt.
- Fehlgeschlagene Erstattung (`refund.failed`): Schlägt eine Erstattung erst nachträglich fehl, bleibt der Betrag im Shop erstattet. Die Bestellung muss man von Hand korrigieren, bis dahin lehnt der Admin weitere Erstattungen ab. Dann direkt in Stripe erstatten.
- Ereignisse von vor dem Abonnement werden nicht nachgeladen. Zeigt Stripe mehr erstattet als der Shop, lehnt der Admin die Erstattung ab. Die fehlenden Ereignisse im Stripe-Dashboard erneut senden, solange Stripe das anbietet, sonst die Bestellung von Hand korrigieren.
- Entscheidet die Bank einen verlorenen Streitfall nachträglich doch zugunsten des Shops, bleibt die Bestellung `REFUNDED`.

## Verbindung zum ascii_art-Repo

Die beiden Repos bleiben getrennt. Der Shop enthält keine Videos im Git.

- Gerenderte Dateien werden aus `ascii_art` nach Cloudflare R2 hochgeladen, in einen privaten Bucket für die Vollversionen und einen öffentlichen für die Vorschauen.
- Ein Skript in diesem Repo (`scripts/sync-assets`) liest die Szenen-Ordner von `ascii_art`, erzeugt Vorschauen mit Wasserzeichen und lädt alles hoch.
- Produktdaten (Name, Beschreibung, Preis, Dateiliste) liegen in der Datenbank. `scripts/sync-assets` liest die Szenen von dort. Ist die Datenbank nicht erreichbar oder mit `--from-json`, nimmt es `content/products/`.

Eine spätere Zusammenführung beider Repos ist per `git subtree` möglich. Vorher müssen die Videos in `ascii_art` auf Git LFS oder Releases umgestellt werden, weil die Git-Historie sonst sehr groß wird.

## Geplante Ordnerstruktur

```
ascii_shop/
├── app/                 # Next.js-Seiten: Start, Kategorie, Produkt, Warenkorb, Konto, Login, Rechtliches
│   └── api/             # Checkout, Stripe-Webhook, Better Auth, neue Download-Links
├── components/          # UI-Bausteine, z. B. Navbar, Video-Vorschau, Produktkarte
├── content/products/    # Seed-Quelle: eine Datei pro Szene, Reihenfolge in order.json
├── emails/              # Mailvorlagen (React Email)
├── lib/                 # Auth, Warenkorb, Zahlung, Webhook-Prüfung, signierte Links, DB-Client
├── prisma/              # Schema und Migrationen
├── scripts/             # Asset-Sync und Erzeugung der Vorschauen
├── public/              # Logo, Favicon, statische Bilder
├── DESIGN.md            # Design-System: Farben, Schrift, Komponenten, Hero
└── README.md
```

## Lokale Entwicklung

Lokal läuft alles mit Docker. `docker-compose.yml` enthält die Dienste `db` (PostgreSQL) und `app`.

- Alles lokal mit einem Befehl: `npm run dev`. Das Skript `scripts/dev.mjs` startet die Datenbank (`docker compose up -d --wait db`), wendet offene Migrationen an (`prisma migrate deploy`) und startet `next dev` auf Port 3000 (anderer Port: `PORT=3001 npm run dev`). Voraussetzung: Docker und eine `.env.local`. Strg+C beendet Next, die Datenbank läuft weiter.
- Nur Next ohne Datenbank und Migrationen: `npm run dev:next`.
- Alles in Docker wie in Produktion: `docker compose up --build`.
- Stripe-Webhooks lokal: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`.

Die Datenbank-Daten liegen in einem Docker-Volume und überstehen einen Neustart.

## Shop-Einstellungen: Fail-open

Die Einstellungen (`/admin/settings`) liegen in der Datenbank. Schlägt das Lesen fehl, gelten die Standardwerte: Shop offen, Checkout an. Der Fehler wird nur ins Log geschrieben (`[settings] read failed, using defaults`), die Besucher sehen nichts. Ein gesetzter Wartungsmodus oder Checkout-Stopp greift bei einem Datenbankausfall daher nicht. Die Health-Seite zeigt, ob der letzte Ladevorgang auf die Standardwerte zurückgefallen ist.

## Suchmaschinen und geteilte Links

Die öffentliche Adresse kommt zur Laufzeit aus `BETTER_AUTH_URL` (Ersatzwert `https://asciishop.com`). Die Auswahl liegt in `lib/seo.ts`.

- `/sitemap.xml` entsteht bei jedem Aufruf aus dem Katalog: Startseite, Kategorien mit sichtbarer Szene, Hauptszenen und `/install`.
- Die Rechtsseiten (`/imprint`, `/privacy`, `/terms`, `/withdrawal`) sind noch Platzhalter und stehen deshalb nicht in der Sitemap. Sobald die echten Texte da sind, in `sitemapPaths` ergänzen.
- `/robots.txt` sperrt nur `/api/`. Warenkorb, Konto, Anmeldung, Checkout und Admin tragen `noindex` und dürfen nicht gesperrt werden, sonst sieht kein Crawler das `noindex`.
- Die Canonical-Adresse einer Szene ist `/product/<Hauptszene>` ohne `?variant=`.
- Öffentliche Seiten bauen Canonical, OpenGraph und Twitter-Karte mit `pageMetadata`. Produktseiten teilen das Poster `desktop.jpg` (960x540) der gewählten Variante, alle anderen Seiten `public/og-default.png` (1200x630).
- Icons: `app/icon.svg`, `app/favicon.ico` und `app/apple-icon.png`.
- Cloudflare kann eine eigene `robots.txt` ausliefern („Managed robots.txt“). Nach dem Deploy prüfen, dass die Datei des Shops ankommt.

## Besucher-IP und Login-Limit

Better Auth begrenzt Anmeldeversuche pro IP-Adresse und liest sie aus `cf-connecting-ip` (`lib/security-rules.ts`). Diesen Header setzt Cloudflare. Damit ihn niemand fälschen kann, darf der Server Port 80 und 443 nur von den [Cloudflare-Adressen](https://www.cloudflare.com/ips/) annehmen. Nginx muss den Header unverändert weitergeben (Standard). Fehlt er, etwa in der lokalen Entwicklung ohne Cloudflare, teilen sich alle Besucher ein Limit.

## Betrieb: Backups, Wiederherstellung, Überwachung

### Backups

Der Dienst `backup` in `deploy/docker-compose.yml` nutzt das Shop-Image und startet jede Nacht um 02:00 UTC `scripts/backup-db`: `pg_dump` im Custom-Format, direkt durch `age` verschlüsselt, Upload nach `backups/ascii-shop-<Zeit>.dump.age` in einen eigenen Bucket. Der Server kennt nur den öffentlichen Schlüssel und kann seine Backups nicht lesen. Unverschlüsselt wird nichts hochgeladen, und die Buckets der Kundendateien lehnt das Skript ab.

Ohne die `BACKUP_`-Variablen sind Backups aus, der Dienst wartet nur und die Health-Seite meldet „Not configured“. Ist seit dem letzten Termin kein Backup gelungen, etwa direkt nach der Einrichtung, läuft es beim Start des Dienstes sofort. Ein Deploy beendet ein gerade laufendes Backup, der neue Container holt es nach.

Einrichtung, einmalig:

1. Auf dem eigenen Rechner, nicht auf dem Server, das Schlüsselpaar erzeugen: `age-keygen -o ascii-shop-backup.key`, ohne lokales `age` mit `docker run --rm ghcr.io/jona1502/ascii_shop:latest age-keygen > ascii-shop-backup.key`. Die Datei an zwei sicheren Orten aufbewahren, zum Beispiel im Passwortmanager. Ohne sie ist kein Backup lesbar. Der öffentliche Schlüssel steht in der Zeile `# public key:`, er beginnt mit `age1` und ist bei neueren `age`-Versionen rund 2000 Zeichen lang (er bleibt in einer Zeile).
2. In Cloudflare R2 einen neuen privaten Bucket anlegen, zum Beispiel `asciishop-backups`, ohne öffentliche Domain.
3. Einen eigenen R2-API-Token mit „Object Read & Write“ nur für diesen Bucket erstellen.
4. Im Bucket unter Settings eine Object-Lifecycle-Regel anlegen: Präfix `backups/`, Löschen nach 30 Tagen. Das Skript selbst löscht nie.
5. Empfohlen, ebenfalls unter Settings: eine Bucket-Lock-Regel mit Präfix `backups/` und 14 Tagen. Der Schlüssel darf auch löschen, die Sperre verhindert, dass ein übernommener Server die Backups vernichtet.
6. Die Variablen in die `.env` auf dem Server eintragen und `docker compose up -d` ausführen.

```
BACKUP_AGE_RECIPIENT=age1...
BACKUP_R2_BUCKET=asciishop-backups
BACKUP_R2_ACCESS_KEY_ID=
BACKUP_R2_SECRET_ACCESS_KEY=
```

`R2_ACCOUNT_ID` wird mitbenutzt. Danach mit `docker compose logs backup` und `/admin/settings/health` prüfen. Ein Backup von Hand, zum Beispiel vor einer riskanten Migration, denn jeder Push auf `main` wendet Migrationen beim Start an:

```
docker compose run --rm --no-deps backup node scripts/backup-db
```

Nicht im Backup: die `.env` des Servers und die Dateien in R2. Eine Kopie der `.env` gehört in den Passwortmanager.

### Wiederherstellung

`scripts/restore-db` spielt eine Datei in eine leere Datenbank ein, liest nur `RESTORE_DATABASE_URL` und bricht ab, sobald die Zieldatenbank Objekte enthält. Die laufende Datenbank kann so nicht überschrieben werden.

Neuer Server: `docker-compose.yml` und `.env` in das Verzeichnis legen, die Backup-Datei im R2-Dashboard herunterladen und mit dem privaten Schlüssel als `restore/backup.dump.age` und `restore/backup.key` daneben legen. Nur die Datenbank starten, weil `web` beim Start Tabellen anlegt:

```
docker compose up -d --wait db
docker compose run --rm --no-deps --user root -v "$PWD/restore:/restore:ro" backup \
  sh -c 'RESTORE_DATABASE_URL="$DATABASE_URL" node scripts/restore-db --file /restore/backup.dump.age --identity /restore/backup.key'
docker compose up -d --wait
rm -r restore
```

Probelauf auf dem eigenen Rechner, ohne den Server zu berühren, mit beiden Dateien im aktuellen Verzeichnis (empfohlen nach der Einrichtung und danach alle paar Monate):

```
docker run -d --name restore-test -e POSTGRES_PASSWORD=test postgres:17-alpine
docker exec restore-test sh -c 'until pg_isready -h 127.0.0.1 -q; do sleep 1; done'
docker run --rm --network container:restore-test --user root -v "$PWD:/restore:ro" \
  -e RESTORE_DATABASE_URL=postgresql://postgres:test@127.0.0.1:5432/postgres \
  ghcr.io/jona1502/ascii_shop:latest \
  node scripts/restore-db --file /restore/backup.dump.age --identity /restore/backup.key
docker rm -f -v restore-test
```

Am Ende gibt das Skript die Zeilenzahl je Tabelle aus.

### Überwachung

`/api/health` fragt die Datenbank ab und antwortet nur mit `{"ok":true}` (200) oder `{"ok":false}` (503). Darauf prüft der Docker-Healthcheck. Nach drei Fehlschlägen, also rund 90 Sekunden, gilt `web` als `unhealthy`. Docker startet deshalb nichts neu, kürzere Ausfälle der Datenbank ändern den Status nicht.

Extern einzurichten: ein Uptime-Dienst, der `https://<shop-domain>/api/health` alle paar Minuten abruft und bei allem außer Status 200 eine Mail schickt. Er ist nötig, weil der Shop einen Ausfall von Server, Datenbank oder Resend nicht selbst per Mail melden kann.

Mails an den Betreiber gehen über Resend an `OPERATOR_EMAIL`, sonst an `ADMIN_EMAIL`, und enthalten nur IDs:

| Anlass | Höchstens |
|---|---|
| Stripe-Webhook nicht verarbeitet | eine pro Stunde |
| Bestellmail nicht versendet | eine pro Stunde |
| Backup fehlgeschlagen, älter als 48 Stunden oder unvollständig eingerichtet | eine pro Tag |
| Neue Bestellung (unter Admin > Settings, ab Werk aus) | eine pro Bestellung |

Die Bremse liegt in der Tabelle `RateLimit`. Lehnt Resend eine Warnung ab, wird frühestens nach fünf Minuten beim nächsten Anlass erneut gesendet, der Fehler steht im Log (`[notify]`). Ist Resend kaputt oder die Datenbank weg, kommt keine Mail. Dafür sind der Uptime-Dienst, das Resend-Dashboard und der Filter „Mail not sent“ in den Bestellungen da.

Die Container-Logs sind auf 5 Dateien zu 10 MB je Dienst begrenzt. Den Stand des laufenden Images zeigt die Health-Seite als Commit (`GIT_SHA`, setzt die Deploy-Action).

## Rechtliche Seiten (Pflicht in Deutschland)

- Impressum
- Datenschutzerklärung (Stripe, Hetzner, Cloudflare, Resend, Analytics)
- AGB
- Widerrufsbelehrung mit dem Hinweis auf das Erlöschen des Widerrufsrechts bei digitalen Inhalten
- Preisangaben inklusive Umsatzsteuer

Diese Texte sollten von einem Generator oder Anwalt stammen, nicht selbst formuliert sein.

## Umgebungsvariablen

Werden in `.env.local` gesetzt und niemals committet:

```
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
DATABASE_URL=
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_PRIVATE=
R2_BUCKET_PUBLIC=
RESEND_API_KEY=
EMAIL_FROM=
ADMIN_EMAIL=
ADMIN_PASSWORD=
OPERATOR_EMAIL=
BACKUP_AGE_RECIPIENT=
BACKUP_R2_BUCKET=
BACKUP_R2_ACCESS_KEY_ID=
BACKUP_R2_SECRET_ACCESS_KEY=
```

`ADMIN_EMAIL` und `ADMIN_PASSWORD` legen beim Serverstart das Admin-Konto an oder aktualisieren es (Passwort mindestens 12 Zeichen). Ändert sich das Passwort in der Datei, werden bestehende Admin-Sitzungen beendet. Ändert sich die E-Mail, wandert die Admin-Rolle auf das neue Konto. Die Admin-Seite liegt unter `/admin`.

### Bestellungen im Admin

`/admin/orders` listet alle Bestellungen, neueste zuerst, mit 25 pro Seite. Die Suche findet Teile der E-Mail-Adresse sowie die exakte Bestell-ID, Stripe-Session-ID oder Payment-Intent-ID. Filter gibt es nach Status, Land, Zeitraum (Kalendertage in Europe/Berlin, jedes Ende darf offen bleiben) und „Mail not sent“ (bezahlt oder teilweise erstattet, aber ohne versendete Bestellmail). Alle Filter stehen in der URL.

Die Detailseite zeigt Bestelldaten mit Link zur Zahlung im Stripe-Dashboard, Positionen, aktive Download-Links, das Mail-Log und die Admin-Aktionen an dieser Bestellung. Ohne R2-Einstellungen steht dort „Downloads are currently unavailable.“

Aktionen, jede mit Eintrag im `AuditLog`:

- Bestellmail senden: Wurde noch keine Mail versendet, geht die Bestellbestätigung raus, sonst eine Mail mit neuen Download-Links. Nur für bezahlte oder teilweise erstattete Bestellungen und nicht an anonymisierte Adressen.
- Download-Links erneuern: erzeugt neue Links ohne Mail, nur für bezahlte oder teilweise erstattete Bestellungen.
- Erstatten (ganz oder teilweise): Der Server prüft den Betrag gegen den noch offenen Rest, liest dann bei Stripe die Zahlung und erstattet nur, wenn dort genau so viel erstattet ist wie im Shop. Ist Stripe nicht lesbar, wird nichts erstattet. Der Aufruf trägt einen Idempotency-Key, ein Doppelklick erstattet also nur einmal. Den Status ändert erst der Webhook. Während einer Rückfrage der Bank möglich (nur eine volle Erstattung erledigt sie), während eines Streitfalls nicht.
- Interne Notiz (höchstens 2000 Zeichen). Sie gehört zum DSGVO-Export und wird beim Anonymisieren gelöscht. Das Audit-Log hält nur die alte und neue Länge fest, nie den Text.

Grenzen:

- Nach einer Erstattung geht die nächste erst, wenn der Webhook die erste eingetragen hat.
- Bereits verschickte Links bleiben gültig, bis sie ablaufen (7 Tage). Widerrufen lassen sie sich noch nicht.

### Kundenverwaltung

`/admin/customers` listet Konten mit Suche (E-Mail, Name), Seiten, Bestellanzahl und Umsatz. Der Umsatz zählt wie die Berichte alle bezahlten Bestellungen, auch strittige, abzüglich der Erstattungen. Die Detailseite bietet: E-Mail als verifiziert markieren, Passwort-Reset-Mail senden (der normale Better-Auth-Ablauf), sperren und entsperren mit Grund, alle Sitzungen beenden, DSGVO-Export als JSON (ohne Passwort-Hashes und Tokens) und Anonymisieren.

- Anonymisieren löscht nicht: Die E-Mail wird zu `deleted-<id>@anonymized.invalid`, der Name wird geleert, das Konto bleibt dauerhaft gesperrt, Sitzungen, Zugänge (Passwort-Hashes) und offene Tokens werden gelöscht. Bestellungen bleiben wegen der Aufbewahrungspflicht erhalten, ihre E-Mail-Adresse wird ersetzt. Der Vorgang ist nicht umkehrbar. Der Audit-Eintrag enthält nur IDs und Zahlen, nie die alte Adresse.
- Das Better-Auth-Admin-Plugin ist nur für den Sperrstatus und die Anmeldeprüfung aktiv. Seine eigenen HTTP-Endpunkte (`/api/auth/admin/*`) sind abgeschaltet. Alle Aktionen laufen über `/api/admin/customers/[id]/...` mit Origin-Prüfung und Audit-Eintrag. Impersonation ist nicht erreichbar.
- Der Admin kann sich selbst und andere Admin-Konten weder sperren noch anonymisieren.
- Gesperrte Konten gelten überall als abgemeldet: `getSession` liefert `null`, solange eine Sperre läuft (ohne Ablaufdatum oder mit Ablauf in der Zukunft). Ein bereits anonymisiertes Konto kann nicht noch einmal gesperrt werden.
- Ein Admin-Verify (E-Mail als verifiziert markieren) verknüpft keine Gast-Bestellungen mit dem Konto. Das passiert nur über die normale Verifizierung per Link.
- Nach dem Anonymisieren bleibt bestehen und ist gegebenenfalls separat zu behandeln:
  - `DownloadEvent.ipHash` (gehashte IP-Adressen der Downloads)
  - ältere `AuditLog`-Einträge, etwa Sperrgründe, die vor dem Anonymisieren geschrieben wurden (der Log ist append-only)
  - Daten bei Stripe (Kunden, Zahlungen, Belege)
  - laufende Checkouts: eine bereits gestartete Stripe-Sitzung kann nach dem Anonymisieren noch bezahlt werden, die Bestellung hängt dann an der alten Adresse
- Bei den umgeschriebenen Mail-Log-Einträgen wird auch der Fehlertext (`EmailLog.error`) geleert.
- Offen für den Steuerberater oder Anwalt: Aufbewahrung und Löschfristen für die oben genannten Daten.

## Meilensteine

1. Grundgerüst: Next.js-Projekt, Docker mit Postgres, Prisma-Schema, Navbar, Startseite, Kategorie- und Produktseiten aus `content/products/`.
2. Konto: Registrieren, Anmelden, Passwort-Reset, Kontoeinstellungen mit Better Auth.
3. Warenkorb und Zahlung: Warenkorb für Gäste und Konten, Stripe Checkout, Webhook, Bestellbestätigung.
4. Auslieferung: signierte Download-Links, E-Mail-Versand, Downloads im Konto.
5. Vorschauen: Asset-Sync-Skript, Videos mit Wasserzeichen, Upload nach R2.
6. Rechtliches: Impressum, Datenschutz, AGB, Widerruf.
7. Launch: eigene Domain, Testkäufe, erste Szenen live.

## Offene Entscheidungen

- Umsatzsteuer: OSS-Registrierung oder Kleinunternehmerregelung
- Preis für ein späteres Bundle aller Szenen
- Domain und Shop-Name
- Ob und wie die Fußball-Szenen verkauft werden dürfen
- Analytics: keine, Plausible oder ähnlich datenschutzfreundlich
