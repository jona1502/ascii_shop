# ascii_shop

Webshop für animierte ASCII-Art-Wallpaper aus dem Repo [ascii_art](https://github.com/jona1502/ascii_art).

Dieses Dokument beschreibt, was der Shop tut und wie er aufgebaut ist.

- Lokal starten: [Lokale Entwicklung](#lokale-entwicklung)
- Betreiben, zurückrollen, wiederherstellen: [Betriebshandbuch](docs/betrieb.md)
- Design: [DESIGN.md](DESIGN.md), Arbeitsweise: [ORCHESTRA.md](ORCHESTRA.md), Entscheidungen: [docs/decisions](docs/decisions/)

## Ziel

Kunden kaufen fertige, nahtlos loopende ASCII-Wallpaper als digitalen Download, als Video für den Desktop oder als Standbild. Der Shop zeigt jede Szene mit animierter Vorschau und liefert nach der Zahlung die Dateien in der gewählten Auflösung aus.

## Produkte

Jede Szene aus `ascii_art` ist ein Produkt. Jede Szene liegt in diesen Formaten vor:

| Format | Datei | Auflösung |
|---|---|---|
| Desktop FHD | `<szene>-1920x1080.mp4` | 1920x1080 |
| Desktop 2K | `<szene>-2560x1440.mp4` | 2560x1440 |
| Desktop Ultrawide | `<szene>-3440x1440.mp4` | 3440x1440 |
| Desktop 4K | `<szene>-3840x2160.mp4` | 3840x2160 |
| Quadrat | `<szene>-art.mp4` | 1080x1080 |
| Standbilder | `<szene>-1920x1080.png`, `<szene>-2560x1440.png`, `<szene>-3440x1440.png`, `<szene>-3840x2160.png`, `<szene>-art.png` | wie die Videos |

Alle Videos: H.264, 60 fps, nahtloser Loop. Die Länge hängt von der Szene ab.

### Pakete

Jede Szene wird als genau ein Paket verkauft, dem „Wallpaper pack“ (Paket-ID `komplett`), für 3,00 € inklusive Umsatzsteuer. Eine Paketauswahl gibt es nicht.

Hochformat (1080x1920) wird nicht verkauft. Die Hochformat-Videos entstehen nur für eigene Social-Media-Beiträge.

| Paket | Preis | Enthält |
|---|---|---|
| Wallpaper pack (`komplett`) | 3,00 € | FHD, 2K, Ultrawide (3440x1440) und 4K als Video, Standbilder in 1920x1080, 2560x1440, 3440x1440 und 3840x2160, Quadrat (`<szene>-art.mp4` und `-art.png`) |

Neue Paketdateien müssen vor dem Deploy der Migration nach R2 hochgeladen werden (`scripts/sync-assets --from-json`), sonst bekommen Kunden Links auf fehlende Dateien. Das gilt auch für bestehende Käufer: Neu angeforderte Links enthalten die Dateien, die die Szene zu diesem Zeitpunkt hat.

`scripts/sync-assets --check --from-json` lädt nichts hoch. Es fragt den privaten Bucket nach jeder Datei jeder Szene, vergleicht die Größe mit den gefundenen Renderdateien und endet mit Fehler, wenn etwas fehlt. Ohne `--from-json` prüft es die Dateilisten aus der Datenbank (alle Szenen außer Entwürfen). Erst mergen, wenn der Lauf ohne Fehler endet.

### Kategorien

Jede Szene gehört zu einer Kategorie. Die Kategorien liegen in der Datenbank und werden im Admin verwaltet (siehe „Kategorien im Admin“). Der erste Import legt diese an (`content/categories.json`):

| Kategorie | Slug | Szenen |
|---|---|---|
| Natur | `nature` | `aurora`, `campfire`, `underwater`, `sakura` |
| Städte | `cities` | `cologne`, `cologne_day`, `bielefeld`, `nyc` |
| Fußball | `football` | `fc_koeln`, `arminia` (Entwurf, nicht im Shop sichtbar, siehe unten) |

Mögliche Erweiterungen, später zu entscheiden:

- Bundle aller Szenen zum Paketpreis
- Szenen-Pakete nach Thema (Städte, Natur, Fußball)
- Auftragsarbeiten: eigene Stadt oder eigenes Motiv als Wallpaper

## Rechtlicher Hinweis zu den Fußball-Szenen

`fc_koeln` und `arminia` nutzen keine offiziellen Wappen, zeigen aber Vereinsfarben, Stadien und Vereinsnamen. Der Verkauf solcher Motive kann Marken- und Namensrechte der Vereine verletzen. Bevor diese Szenen in den Shop kommen, muss geklärt sein, ob sie verkauft werden dürfen, zum Beispiel über eine Lizenz des Vereins. Bis dahin sind beide Szenen Entwürfe: Der Shop zeigt weder sie noch die Kategorie Fußball. Die Vorschaudateien liegen weiter im öffentlichen Bucket.

## Stack

| Teil | Wahl | Begründung |
|---|---|---|
| Frontend | Next.js (App Router) mit TypeScript | Seiten rendern zur Laufzeit auf dem Server, API-Routen im selben Projekt |
| Styling | Tailwind CSS mit den Tokens aus [DESIGN.md](DESIGN.md) | Schlichter weißer Shop, ASCII nur in der Hero |
| Zahlung | Stripe Checkout mit Stripe Tax | Volle Kontrolle über Checkout und Daten, Stripe Tax berechnet die Umsatzsteuer je Kundenland |
| ORM | Prisma | Schema, Migrationen und typsicherer Zugriff auf Postgres |
| Login | Better Auth mit Prisma-Adapter | E-Mail und Passwort, Bestätigen der Adresse per 6-stelligem Code (10 Minuten gültig, 5 Versuche, höchstens 5 Codes je Adresse und Stunde), Passwort-Reset per Link, Mails per Resend, Sessions in Postgres |
| E-Mail | Resend | Einfache API für die Bestellmails mit den Download-Links |
| Datenbank | PostgreSQL (Docker-Container auf dem Server) | Bestellungen, Kunden-E-Mails und ausgestellte Download-Links |
| Dateien | Cloudflare R2 (S3-kompatibel) | Keine Kosten für ausgehenden Traffic, wichtig bei 4K-Videos |
| Auslieferung | Eigene Download-Route, Weiterleitung auf kurzlebige R2-Adressen | Dateien sind nicht öffentlich abrufbar, Zugriff lässt sich sofort beenden |
| Hosting | Eigener Server bei Hetzner, Docker-Container | Volle Kontrolle, feste niedrige Kosten |
| Build und Deploy | GitHub Actions, Image in GitHub Container Registry (ghcr.io) | Jeder Push auf `main` außer reinen Doku-Änderungen baut ein neues Image, der Server zieht es |
| DNS und Proxy | Cloudflare | DNS, TLS und Schutz vor dem Server, passt zu R2 |

Stripe ist kein Merchant of Record. Beim Verkauf digitaler Güter an Privatkunden in der EU gilt die Umsatzsteuer des Kundenlandes. Stripe Tax berechnet sie und weist sie aus, abführen muss sie der Shop-Betreiber selbst, in der Regel über das OSS-Verfahren beim Bundeszentralamt für Steuern. Bei Kleinunternehmerregelung und unter 10.000 € EU-Auslandsumsatz pro Jahr gelten Ausnahmen. Das vor dem Launch mit einem Steuerberater klären.

Die Datenbank lässt sich täglich verschlüsselt nach R2 sichern, siehe [Backups](docs/betrieb.md#backups).

## Seiten und Navigation

Die Website ist vollständig auf Englisch: Texte, Routen, Mails und Rechtsseiten. Die Rechtsseiten müssen trotzdem deutschem Recht genügen (Impressum, Widerrufsbelehrung).

### Navbar (auf allen Seiten)

- Links: Logo, führt zur Startseite.
- Mitte: die sichtbaren Kategorien aus der Datenbank.
- Rechts: Warenkorb-Symbol mit Anzahl der Positionen, daneben „Sign in“ und „Sign up“. Eingeloggt ersetzt ein Konto-Menü die beiden Links (Bestellungen, Kontoeinstellungen, Abmelden).
- Mobil: Kategorien im Menü hinter einem Burger-Symbol, Warenkorb bleibt sichtbar.

### Routen

| Route | Inhalt |
|---|---|
| `/` | Showcase: große animierte Szene als Hero, Bereiche „New“ und „Popular“, eine Kachel pro sichtbarer Kategorie. Hero-Link und Listen kommen aus dem Katalog (siehe „Katalog im Admin“) |
| `/category/[slug]` | Raster aller Szenen der Kategorie, Vorschau läuft beim Hover |
| `/product/[slug]` | Links die Vorschau (Video oder Bild, umschaltbar zwischen Desktop und Quadrat). Rechts Titel, Beschreibung (Leerzeilen trennen Absätze), Preis, Button „Add to cart“, Paketinhalt nach Verwendung, ausklappbare Dateiliste |
| `/cart` | Positionen mit Paket und Preis, entfernen, Summe inklusive Umsatzsteuer, weiter zum Checkout |
| `/sign-in`, `/sign-up`, `/forgot-password` | Login über Better Auth |
| `/account` | Bestellungen mit Download-Links, neue Links anfordern |
| `/account/custom`, `/account/custom/[id]` | Individuelle Aufträge mit dem Chat zum Betreiber. Der Reiter erscheint erst mit einem bezahlten Auftrag. Der Betreiber antwortet unter `/admin/custom` |
| `/account/settings` | Name, E-Mail, Passwort ändern, Konto löschen |
| `/checkout/success` | Bestätigung mit Download-Links |
| `/install` | Anleitung zum Einrichten der Wallpaper |
| `/help` | Kontakt (nur mit `SUPPORT_EMAIL`), kurze Antworten und das Formular für neue Download-Links, ohne Konto erreichbar über den Footer und die Bestellmail |
| `/imprint`, `/privacy`, `/terms`, `/withdrawal` | Rechtliche Seiten (Impressum, Datenschutz, AGB, Widerruf) |
| `/withdraw` | Elektronische Widerrufsfunktion, nur wenn unter Admin, Settings eingeschaltet (ab Werk aus), sonst 404. [Entscheidung](docs/decisions/2026-12-22-widerrufsfunktion.md) |

### Warenkorb und Konto

- Kaufen geht auch ohne Konto (Gastkauf). Die Download-Links kommen dann nur per E-Mail.
- Der Warenkorb eines Gastes liegt in einem Cookie. Beim Anmelden wird er mit dem Warenkorb des Kontos zusammengeführt.
- Registriert sich jemand später mit der E-Mail-Adresse eines Gastkaufs, wird die Bestellung nach der E-Mail-Verifizierung dem Konto zugeordnet.
- Dieselbe Szene im selben Paket kann nur einmal im Warenkorb liegen.
- Angemeldete Kunden mit bestätigter Adresse sehen auf der Produktseite und im Warenkorb „You already own this“, wenn eine bezahlte Bestellung die Szene enthält (`lib/ownership.ts`). Erneut kaufen geht trotzdem. Gäste sehen nie einen Hinweis.

### Datenmodell (Prisma)

- `User`, `Session`, `Account`, `Verification`: von Better Auth vorgegeben
- `Cart`, `CartItem` (Szene, Paket): nur für eingeloggte Kunden
- `Order` (Stripe-Session-ID, Payment-Intent-ID, E-Mail, optional `User`, Summe, Status, Zeitpunkt einer fehlgeschlagenen Zahlung, erstatteter Betrag, Stand eines Streitfalls, Zeitpunkt und Wortlaut der Zustimmung), `OrderItem` (Szene, Name beim Kauf, Paket, Preis)
- `DownloadLink` (Bestellposition, Datei, Ablaufdatum, Zähler, Zeitpunkt des Widerrufs), `DownloadEvent` (Protokoll der Downloads)
- `Withdrawal`: Widerrufserklärungen aus `/withdraw`, ohne Fremdschlüssel zur Bestellung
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
- Eine Szene anlegen: Der Slug (`^[a-z0-9_]+$`, eindeutig, `new` ist reserviert) wird einmal beim Anlegen gesetzt und ist danach nicht mehr änderbar, weil Bestellungen ihn verwenden. Preis in Euro (gespeichert in Cent, größer als 0). Von Hand angelegte Szenen starten als Entwurf, weil sie noch keine Dateien haben. Szenen aus dem Speicher („New scenes in storage“) haben ihre Dateien schon und lassen sich mit „Publish now“ direkt live anlegen.
- Status `LIVE` verlangt ein verkaufbares Pack: mindestens eine Datei und einen Preis größer als 0 (`isSellablePack`). Sonst lehnt der Server mit einer klaren Meldung ab. Die letzte Datei einer Live-Szene lässt sich nicht entfernen.
- Löschen geht nur für Szenen ohne Bestellung und ohne Varianten. Sonst bleibt „Archivieren“. Archivierte Szenen sind im Shop unsichtbar, bezahlte Bestellungen behalten ihre Downloads. Dateien im Bucket bleiben beim Löschen einer Szene liegen.
- Varianten: Die Hauptszene bekommt Gruppenname und Label, jede Variante wählt die Hauptszene und braucht ein Label. Es gibt nur eine Ebene.
- Startseite: „Popular“ zeigt die Szenen mit Featured (nach Reihenfolge), „New“ die ersten Live-Szenen nach Reihenfolge, beide ohne Entwürfe und Archiviertes. Der Hero-Link zeigt auf die erste Featured-Live-Szene, sonst auf die erste Live-Szene, und fehlt ohne Live-Szene. Ohne gesetztes Featured ist „Popular“ ausgeblendet.
- Jede Änderung schreibt einen Eintrag in `AuditLog` (in derselben Transaktion) und ruft `revalidateCatalog` auf.

### Kategorien im Admin (`/admin/categories`)

- Anlegen, umbenennen, sortieren, ausblenden, mit Beschreibung und Titelbild. Jede Änderung steht im `AuditLog` und gilt beim nächsten Seitenaufruf.
- Der Slug (Kleinbuchstaben und Ziffern, verbunden mit `-` oder `_`) ist Teil der Adresse `/category/<slug>` und nach dem Anlegen fest. Pfade der Seite wie `cart`, `admin` oder `new` sind reserviert.
- Im Shop (Navbar, Startseite, Kategorieseite, 404, Sitemap, Statistik) erscheint eine Kategorie nur, wenn sie nicht ausgeblendet ist und mindestens eine sichtbare Hauptszene hat. Sonst antwortet ihre Adresse mit 404, wie bei einer versteckten Szene. Eine neue Kategorie erscheint also erst mit ihrer ersten sichtbaren Szene.
- Ausblenden betrifft nur die Kategorie. Ihre Szenen bleiben sichtbar und kaufbar, die Produktseite nennt die Kategorie ohne Link. Was verkauft wird, entscheidet allein der Status der Szene. Bestellungen ändern sich nie.
- Titelbild ist die Vorschau einer gewählten Szene der Kategorie. Ohne Wahl, oder wenn die Szene nicht mehr sichtbar ist oder verschoben wurde, die erste Szene.
- Löschen geht nur für Kategorien ohne Szenen (auch ohne Entwürfe und archivierte).
- Ist die Datenbank nicht erreichbar, fehlen die Kategorie-Links in Navbar und 404-Seite, die Seiten selbst bleiben erreichbar.
- Rollback: Das vorige Image läuft auf dem neuen Schema. Es kennt nur `nature`, `cities` und `football`, Szenen neuer Kategorien zeigt es nicht an.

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
2. Im Warenkorb klickt der Kunde auf „Checkout“ und wird zu Stripe Checkout weitergeleitet. Preise werden dabei serverseitig aus der Datenbank gelesen, nie aus dem Browser übernommen. Der Browser nennt nur die angezeigte Summe, damit nie mehr berechnet wird als gezeigt. Mengenrabatt und Rabattcodes sind möglich und ab Werk aus, siehe [Rabatte](docs/betrieb.md#rabatte).
3. Vor der Zahlung stimmt der Kunde ausdrücklich zu, dass die Lieferung sofort beginnt und er damit sein Widerrufsrecht verliert (Pflicht bei digitalen Inhalten). Der Wortlaut steht an einer Stelle (`lib/consent.ts`) und wird mit der Bestellung gespeichert. Eine Warenkorbseite, die noch einen älteren Wortlaut zeigt, muss vor dem Kauf neu geladen werden.
4. Stripe meldet den abgeschlossenen Checkout per Webhook (`checkout.session.completed`) an den Shop. Der Shop prüft die Signatur und speichert die Bestellung in Postgres. Ist die Zahlung noch nicht bestätigt, etwa bei einer Lastschrift, bleibt die Bestellung ausstehend, und erst `checkout.session.async_payment_succeeded` löst Schritt 5 aus, siehe [Zahlungsarten](docs/betrieb.md#zahlungsarten).
5. Der Shop erzeugt Download-Links für alle Dateien der gekauften Pakete und schickt sie per Resend als E-Mail. Zusätzlich erscheinen sie auf der Bestätigungsseite.
6. Die Links laufen nach 7 Tagen ab. Mit Bestellnummer und E-Mail-Adresse oder im Konto lassen sich neue Links anfordern.
7. Erstattungen und Zahlungsstreitfälle meldet Stripe ebenfalls per Webhook, siehe „Erstattungen und Streitfälle“.

## Bestellmail

Die Mail belegt für sich, was gekauft wurde: Bestellnummer, Bestelldatum, je Szene Name, Preis und Dateien, Summe in der gespeicherten Währung sowie Zeitpunkt und Wortlaut der Zustimmung. Sie enthält nur, was an der Bestellung gespeichert ist, nie den heutigen Katalog. So bleibt der Inhalt beim erneuten Versuch mit demselben Idempotency-Key gleich, auch wenn inzwischen eine Szene geändert wurde. Erstattungen nennen nur die späteren Mails mit neuen Links.

Fehlt ein Wert bei alten Bestellungen, fällt er weg: Ohne gespeicherten Namen steht die Kennung der Szene da, ohne gespeicherten Wortlaut ein allgemeiner Satz zur Zustimmung.

Noch nicht enthalten: Angaben zum Verkäufer (#34), Steuerzeile (#35), AGB und Widerrufsbelehrung (mit Anwalt klären).

## Downloads

Alle Links in Mail, Konto, Erfolgsseite und Admin zeigen auf den Shop: `/download/<Link-ID>.<Signatur>`. Die Signatur ist ein HMAC über die ID mit einem aus `BETTER_AUTH_SECRET` abgeleiteten Schlüssel. Sie steht nicht in der Datenbank, ein Backup enthält also keine benutzbaren Links. Ein neues `BETTER_AUTH_SECRET` macht alle verschickten Links ungültig, Kunden fordern dann neue an.

Die Route prüft Bestellstatus, Widerruf, Ablauf (7 Tage) und Limit und leitet dann mit 302 auf eine 10 Minuten gültige R2-Adresse weiter. Die Dateien laufen nie durch den Server.

- Limit: 50 Downloads pro Link, also pro Datei. Großzügig, weil abgebrochene 4K-Downloads neu starten und sich Mail-Scanner mit normalen GET-Aufrufen nicht vom Kunden unterscheiden lassen. Neue Links beginnen bei null.
- `HEAD`-Anfragen und Vorabrufe von Browsern und Vorschauen zählen nicht und werden nicht protokolliert.
- Ein abgelehnter Link führt auf `/download/unavailable` mit einem Weg zu neuen Links. Die Seite nennt den Grund nicht, außer beim Ablauf.
- Ist die Datenbank nicht erreichbar, antwortet die Route mit 503. Der Link wird dabei nicht verbraucht.
- Setzt ein Browser einen Download nach mehr als 10 Minuten fort, kann R2 die alte Adresse ablehnen. Dann den Link erneut anklicken.
- Eine schon ausgestellte R2-Adresse lässt sich nicht widerrufen. Nach einer Erstattung oder einem Widerruf bleibt sie höchstens 10 Minuten nutzbar.

Die Nutzung eines gültig signierten Links landet in `DownloadEvent`: Zeit, Link, Bestellung, Datei, Ergebnis (`redirected`, `forbidden`, `revoked`, `expired`, `limit`) und ein HMAC der IP-Adresse aus `cf-connecting-ip`. Jede Weiterleitung wird festgehalten, eine Ablehnung höchstens einmal pro Link, Ergebnis und Stunde (UTC), damit wiederholte Aufrufe die Tabelle nicht füllen. Zu anonymisierten Bestellungen wird kein IP-Hash gespeichert. `redirected` heißt, dass der Shop weitergeleitet hat, nicht dass die Datei vollständig ankam, und kann auch von einem Mail-Scanner stammen. Das Protokoll wird nach 180 Tagen gelöscht (`lib/download-rules.ts`), abgelaufene Links 180 Tage nach ihrem Ablauf, beides vom täglichen [Aufräumlauf](docs/betrieb.md#aufräumlauf).

Übergang: Vor dieser Version verschickte Mails enthalten direkte R2-Adressen. Sie gelten bis zu ihrem Ablauf (höchstens 7 Tage) weiter, lassen sich nicht widerrufen und werden nicht protokolliert. Sieben Tage nach dem Deploy können dieser Absatz, der Punkt „Übergang“ unter „Bestellungen im Admin“ und der zweite Absatz im Widerrufs-Dialog (`order-actions.tsx`) weg.

## Erstattungen und Streitfälle

Der Status einer Bestellung kommt allein aus dem Webhook, egal ob im Admin oder im Stripe-Dashboard erstattet wurde.

| Stand | Status | Downloads, neue Links, Bestellmail |
|---|---|---|
| Zahlung ausstehend | `PENDING` | nein |
| Zahlung fehlgeschlagen | `PENDING` mit `paymentFailedAt` | nein |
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
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.closed`

Ein eingeschränkter API-Key (`rk_…`) braucht Schreibrecht auf Checkout Sessions und Refunds sowie Leserecht auf Payment Intents und Charges. Das Leserecht auf Charges ist für die Erstattung im Admin nötig: Sie liest vorher bei Stripe, was schon erstattet ist. Die Health-Seite fragt zusätzlich den Kontostand ab und braucht dafür Leserecht auf Balance. Ohne dieses Recht zeigt nur ihre Zeile „Stripe“ ein Problem.

Ist eine Bestellung nach der Rückfrage oder dem Streitfall wieder ladbar und wurde die Bestellmail noch nie versendet, geht sie dann raus.

### Bekannte Grenzen

- Erstattung vor der Bestellung: Erstattet man, bevor `checkout.session.completed` verarbeitet ist, wird die Bestellung zunächst als bezahlt angelegt und gemailt. Erst die Wiederholung des Erstattungs-Ereignisses durch Stripe sperrt sie und damit auch die verschickten Links.
- Zwei Streitfälle zu einer Zahlung: Verfolgt wird nur einer. Das zuletzt empfangene Ereignis bestimmt, ob die Bestellung als strittig gilt.
- Fehlgeschlagene Erstattung (`refund.failed`): Schlägt eine Erstattung erst nachträglich fehl, bleibt der Betrag im Shop erstattet. Die Bestellung muss man von Hand korrigieren, bis dahin lehnt der Admin weitere Erstattungen ab. Dann direkt in Stripe erstatten.
- Ereignisse von vor dem Abonnement werden nicht nachgeladen. Zeigt Stripe mehr erstattet als der Shop, lehnt der Admin die Erstattung ab. Die fehlenden Ereignisse im Stripe-Dashboard erneut senden, solange Stripe das anbietet, sonst die Bestellung von Hand korrigieren.
- Entscheidet die Bank einen verlorenen Streitfall nachträglich doch zugunsten des Shops, bleibt die Bestellung `REFUNDED`.

## Stripe-Livebetrieb

Ob der Shop echtes Geld annimmt, entscheidet allein `lib/stripe-mode.ts` aus dem Präfix von `STRIPE_SECRET_KEY`. Ein Live-Key gilt nur, wenn zugleich `STRIPE_LIVE_MODE=true`, `NODE_ENV=production` und `BETTER_AUTH_URL` eine https-Adresse ist, die nicht auf den eigenen Rechner zeigt. `NODE_ENV` allein genügt nicht, weil auch die lokalen Container damit laufen.

| Key | `STRIPE_LIVE_MODE` | Ergebnis |
|---|---|---|
| Test | leer oder `false` | Testmodus, unabhängig von `NODE_ENV` und Adresse |
| Test | `true` | Checkout nicht verfügbar, damit Produktion nie gegen Testzahlungen liefert |
| Live | `true`, Produktion, https | Livemodus |
| Live | alles andere | Checkout nicht verfügbar |
| fehlt oder unbekannt | egal | Checkout nicht verfügbar |

Jeder andere Wert des Schalters (etwa `1`) sperrt den Checkout ebenfalls. Den Grund nennt das Log beim Checkout (`Stripe checkout failed`) und die Zeile „Payments“ der Health-Seite, ohne Teile des Keys. Solange der Key gesperrt ist, sind auch Erstattungen aus dem Admin nicht möglich.

### Webhook und Modus

Angewendet wird ein Ereignis nur, wenn sein `livemode` zum Modus des Shops passt. Sonst schreibt der Shop `Stripe event was not applied` ins Log, merkt sich das Ereignis und zeigt es sieben Tage lang auf der Health-Seite als „Refused webhook“, Live-Ereignisse vor Testereignissen.

| Fall | Antwort | Grund |
|---|---|---|
| Testereignis, Shop hat einen Live-Key | 204 | Es ist kein Geld geflossen, Wiederholungen bringen nichts |
| Live-Ereignis, Shop im Testmodus oder Key gesperrt | 503 | Jemand hat bezahlt. Stripe sendet bis zu drei Tage lang erneut, nach der Korrektur kommt die Bestellung an |
| Testereignis, Key gesperrt und kein Live-Key | 503 | Falsche Einstellung, nach der Korrektur wird nachgeholt |
| Signatur passt nicht zu `STRIPE_WEBHOOK_SECRET` | 400 | Stripe wiederholt, im Log steht `Stripe webhook rejected` |

Ein Endpunkt im Testmodus, der zusätzlich auf den Live-Shop zeigt, hat ein eigenes Secret und scheitert schon an der Signatur. Stripe versucht es im Testmodus nur dreimal innerhalb weniger Stunden. Kommt dagegen ein Testereignis mit gültiger Signatur beim Live-Shop an, steht im Shop das Secret des Test-Endpunkts, und echte Ereignisse würden abgewiesen. Deshalb erscheint auch dieser Fall auf der Health-Seite.

### Testbestellungen

Der Modus einer Bestellung ergibt sich aus der gespeicherten Session-ID (`cs_test_` oder `cs_live_`). Im Admin tragen Testbestellungen das Etikett „Test“. Sobald ein Live-Key eingetragen ist, zählen sie nicht mehr in Übersicht, Exporten, Kundenumsatz und Besucherstatistik, auch dann nicht, wenn der Schalter aus ist. Im Testmodus zählen alle Bestellungen. Erstatten lässt sich eine Bestellung nur mit einem Key ihres Modus.

Testbestellungen verlieren mit dem Umstellen auf den Live-Key ihre Downloads: keine Links im Konto und auf der Erfolgsseite, keine neuen Links, keine Bestellmail, auch nicht aus dem Admin. So behält niemand Dateien, die nur mit einer Testkarte bezahlt wurden. Auch bereits verschickte Links funktionieren dann nicht mehr. Die Regel folgt allein dem Key (`canDownload` und `downloadableWhere` in `lib/order-status.ts`). Im Testmodus ändert sich nichts.

### Scharfschalten und zurück

Die Schritte dafür stehen im Betriebshandbuch unter [Stripe scharfschalten und zurück](docs/betrieb.md#stripe-scharfschalten-und-zurück).

## Verbindung zum ascii_art-Repo

Die beiden Repos bleiben getrennt. Der Shop enthält keine Videos im Git.

- Gerenderte Dateien werden aus `ascii_art` nach Cloudflare R2 hochgeladen, in einen privaten Bucket für die Vollversionen und einen öffentlichen für die Vorschauen.
- Eine neue Szene rendert, prüft und lädt `scripts/publish-scene <szene>` in einem Schritt hoch, siehe [Neue Szene veröffentlichen](docs/betrieb.md#neue-szene-veröffentlichen).
- Das Paket eines individuellen Auftrags lädt `scripts/publish-scene --private <auftrags-id> <szene>` nur in den privaten Bucket, siehe [Individuelle Wallpaper](docs/betrieb.md#individuelle-wallpaper).
- Ein Skript in diesem Repo (`scripts/sync-assets`) liest die Szenen-Ordner von `ascii_art`, erzeugt Vorschauen mit Wasserzeichen und lädt alles hoch.
- Produktdaten (Name, Beschreibung, Preis, Dateiliste) liegen in der Datenbank. `scripts/sync-assets` liest die Szenen von dort. Ist die Datenbank nicht erreichbar oder mit `--from-json`, nimmt es `content/products/`.

Eine spätere Zusammenführung beider Repos ist per `git subtree` möglich. Vorher müssen die Videos in `ascii_art` auf Git LFS oder Releases umgestellt werden, weil die Git-Historie sonst sehr groß wird.

## Vorschauen und Ladezeit

`scripts/sync-assets` erzeugt je Szene und Format, mit unverändertem Ausschnitt und Wasserzeichen:

| Datei | Inhalt |
|---|---|
| `desktop.mp4`, `desktop.jpg` | wie bisher, H.264 und JPEG mit 960 px, eine Stunde Speicherzeit |
| `desktop.<prüfsumme>.mp4` und `.jpg` | dieselben Dateien unter einem Namen, der sich mit dem Inhalt ändert |
| `desktop-av1.<prüfsumme>.mp4` | AV1, nur wenn kleiner als das MP4 |
| `desktop-card.<prüfsumme>.mp4`, `desktop-card-av1.<prüfsumme>.mp4` | 768 px für die Karten, jeweils nur wenn kleiner als die größere Fassung. Nur Format Desktop |
| `desktop-480.<prüfsumme>.avif`, `desktop-960.<prüfsumme>.avif` | Poster für `srcset`, JPEG bleibt der Rückfall |
| `manifest.json` (im Wurzelverzeichnis) | welche dieser Dateien es gibt |

Dateien mit Prüfsumme bekommen `Cache-Control: public, max-age=31536000, immutable`. `quadrat` entsteht genauso, ohne Kartenfassung.

Der Shop rät keine Dateinamen: Der Server liest `manifest.json` aus dem Vorschau-Bucket (`R2_PUBLIC_URL`), lokal aus `public/previews/`, und behält es fünf Minuten im Speicher. Was dort nicht steht, wird nicht angefragt. Ohne Manifest, also mit den bisherigen Dateien, nutzt der Shop `desktop.mp4` und `desktop.jpg`. Neue Dateien brauchen deshalb kein Deployment. Das Skript schreibt das Manifest erst nach den Dateien, die es nennt, und behält die Einträge anderer Szenen. Lässt es sich nicht lesen, bricht es ab, statt es zu überschreiben. Zwei Läufe gleichzeitig darf es nicht geben, der spätere würde Einträge des früheren verlieren.

### Neue Vorschauen erzeugen und hochladen

1. `ffmpeg` mit `libx264`, `libsvtav1`, `libaom-av1` und `drawtext` installiert haben, dazu den Checkout von `ascii_art` mit den fertigen Renderings.
2. Die `R2_`-Werte in `.env.local` eintragen und `DATABASE_URL` auf die Datenbank mit den Szenen zeigen lassen (sonst `--from-json`).
3. `scripts/sync-assets --dry-run <pfad/zu/ascii_art>` zeigt, was entsteht, und prüft, ob alle Dateien da sind.
4. Zuerst eine Szene: `scripts/sync-assets <pfad/zu/ascii_art> aurora`. Der Aufruf lädt auch die Vollversionen dieser Szene erneut in den privaten Bucket.
5. Nach fünf Minuten die Seite dieser Szene ansehen, vor allem die Schärfe der Zeichen.
6. Danach alle: `scripts/sync-assets <pfad/zu/ascii_art>`. Das dauert einige Minuten.

Zurück zum alten Stand: `manifest.json` im Vorschau-Bucket löschen. Alte Dateien mit Prüfsumme bleiben im Bucket liegen und können bei Bedarf von Hand entfernt werden.

Ob der Shop-Stand mit diesem Verhalten ausgerollt ist, spielt für das Hochladen keine Rolle, ältere Stände nutzen weiter `desktop.mp4` und `desktop.jpg`.

### Was der Browser lädt

- Auf Touch-Geräten spielt höchstens ein Video, das am besten sichtbare, und erst nach 0,3 Sekunden.
- Bei Datensparmodus oder einer Verbindung unterhalb von 4G gibt es nur Bilder. Safari und Firefox melden beides nicht, dort bleibt es bei Videos.
- Videos werden erst geladen, wenn die Vorschau sichtbar ist. Bilder unterhalb des sichtbaren Bereichs werden verzögert geladen, das erste große Bild einer Kategorie- oder Produktseite mit Vorrang.

## Ordnerstruktur

```
ascii_shop/
├── app/                  # Next.js-Seiten (Shop, Konto, Rechtliches), dazu:
│   ├── admin/            #   Admin-Oberfläche
│   ├── api/              #   Checkout, Stripe-Webhook, Better Auth, Admin-API, Health
│   └── download/         #   Download-Route
├── components/           # UI-Bausteine, z. B. Navbar, Vorschau, Produktkarte
├── content/              # Seed-Quelle: Szenen in products/, Kategorien in categories.json
├── emails/               # Mailvorlagen (React Email)
├── lib/                  # Logik: Auth, Warenkorb, Zahlung, Downloads, Katalog, Berichte, Backups
├── prisma/               # Schema und Migrationen
├── scripts/              # Lokaler Start, Asset-Sync, Seed, Backup und Wiederherstellung
├── tests/                # node --test
├── public/               # Statische Dateien, lokale Vorschauen (nicht im Git)
├── deploy/               # Compose-Datei des Servers
├── .github/              # CI, Deploy, Rollback, Dependabot
├── docs/                 # Betriebshandbuch, Entscheidungen, Plan
├── instrumentation.ts    # Läuft beim Serverstart: Admin-Konto, Katalog-Import, Backup-Wächter
├── docker-compose.yml    # Nur lokale Entwicklung
└── Dockerfile
```

## Lokale Entwicklung

Voraussetzungen: Git, Node.js 24 mit npm, Docker mit dem Compose-Plugin.

```
git clone https://github.com/jona1502/ascii_shop.git
cd ascii_shop
npm ci
cp .env.example .env.local
```

In `.env.local` drei Werte setzen, alles andere kann so bleiben:

- `BETTER_AUTH_SECRET`: Ausgabe von `openssl rand -hex 32`
- `ADMIN_EMAIL`: eine beliebige Adresse, zum Beispiel `admin@example.com`
- `ADMIN_PASSWORD`: mindestens 12 Zeichen

Dann:

```
npm run dev
```

Der Shop läuft auf http://localhost:3000, der Admin nach der Anmeldung unter `/admin`. Das Skript `scripts/dev.mjs` startet die Datenbank (`docker compose up -d --wait db`, Port 55432), wendet offene Migrationen an und startet `next dev`. Beim ersten Start wird der Katalog aus `content/products/` importiert. Strg+C beendet Next, die Datenbank läuft weiter (`docker compose stop db` hält sie an). Ihre Daten liegen in einem Docker-Volume und überstehen einen Neustart.

Was ohne fremde Dienste nicht geht:

| Fehlt | Folge |
|---|---|
| Vorschauen | Die Videos fehlen, denn sie liegen nicht im Git. Mit einem Checkout von `ascii_art` neben diesem Repo und `ffmpeg` erzeugt `scripts/sync-assets --local` sie nach `public/previews/` |
| `STRIPE_SECRET_KEY` (Test-Key) | Der Checkout meldet „Checkout is temporarily unavailable.“ |
| `RESEND_API_KEY`, `EMAIL_FROM` | Keine Mails. Neue Kundenkonten bekommen keinen Bestätigungscode und lassen sich nur im Admin unter „Customers“ als bestätigt markieren. Das Admin-Konto ist schon bestätigt |
| `R2_`-Werte | Keine Downloads und keine Uploads |

Weitere Befehle:

- Anderer Port: `PORT=3001 npm run dev`. Dann in `.env.local` auch `BETTER_AUTH_URL=http://localhost:3001` setzen, sonst weist der Shop Anmeldung und Änderungen ab.
- Nur Next ohne Datenbank und Migrationen: `npm run dev:next`.
- Alles in Docker wie in Produktion: `docker compose up --build` (Port 3000).
- Stripe-Webhooks lokal: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`, das ausgegebene Secret als `STRIPE_WEBHOOK_SECRET` eintragen.
- Prüfungen: `npm run lint`, `npm run typecheck`, `npm test`.

## CI, Deploy und Updates

Pull Requests (`.github/workflows/ci.yml`):

- Immer laufen Lint, Typecheck und Tests.
- Das Docker-Image wird nur gebaut, wenn sich etwas geändert hat, das es formt: `Dockerfile`, `.dockerignore`, `package.json`, `package-lock.json`, `next.config.ts`, `prisma.config.ts`, `prisma/`, `scripts/`, die ins Image kopierten Dateien aus `lib/` und die Workflows selbst. Die Liste steht in `.github/scripts/changes.sh`. Eine neue `COPY`-Zeile im `Dockerfile` für `scripts/` oder `lib/` gehört dort dazu, ein Test prüft das.
- Bei anderen Code-Änderungen läuft statt des Images nur `npm run build`. Reine Dokumentation braucht beides nicht.
- Ein neuer Push bricht den noch laufenden Lauf desselben Pull Requests ab.

Deploy und Rollback stehen im Betriebshandbuch unter [Deploy](docs/betrieb.md#deploy) und [Rollback](docs/betrieb.md#rollback).

Abhängigkeiten: Dependabot (`.github/dependabot.yml`) öffnet einmal im Monat Pull Requests für npm, GitHub Actions und das Node-Image, Minor und Patch gebündelt, Major einzeln. Sicherheitsupdates werden in den Repository-Einstellungen unter "Code security" eingeschaltet. Das Postgres-Image in den Compose-Dateien ist ausgenommen, weil ein neues Major die vorhandenen Daten nicht lesen kann. Actions sind auf Commit-Hashes festgelegt, die Version steht als Kommentar dahinter.

## Browser-Tests

Playwright (nur Chromium) prüft den Weg durch den Shop gegen den Produktions-Build und eine Wegwerf-Datenbank: Gastkauf mit signiertem Test-Webhook und Download-Links, Registrieren mit Bestätigungscode und Zusammenführen der Warenkörbe, Wartungsmodus und Checkout-Stopp, Anlegen, Veröffentlichen und Archivieren einer Szene im Admin.

```
E2E_CHANNEL=chrome npm run e2e              # baut und testet
E2E_CHANNEL=chrome npm run e2e -- --no-build  # testet den vorhandenen Build
```

`E2E_CHANNEL=chrome` nutzt das installierte Google Chrome. Ohne die Variable läuft das Chromium von Playwright, das einmalig mit `npx playwright install chromium` geladen wird. Der Befehl startet Postgres im Docker-Container `e2e-db-tmp` (Port 55460) und entfernt ihn danach wieder. Mit `E2E_DATABASE_URL` wird stattdessen diese Datenbank benutzt; sie muss leer und entbehrlich sein. Außerdem sind die Ports 3160 bis 3164 belegt. `npm test` startet keinen Browser.

Es werden keine echten Dienste angesprochen. `e2e/stand-ins/server.mjs` ersetzt Stripe, Resend und R2. Der Shop-Code bleibt dafür unverändert: `e2e/stand-ins/redirect.mjs` wird nur in den Testserver vorgeladen (`node --import`), leitet `api.stripe.com`, `api.resend.com` und den Bucket-Host von R2 lokal um und verweigert jede andere Verbindung nach außen. Jede unerwartete Anfrage von Server oder Browser lässt den Lauf scheitern. Alle Schlüssel und Secrets in `e2e/env.ts` sind erfunden.

Anpassungen nach Änderungen am Shop haben je einen Ort: sichtbare Texte in `e2e/support/labels.ts`, Anmeldung in `e2e/support/auth.ts`, Download-Adressen in `e2e/support/downloads.ts`, Umgebungsvariablen in `e2e/env.ts`.

In der CI läuft der Job `e2e` nach `verify`, bei Pull Requests nur, wenn sich mehr als Dokumentation geändert hat, und vor jedem Deploy. Er nutzt das Chrome des Runners. Scheitert er, liegen Traces und Screenshots drei Tage als Artefakt `e2e-results` am Lauf (ansehen mit `npx playwright show-trace <datei.zip>`). Automatische Wiederholungen gibt es nicht: Ein wackliger Test soll auffallen.

## Shop-Einstellungen: Fail-open

Die Einstellungen (`/admin/settings`) liegen in der Datenbank. Schlägt das Lesen fehl, gelten die Standardwerte: Shop offen, Checkout an. Der Fehler wird nur ins Log geschrieben (`[settings] read failed, using defaults`), die Besucher sehen nichts. Ein gesetzter Wartungsmodus oder Checkout-Stopp greift bei einem Datenbankausfall daher nicht. Die Health-Seite zeigt, ob der letzte Ladevorgang auf die Standardwerte zurückgefallen ist.

## Suchmaschinen und geteilte Links

Die öffentliche Adresse kommt zur Laufzeit aus `BETTER_AUTH_URL` (Ersatzwert `https://asciishop.com`). Die Auswahl liegt in `lib/seo.ts`.

- `/sitemap.xml` entsteht bei jedem Aufruf aus dem Katalog: Startseite, Kategorien mit sichtbarer Szene, Hauptszenen, `/install` und `/help`.
- Die Rechtsseiten (`/imprint`, `/privacy`, `/terms`, `/withdrawal`) nennen den Verkäufer, eine Privatperson. Sie sind für alle erreichbar und im Footer verlinkt, tragen aber `noindex` und stehen nicht in der Sitemap, auch nicht nach der Freigabe der Texte.
- `/robots.txt` sperrt nur `/api/`. Warenkorb, Konto, Anmeldung, Checkout, Admin und die Rechtsseiten tragen `noindex` und dürfen nicht gesperrt werden, sonst sieht kein Crawler das `noindex`.
- Die Canonical-Adresse einer Szene ist `/product/<Hauptszene>` ohne `?variant=`.
- Meta-Beschreibungen sind auf 160 Zeichen gekürzt, möglichst am Satzende (`lib/description.ts`).
- Strukturierte Daten (JSON-LD, `lib/structured-data.ts`): `Product` mit `Offer` auf Produktseiten, bei Varianten `ProductGroup`, `BreadcrumbList` auf Produkt- und Kategorieseiten, `WebSite` und `OnlineStore` auf der Startseite. Szenen ohne Kaufmöglichkeit haben keine Produktdaten, bei Wartungsmodus oder Checkout-Stopp steht `OutOfStock`. Gründe: [Entscheidung](docs/decisions/2026-12-22-strukturierte-daten.md).
- Die Produktbilder der strukturierten Daten sind `desktop.jpg` und `quadrat.jpg`. Eine Szene erst auf Live stellen, wenn `scripts/sync-assets` beide hochgeladen hat.
- Öffentliche Seiten bauen Canonical, OpenGraph und Twitter-Karte mit `pageMetadata`. Produktseiten teilen das Poster `desktop.jpg` (960x540) der gewählten Variante, alle anderen Seiten `public/og-default.png` (1200x630).
- Icons: `app/icon.svg`, `app/favicon.ico` und `app/apple-icon.png`.
- Cloudflare kann eine eigene `robots.txt` ausliefern („Managed robots.txt“). Nach dem Deploy prüfen, dass die Datei des Shops ankommt.

## Besucher-IP und Login-Limit

Better Auth begrenzt Anmeldeversuche pro IP-Adresse und liest sie aus `cf-connecting-ip` (`lib/security-rules.ts`). Diesen Header setzt Cloudflare. Damit ihn niemand fälschen kann, darf der Server Port 80 und 443 nur von den [Cloudflare-Adressen](https://www.cloudflare.com/ips/) annehmen. Nginx muss den Header unverändert weitergeben (Standard). Fehlt er, etwa in der lokalen Entwicklung ohne Cloudflare, teilen sich alle Besucher ein Limit.

## Betrieb

Alles zum Betrieb steht im [Betriebshandbuch](docs/betrieb.md): Deploy, Rollback, Wechsel der Schlüssel, [Backups](docs/betrieb.md#backups), [Wiederherstellung](docs/betrieb.md#wiederherstellung), [Überwachung](docs/betrieb.md#überwachung), Störungen und Hilfe für Kunden ohne Dateien.

Was wann gelöscht wird, macht ein täglicher [Aufräumlauf](docs/betrieb.md#aufräumlauf). Die Übersicht je Tabelle für Anwalt und Steuerberater steht im [Löschkonzept](docs/loeschkonzept.md).

## Rechtliche Seiten (Pflicht in Deutschland)

- Impressum
- Datenschutzerklärung (Stripe, Hetzner, Cloudflare, Resend, eigene Besucherstatistik)
- AGB
- Widerrufsbelehrung mit dem Hinweis auf das Erlöschen des Widerrufsrechts bei digitalen Inhalten
- Preisangaben inklusive Umsatzsteuer

Die Texte sind Entwürfe vom 23.12.2026, aus dem Verhalten des Shops abgeleitet und noch nicht anwaltlich geprüft ([#35](https://github.com/jona1502/ascii_shop/issues/35)). AGB, Widerruf und Impressum zeigen den Platzhalter, bis die `SELLER_…`-Variablen gesetzt sind.

## Umgebungsvariablen

Lokal in `.env.local`, auf dem Server in `.env`, niemals committet. Erklärt in [`.env.example`](.env.example):

```
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_LIVE_MODE=
STRIPE_PAYMENT_METHODS=
DATABASE_URL=
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_PRIVATE=
R2_BUCKET_PUBLIC=
R2_PUBLIC_URL=
RESEND_API_KEY=
EMAIL_FROM=
SUPPORT_EMAIL=
SELLER_NAME=
SELLER_ADDRESS=
SELLER_CONTACT=
SELLER_TAX_NOTE=
SHOP_TAX_MODE=
ORDER_MAIL_LEGAL_TEXTS=
ADMIN_EMAIL=
ADMIN_PASSWORD=
OPERATOR_EMAIL=
CLEANUP_UNCONFIRMED_ACCOUNT_DAYS=
CLEANUP_MAIL_LOG_DAYS=
CLEANUP_STRIPE_EVENT_DAYS=
CLEANUP_AUDIT_LOG_DAYS=
CLEANUP_BAN_REASON_DAYS=
BACKUP_AGE_RECIPIENT=
BACKUP_R2_BUCKET=
BACKUP_R2_ACCESS_KEY_ID=
BACKUP_R2_SECRET_ACCESS_KEY=
POSTGRES_PASSWORD=
```

`BACKUP_…` und `POSTGRES_PASSWORD` braucht nur der Server, siehe [Betriebshandbuch](docs/betrieb.md#konfiguration). Die `CLEANUP_…`-Werte sind Fristen in Tagen und leer, bis sie entschieden sind, siehe [Aufräumlauf](docs/betrieb.md#aufräumlauf). Was beim Wechsel eines Werts passiert, steht unter [Schlüssel und Passwörter wechseln](docs/betrieb.md#schlüssel-und-passwörter-wechseln).

`SUPPORT_EMAIL` ist optional und wird zur Laufzeit gelesen. Ist sie gesetzt, steht die Adresse auf `/help`, in der Bestellmail und in der Meldung für gesperrte Konten. Ohne sie erscheint nirgends ein Kontakt.

Die `SELLER_…`-Variablen und `ORDER_MAIL_LEGAL_TEXTS` sind ab Werk leer, siehe [Verkäufer und Rechtstexte](docs/betrieb.md#verkäufer-und-rechtstexte). `SHOP_TAX_MODE` schaltet zwischen Stripe Tax (`stripe`, auch leer) und keiner Umsatzsteuer (`none`), siehe [Umsatzsteuer](docs/betrieb.md#umsatzsteuer).

`ADMIN_EMAIL` und `ADMIN_PASSWORD` legen beim Serverstart das Admin-Konto an oder aktualisieren es (Passwort mindestens 12 Zeichen). Ändert sich das Passwort in der Datei, werden bestehende Admin-Sitzungen beendet. Ändert sich die E-Mail, wandert die Admin-Rolle auf das neue Konto. Die Admin-Seite liegt unter `/admin`.

## Admin

### Bestellungen im Admin

`/admin/orders` listet alle Bestellungen, neueste zuerst, mit 25 pro Seite. Die Suche findet Teile der E-Mail-Adresse sowie die exakte Bestell-ID, Stripe-Session-ID oder Payment-Intent-ID. Filter gibt es nach Status, Land, Zeitraum (Kalendertage in Europe/Berlin, jedes Ende darf offen bleiben) und „Mail not sent“ (bezahlt oder teilweise erstattet, aber ohne versendete Bestellmail). Alle Filter stehen in der URL.

Die Detailseite zeigt Bestelldaten mit Link zur Zahlung im Stripe-Dashboard, Positionen, Downloads pro Datei (Anzahl, letzter Zeitpunkt, aktiver Link), das Mail-Log und die Admin-Aktionen an dieser Bestellung. Ohne R2-Einstellungen steht dort „Downloads are currently unavailable.“ Ein Klick auf einen Link im Admin zählt wie ein Download des Kunden.

Aktionen, jede mit Eintrag im `AuditLog`:

- Bestellmail senden: Wurde noch keine Mail versendet, geht die Bestellbestätigung raus, sonst eine Mail mit neuen Download-Links. Nur für bezahlte oder teilweise erstattete Bestellungen und nicht an anonymisierte Adressen.
- Download-Links erneuern: erzeugt neue Links ohne Mail, nur für bezahlte oder teilweise erstattete Bestellungen.
- Links widerrufen (nach Rückfrage): Alle noch gültigen Links der Bestellung funktionieren sofort nicht mehr, unabhängig vom Status. Danach lassen sich neue erzeugen, auch vom Kunden selbst, solange die Bestellung ladbar ist.
- Erstatten (ganz oder teilweise): Der Server prüft den Betrag gegen den noch offenen Rest, liest dann bei Stripe die Zahlung und erstattet nur, wenn dort genau so viel erstattet ist wie im Shop. Ist Stripe nicht lesbar, wird nichts erstattet. Der Aufruf trägt einen Idempotency-Key, ein Doppelklick erstattet also nur einmal. Den Status ändert erst der Webhook. Während einer Rückfrage der Bank möglich (nur eine volle Erstattung erledigt sie), während eines Streitfalls nicht.
- Interne Notiz (höchstens 2000 Zeichen). Sie gehört zum DSGVO-Export und wird beim Anonymisieren gelöscht. Das Audit-Log hält nur die alte und neue Länge fest, nie den Text.

Grenzen:

- Nach einer Erstattung geht die nächste erst, wenn der Webhook die erste eingetragen hat.
- Übergang: Der Widerruf erfasst keine direkten R2-Adressen aus Mails von vor der Download-Route. Sie gelten noch bis zu 7 Tage, der Dialog weist darauf hin.

### Audit-Log und Admin-Sitzungen

`/admin/audit` zeigt alle Einträge aus dem `AuditLog`, neueste zuerst, mit 25 pro Seite. Filter gibt es nach Aktion, Art des Ziels, Ziel-ID (Konto-ID, Bestell-ID oder Slug der Szene) und Zeitraum (Kalendertage in Europe/Berlin). Alle Filter stehen in der URL, ungültige Werte werden ignoriert. Vorher und Nachher erscheinen Feld für Feld. Lange Werte sind eingeklappt, der Ausschnitt beginnt kurz vor dem ersten Unterschied, der ganze Text lässt sich aufklappen. Ein Wert, der nur auf einer Seite erfasst wurde, gilt nicht als Änderung. Unbekannte Aktionen und Formen werden ohne Codeänderung dargestellt. Das Ziel ist verlinkt, solange es noch existiert. Kunden-, Bestell- und Szenenseite verlinken auf ihre Einträge.

`/admin/sessions` zeigt die laufenden Sitzungen des angemeldeten Admins mit Browser, IP-Adresse, Beginn, letzter Verlängerung (höchstens einmal am Tag, also nicht der letzte Klick) und Ablauf. Einzelne oder alle anderen Sitzungen lassen sich beenden, das wirkt ab der nächsten Anfrage und steht im Audit-Log. Die eigene Sitzung endet über „Sign out“. Die Sitzungs-Endpunkte von Better Auth (`list-sessions`, `revoke-session`, `revoke-sessions`, `revoke-other-sessions`) sind abgeschaltet: Der erste gibt Sitzungs-Tokens an den Browser, die anderen beenden Sitzungen ohne Audit-Eintrag.

Die Ansicht zeigt nur, was in den Einträgen steht. Freitext wie der Sperrgrund eines Kunden bleibt auch nach dem Anonymisieren sichtbar. Das ändert erst der [Aufräumlauf](docs/betrieb.md#aufräumlauf), wenn dafür eine Frist gesetzt ist.

### Kundenverwaltung

`/admin/customers` listet Konten mit Suche (E-Mail, Name), Seiten, Bestellanzahl und Umsatz. Der Umsatz zählt wie die Berichte alle bezahlten Bestellungen, auch strittige, abzüglich der Erstattungen. Die Detailseite bietet: E-Mail als verifiziert markieren, Passwort-Reset-Mail senden (der normale Better-Auth-Ablauf), sperren und entsperren mit Grund, alle Sitzungen beenden, DSGVO-Export als JSON (ohne Passwort-Hashes und Tokens) und Anonymisieren.

- Anonymisieren löscht nicht: Die E-Mail wird zu `deleted-<id>@anonymized.invalid`, der Name wird geleert, das Konto bleibt dauerhaft gesperrt, Sitzungen, Zugänge (Passwort-Hashes) und offene Tokens werden gelöscht. Bestellungen bleiben wegen der Aufbewahrungspflicht erhalten, ihre E-Mail-Adresse wird ersetzt. Der Vorgang ist nicht umkehrbar. Der Audit-Eintrag enthält nur IDs und Zahlen, nie die alte Adresse.
- Das Better-Auth-Admin-Plugin ist nur für den Sperrstatus und die Anmeldeprüfung aktiv. Seine eigenen HTTP-Endpunkte (`/api/auth/admin/*`) sind abgeschaltet. Alle Aktionen laufen über `/api/admin/customers/[id]/...` mit Origin-Prüfung und Audit-Eintrag. Impersonation ist nicht erreichbar.
- Der Admin kann sich selbst und andere Admin-Konten weder sperren noch anonymisieren.
- Gesperrte Konten gelten überall als abgemeldet: `getSession` liefert `null`, solange eine Sperre läuft (ohne Ablaufdatum oder mit Ablauf in der Zukunft). Ein bereits anonymisiertes Konto kann nicht noch einmal gesperrt werden.
- Ein Admin-Verify (E-Mail als verifiziert markieren) verknüpft keine Gast-Bestellungen mit dem Konto. Das passiert nur, wenn der Kunde seine Adresse selbst mit dem Code aus der Mail bestätigt.
- Nach dem Anonymisieren bleibt bestehen und ist gegebenenfalls separat zu behandeln:
  - `DownloadEvent` ohne IP-Hash: Die bis dahin gespeicherten Hashes werden gelöscht, Zeit, Datei und Ergebnis bleiben bis zum Ende der Frist als Liefernachweis. Schon verschickte Links funktionieren weiter, neue Nutzungen werden ohne IP-Hash protokolliert.
  - ältere `AuditLog`-Einträge, etwa Sperrgründe, die vor dem Anonymisieren geschrieben wurden. Der [Aufräumlauf](docs/betrieb.md#aufräumlauf) entfernt sie nur, wenn dafür eine Frist gesetzt ist
  - Daten bei Stripe (Kunden, Zahlungen, Belege)
  - laufende Checkouts: eine bereits gestartete Stripe-Sitzung kann nach dem Anonymisieren noch bezahlt werden, die Bestellung hängt dann an der alten Adresse
- Bei den umgeschriebenen Mail-Log-Einträgen wird auch der Fehlertext (`EmailLog.error`) geleert.
- Offen für den Steuerberater oder Anwalt: Aufbewahrung und Löschfristen für die oben genannten Daten, siehe [Löschkonzept](docs/loeschkonzept.md).

## Stand und Meilensteine

Gebaut sind Shop, Konto, Warenkorb, Zahlung, Auslieferung, Vorschauen und Admin. Was fehlt, steht in den Issues, die Übersicht in [#72](https://github.com/jona1502/ascii_shop/issues/72):

- [Launch](https://github.com/jona1502/ascii_shop/milestone/1): muss erledigt sein, bevor der Checkout geöffnet wird. Dazu gehören Rechtstexte ([#35](https://github.com/jona1502/ascii_shop/issues/35) bis [#38](https://github.com/jona1502/ascii_shop/issues/38)), Mail-Domain ([#41](https://github.com/jona1502/ascii_shop/issues/41)), die Einrichtung auf dem Server ([#42](https://github.com/jona1502/ascii_shop/issues/42) bis [#44](https://github.com/jona1502/ascii_shop/issues/44)) und der Testkauf ([#53](https://github.com/jona1502/ascii_shop/issues/53)).
- [Nach dem Launch](https://github.com/jona1502/ascii_shop/milestone/2): Verbesserungen, die den Start nicht aufhalten.

## Offene Entscheidungen

- Umsatzsteuer: Kleinunternehmerregelung, OSS oder Regelbesteuerung ([#34](https://github.com/jona1502/ascii_shop/issues/34))
- Ob der Shop eine Widerrufsfunktion braucht ([#38](https://github.com/jona1502/ascii_shop/issues/38))
- Ob und wie die Fußball-Szenen verkauft werden dürfen ([#45](https://github.com/jona1502/ascii_shop/issues/45))
- Stufen des Mengenrabatts und ob es Rabattcodes gibt ([#68](https://github.com/jona1502/ascii_shop/issues/68)). Beides ist gebaut und aus.

Entschieden: Domain `asciishop.com`, Besucherstatistik selbst und ohne Cookies ([Entscheidung](docs/decisions/2026-12-22-besucherstatistik-ohne-cookies.md)).
