# Plan: Admin-Dashboard

Ziel: Im Admin-Bereich lässt sich der Shop vollständig verwalten: Bestellungen, Erstattungen, Kunden, Katalog, Dateien, Exporte und Betrieb. Grundlage sind die Analyse des Codes (Stand `main` caa5663) und eine Anforderungsrecherche für einen Solo-Shop mit digitalen Downloads in der EU.

## Stand

| Phase | Stand |
|---|---|
| 0 Fundament | erledigt |
| 1 Katalog in die Datenbank | erledigt |
| 2 Funktionen | erledigt, bis auf die Mail an den Admin bei Erstattung und Streitfall (2.2) |
| 3 Absicherung und Belege | offen, bis auf Backups (3.4) und das Login-Limit |

Die Spalte „Stand“ in den Tabellen nennt den Pull Request, mit dem eine Aufgabe in `main` kam, oder das offene Issue.

## Ausgangslage

So sah der Shop vor Phase 0 aus, nicht heute.

- `/admin` ist eine einzelne Seite: drei Kennzahlen und die letzten 50 Bestellungen, nur lesend. Es gibt keine Admin-API und keine Unterseiten.
- Der Schutz läuft pro Seite über `requireAdmin()`. Ein Guard im Layout fehlt.
- Produkte, Preise, Kategorien und Varianten liegen als JSON im Repo (`content/products`) und werden synchron importiert. Jede Änderung braucht einen Deploy.
- Bestellungen werden im Webhook direkt als `PAID` angelegt. Verarbeitet wird nur `checkout.session.completed`. `REFUNDED` wird nie gesetzt: Erstattet man in Stripe, bleibt die Bestellung `PAID` und die Downloads funktionieren weiter.
- Gespeichert wird nur `stripeSessionId`. Payment Intent, Land, Netto und Steuer fehlen. Damit gibt es keine Grundlage für OSS und Steuer-Export.
- Download-Links sind direkt signierte R2-URLs. Ein Download-Log ist so nicht möglich.
- Es gibt weder ein Mail-Log noch ein Audit-Log. Rate-Limits existieren nur für das erneute Senden der Links.
- Im Docker-Image ist kein ffmpeg. Vorschauen entstehen nur lokal mit `scripts/sync-assets`.
- Better Auth hat ein Admin-Plugin (Nutzer auflisten, sperren, Sessions, Rolle). Es braucht eine Migration mit `banned`, `banReason`, `banExpires` und `Session.impersonatedBy`.

## Entscheidungen (2026-12-20)

Begründungen stehen in `docs/decisions/`.

1. **Katalog in die Datenbank:** ja. Szenen, Preise, Status und Varianten werden im Admin bearbeitet, ohne Deploy.
2. **Dateien:** Vollversionen werden im Admin hochgeladen (signierter Upload direkt in den privaten Bucket). Vorschauen mit Wasserzeichen entstehen weiter lokal mit `scripts/sync-assets`. Das Server-Image bekommt kein ffmpeg.
3. **Belege:** erst nach dem Gespräch mit dem Steuerberater (Phase 3). Bis dahin gilt die Stripe-Quittung als Zahlungsnachweis.
4. **2FA für den Admin:** später (Phase 3). Bis dahin nur das lange Passwort aus der Umgebung.

## Phasen und Aufgaben

Effort nach ORCHESTRA.md. „∥“ heißt: läuft parallel in eigenen Worktrees. Jede Aufgabe beginnt mit Tests, die zunächst scheitern.

### Phase 0: Fundament (nacheinander, blockiert alles Weitere)

| # | Aufgabe | Dateien (Kern) | Effort | Stand |
|---|---|---|---|---|
| 0.1 | Admin-Shell: `app/admin/layout.tsx` mit Seitennavigation (Overview, Orders, Customers, Catalog, Exports, Settings) und Guard im Layout. Dazu ein zentraler Helper `adminAction()` für Route Handler: requireAdmin, Origin-Check, Audit-Eintrag | `app/admin/layout.tsx`, `lib/admin.ts`, `lib/admin-action.ts` | high | [#13](https://github.com/jona1502/ascii_shop/pull/13) |
| 0.2 | Schema: `AuditLog` (nur anfügen), `EmailLog`, `DownloadEvent`, `StripeEvent` (verarbeitete Event-IDs). Am Order: `paymentIntentId`, `country`, `subtotal`, `tax`, `currency`, `refundedAmount`, Status `PARTIALLY_REFUNDED`/`DISPUTED`. Am OrderItem: Snapshot `name`. Migration ohne Datenverlust | `prisma/schema.prisma`, Migration, Webhook-Mapping | high | [#13](https://github.com/jona1502/ascii_shop/pull/13) |
| 0.3 | Webhook füllt die neuen Felder aus der Checkout-Session (Land aus der Rechnungsadresse, `total_details.amount_tax`) | `app/api/webhooks/stripe/route.ts` | high | [#13](https://github.com/jona1502/ascii_shop/pull/13) |

### Phase 1: Katalog in die Datenbank (allein, betrifft viele Stellen)

| # | Aufgabe | Effort | Stand |
|---|---|---|---|
| 1.1 | Modelle `Product`, `ProductFile`, `Category` und Varianten, Seed-Import aus den JSON-Dateien, `getProduct`/`getProducts` asynchron, alle Verbraucher umstellen (Seiten, Warenkorb, Checkout, R2, Konto). Seiten werden nach Änderungen per `revalidatePath` neu erzeugt. `sync-assets` und die Tests lesen aus der DB oder aus dem Seed | high | [#19](https://github.com/jona1502/ascii_shop/pull/19) (Inhalt von [#14](https://github.com/jona1502/ascii_shop/pull/14)) |

### Phase 2: Funktionen (parallel ∥)

| # | Aufgabe | Effort | Stand |
|---|---|---|---|
| 2.1 ∥ | Bestellungen: Liste mit Suche (E-Mail, ID, Stripe-ID), Filter (Status, Zeitraum, Land) und Pagination. Detailseite mit Positionen, Steuer, Mail-Log und Download-Log. Aktionen: Mail erneut senden, Links neu erzeugen, Links widerrufen. Notizen | medium | [#73](https://github.com/jona1502/ascii_shop/pull/73) (Inhalt von [#32](https://github.com/jona1502/ascii_shop/pull/32)) |
| 2.2 ∥ | Erstattungen und Disputes: voll oder teilweise über die Stripe-API. Webhook für `charge.refunded`, `charge.dispute.created`/`closed`, idempotent über `StripeEvent`. Bei Erstattung oder Dispute werden die Downloads gesperrt und der Admin per Mail informiert | high | [#76](https://github.com/jona1502/ascii_shop/pull/76). Offen ohne Issue: keine Mail an den Admin |
| 2.3 ∥ | Downloads über eine eigene Route `/download/[id]`: prüft Bestellstatus, Ablauf und Limit, schreibt `DownloadEvent` (IP gehasht) und leitet zur signierten URL weiter. Mails und Konto nutzen diese Links | high | [#81](https://github.com/jona1502/ascii_shop/pull/81) |
| 2.4 ∥ | Kunden: Better-Auth-Admin-Plugin (Migration). Liste, Suche, Detail mit Bestellungen. E-Mail verifizieren, Reset auslösen, sperren und entsperren, Sessions beenden. DSGVO-Export als JSON. Anonymisieren statt löschen: Bestelldaten bleiben wegen der Aufbewahrungspflicht | high | [#20](https://github.com/jona1502/ascii_shop/pull/20) |
| 2.5 ∥ | Katalog-UI: Szenen anlegen und bearbeiten (Name, Text, Kategorie, Preis, Status draft/coming soon/live/archiviert, Varianten, Reihenfolge, Featured). Dateien per signiertem Upload direkt in den Bucket. Vorschauen je nach Entscheidung 2 | medium–high | [#21](https://github.com/jona1502/ascii_shop/pull/21) |
| 2.6 ∥ | Übersicht und Exporte: Kennzahlen mit Zeitraumfilter (Brutto, Netto, Steuer, Erstattungen, Bestellungen, Top-Szenen), Umsatz nach Land und Steuersatz. CSV für OSS und Steuerberater | medium | [#18](https://github.com/jona1502/ascii_shop/pull/18) |
| 2.7 ∥ | Mail-Log: `sendOrderMail`/`sendAuthMail` protokollieren Erfolg und Fehler, die Admin-Ansicht zeigt fehlgeschlagene und ungesendete Bestellmails (`mailedAt` leer). Erneut senden | medium | [#31](https://github.com/jona1502/ascii_shop/pull/31) |
| 2.8 ∥ | Einstellungen: Wartungsmodus (Checkout aus, Banner), Tabelle `Setting`. Health-Seite: DB, Stripe, R2, Resend, letzter Webhook, letztes Backup | medium | [#17](https://github.com/jona1502/ascii_shop/pull/17) |

Überschneidungen: 2.1, 2.2 und 2.3 berühren alle den Webhook oder `lib/r2.ts`. Deshalb legt der Orchestrator vorher die Schnittstellen fest (Stubs auf dem Feature-Branch), und 2.2 und 2.3 werden nacheinander gemergt.

### Phase 3: Absicherung und Belege

| # | Aufgabe | Effort | Stand |
|---|---|---|---|
| 3.1 | 2FA (TOTP) für Admin über das Better-Auth-Plugin, Rate-Limit für Login und Admin-Aktionen | high | 2FA offen: [#55](https://github.com/jona1502/ascii_shop/issues/55). Login-Limit: [#30](https://github.com/jona1502/ascii_shop/pull/30). Kein eigenes Limit für Admin-Aktionen |
| 3.2 | Belege als PDF mit fortlaufender Nummer, unveränderlich, Gutschrift bei Erstattung, abrufbar im Konto und in der Mail (Format mit Steuerberater klären) | high | offen: [#57](https://github.com/jona1502/ascii_shop/issues/57) |
| 3.3 | Audit-Log-Ansicht, aktive Admin-Sessions | low | offen: [#56](https://github.com/jona1502/ascii_shop/issues/56) |
| 3.4 | Backup per Cron auf dem Server, Status im Admin, Restore-Test dokumentiert | medium | [#79](https://github.com/jona1502/ascii_shop/pull/79) (Dienst `backup` statt Cron). Einrichtung auf dem Server offen: [#42](https://github.com/jona1502/ascii_shop/issues/42) |

## Qualität

- Jede Aufgabe auf eigenem Branch von `main`, ein PR pro Aufgabe, kein Squash.
- Zweites Review durch Sonnet mit Effort high für 0.x, 1.1, 2.2, 2.3, 2.4, 3.1 und 3.2 (Bezahlung, Auth, Datenbank, Sicherheit).
- Jede Admin-Mutation: `requireAdmin()` serverseitig, Origin-Check, Audit-Eintrag, Eingaben validiert.
- UI nach DESIGN.md, Texte Englisch.

## Offen für Steuerberater oder Anwalt

- Belegformat für EU-Privatkunden unter OSS, fortlaufende Nummer, Gutschriften.
- OSS-Registrierung, Spalten für den Export, DATEV ja oder nein.
- GoBD: Verfahrensdokumentation, Unveränderbarkeit, 10 Jahre Aufbewahrung.
- DSGVO: Löschkonzept (Sperrung statt Löschung), Speicherdauer von Logs und IPs.
- Wortlaut der Zustimmung zum Erlöschen des Widerrufsrechts.
