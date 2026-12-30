# Betriebshandbuch

Für den Betrieb des Shops auf dem Server. Wie der Shop lokal startet und was er fachlich tut, steht in der [README](../README.md).

Inhalt:

- [Aufbau auf dem Server](#aufbau-auf-dem-server)
- [Deploy](#deploy)
- [Rollback](#rollback)
- [Konfiguration ändern](#konfiguration-ändern)
- [Schlüssel und Passwörter wechseln](#schlüssel-und-passwörter-wechseln)
- [Backups](#backups)
- [Wiederherstellung](#wiederherstellung)
- [Überwachung](#überwachung)
- [Aufräumlauf](#aufräumlauf)
- [Störungen](#störungen)
- [Kunde bekommt keine Dateien](#kunde-bekommt-keine-dateien)
- [Stripe scharfschalten und zurück](#stripe-scharfschalten-und-zurück)
- [Zahlungsarten](#zahlungsarten)
- [Offene Punkte](#offene-punkte)

## Aufbau auf dem Server

Der Server führt [`deploy/docker-compose.yml`](../deploy/docker-compose.yml) aus. Sie liegt dort als `~/apps/asciishop/docker-compose.yml`. Die `docker-compose.yml` im Wurzelverzeichnis ist nur für die lokale Entwicklung.

| Dienst | Aufgabe |
|---|---|
| `web` | Der Shop, erreichbar nur auf dem Server selbst unter `127.0.0.1:3024`. Wendet beim Start offene Migrationen an |
| `backup` | Nächtliche Backups, gleiches Image wie `web` |
| `db` | PostgreSQL 17, Daten im Volume `asciishop_postgres_data` |

Alle Befehle auf dem Server in diesem Handbuch laufen in `~/apps/asciishop`.

Davor stehen Nginx auf dem Server und Cloudflare. Die Konfiguration von Nginx, Firewall, DNS und Cloudflare liegt nicht im Repository (Issue [#44](https://github.com/jona1502/ascii_shop/issues/44)). Was der Shop davon braucht, steht in der README unter [Besucher-IP und Login-Limit](../README.md#besucher-ip-und-login-limit).

Außerhalb des Servers liegen:

- die Dateien der Kunden (privater R2-Bucket) und die Vorschauen (öffentlicher R2-Bucket),
- die Backups (eigener R2-Bucket),
- die Zahlungen (Stripe) und der Mailversand (Resend),
- die Images (`ghcr.io/jona1502/ascii_shop`).

### Konfiguration

Alle Werte des Shops stehen in der `.env` neben der `docker-compose.yml` auf dem Server. Sie wird nie committet und ist in keinem Backup enthalten. **Eine aktuelle Kopie gehört in den Passwortmanager.** Vorlage ist [`.env.example`](../.env.example). Auf dem Server gilt abweichend von der lokalen Entwicklung:

- `BETTER_AUTH_URL` ist die öffentliche https-Adresse des Shops.
- `POSTGRES_PASSWORD` ist gesetzt, und `DATABASE_URL` lautet `postgresql://shop:<POSTGRES_PASSWORD>@db:5432/shop`.
- `R2_PUBLIC_URL` zeigt auf den öffentlichen Bucket. Ohne sie fehlen die Vorschauen.

Die Deploy- und Rollback-Workflows melden sich per SSH an. Dafür stehen in GitHub unter Settings, Secrets and variables, Actions: `SERVER_HOST`, `SERVER_PORT`, `SERVER_USER`, `SSH_PRIVATE_KEY`.

### Dateien im Chat der individuellen Aufträge

- **Nginx** braucht im Server-Block des Shops `client_max_body_size 42m;` (vier Bilder eines Kunden zu 10 MB und der Text in einer Anfrage). Die Dateien des Betreibers gehen am Server vorbei, deshalb muss der Wert für sie nicht größer sein, für die Bilder der Kunden aber auch nicht kleiner. Ohne die Zeile gilt 1 MB, und das Senden eines Bildes endet mit „The files are too large.“. Cloudflare lässt im kostenlosen Tarif 100 MB durch.
- **CORS** des privaten Buckets: Alle Dateien des Betreibers gehen wie die Szenendateien direkt vom Browser nach R2, es gilt [dieselbe Regel](../README.md) (`PUT` mit `content-type`). Heruntergeladen wird über den Shop, dafür braucht es keine Regel.
- **Aufräumen:** Nie gesendete Uploads und fehlgeschlagene Löschungen stehen in der Tabelle `PendingFile`. Der [Aufräumlauf](#aufräumlauf) löscht sie (`pendingFiles`) und meldet `STORAGE`, wenn R2 ein Löschen ablehnt. Eine Lifecycle-Regel im Bucket ist nicht nötig. Unter `custom-orders/` darf keine stehen, sie träfe auch Dateien laufender Chats.
- **Speicher:** Ein Upload belegt für kurze Zeit die Anfrage (bis 41 MB) und je Bild das entpackte Bild (bis 50 Megapixel, etwa 200 MB).

## Deploy

Ein Push auf `main` startet [`deploy.yml`](../.github/workflows/deploy.yml):

1. Lint, Typecheck und Tests.
2. Image bauen und als `latest` und unter dem vollen Commit-SHA nach ghcr.io laden.
3. `deploy/docker-compose.yml` auf den Server kopieren.
4. Auf dem Server: Images ziehen, `docker compose up -d --wait` (höchstens 180 Sekunden), Startseite abrufen.

Ändert ein Push nur `*.md` im Wurzelverzeichnis oder Dateien unter `docs/`, läuft kein Deploy.

Zu beachten:

- Migrationen laufen beim Start von `web`. Vor einer riskanten Migration [ein Backup von Hand anstoßen](#backups).
- Schlägt Schritt 4 fehl, rollt nichts automatisch zurück. Der Lauf zeigt dann `docker compose ps` und die letzten Zeilen des Logs von `web`. Die Ursache beheben oder [zurückrollen](#rollback).
- Die `.env` und die Volumes fasst der Deploy nicht an. Nur eine Zeile `IMAGE_TAG=` aus einem früheren Rollback entfernt er.
- Denselben Stand noch einmal ausspielen: in GitHub unter Actions den letzten Lauf von „Deploy“ öffnen und erneut ausführen.

## Rollback

In GitHub: Actions, „Rollback“, „Run workflow“, dann den vollen 40-stelligen SHA eines früheren Stands eintragen oder `latest`, um zum neuesten Image zurückzukehren. Nicht starten, solange ein Deploy läuft.

**Nicht jeder Commit hat ein Image.** Eines gibt es nur für den Commit, auf dem ein Deploy lief, also in der Regel für die Merge-Commits auf `main`. Die einzelnen Commits eines Pull Requests und reine Dokumentations-Änderungen haben keines. Die passenden SHAs zeigt:

```
gh run list --workflow deploy.yml --branch main --status success --json headSha,displayTitle,createdAt
```

Der Workflow zieht das Image zuerst. Gibt es keines, bricht er ab und ändert nichts. Sonst trägt er `IMAGE_TAG=<SHA>` in die `.env` ein, sodass auch ein `docker compose up -d` von Hand bei diesem Stand bleibt. **Der nächste Deploy hebt den Rollback auf**, auch ein unbeteiligter Merge. Bis der Fehler behoben ist, also nichts anderes nach `main` mergen.

Was ein Rollback nicht zurücksetzt:

- **Die Datenbank.** Migrationen werden nicht rückgängig gemacht. Der alte Stand läuft gegen das neue Schema.
- **Die `docker-compose.yml`** auf dem Server. Sie bleibt die neueste.

Bevor man weit zurückgeht:

- Kein Stand ohne Livebetrieb (vor Pull Request [#78](https://github.com/jona1502/ascii_shop/pull/78)), solange der Live-Webhook aktiv ist: Ältere Versionen beantworten Live-Ereignisse mit 204, und Stripe sendet sie dann nicht erneut.
- Kein Stand ohne die Download-Route (vor Pull Request [#81](https://github.com/jona1502/ascii_shop/pull/81)), sobald Links der Form `/download/…` verschickt wurden. Sie würden ins Leere führen.
- Stände vor Pull Request [#79](https://github.com/jona1502/ascii_shop/pull/79) machen keine Backups. Der Dienst `backup` wartet dann nur.
- Kein Stand ohne verzögerte Zahlungen, solange Zahlungen ausstehen oder eine Zahlungsart außer Karte eingeschaltet war: Ältere Versionen beantworten die `async_payment`-Ereignisse mit 204, und Stripe sendet sie dann nicht erneut. Siehe [Zahlungsarten](#zahlungsarten).

## Konfiguration ändern

`.env` auf dem Server bearbeiten, dann:

```
docker compose up -d --wait
```

Das legt die betroffenen Container neu an. Ein `docker compose restart` liest die Datei **nicht** neu ein. Danach `/admin/settings/health` prüfen und die Kopie im Passwortmanager aktualisieren.

## Neue Szene veröffentlichen

Ein Befehl rendert eine Szene aus dem Art-Repo, prüft sie und legt sie in den Speicher des Shops. Er läuft auf dem eigenen Rechner und braucht GPU, `ffmpeg` mit `ffprobe` (siehe [README](../README.md#neue-vorschauen-erzeugen-und-hochladen)) und die `R2_`-Werte in der `.env.local`.

1. Im Szenenordner des Art-Repos eine `scene.json` anlegen. Der Slug ist der Ordnername (Kleinbuchstaben, Ziffern, `_`), `category` der Slug einer Kategorie, `price` in Euro:

   ```json
   {
     "name": "Sakura",
     "description": "A cherry tree by a moonlit lake.",
     "category": "nature",
     "price": 3
   }
   ```

2. `scripts/publish-scene <szene>` im Shop-Repo ausführen. `--dry-run` rendert und prüft nur, ohne Speicherzugriff, `--keep` behält die Renderings. Gibt es den Namen zweimal, `<gruppe>/<szene>` angeben, zum Beispiel `ascii-nature/aurora`. Das Art-Repo wird als `../ascii` oder `../ascii_art` neben dem Shop gesucht, sonst `--source <ordner>` oder `ASCII_ART_DIR`. Der Interpreter ist `.venv/bin/python` im Art-Repo, sonst `--python <pfad>` oder `ASCII_ART_PYTHON`.
3. Im Admin unter „Catalog“ bei „New scenes in storage“ entweder „Create draft“ oder „Publish now“ wählen. „Publish now“ fragt einmal nach und stellt die Szene sofort zum Verkauf.
4. Die Szene prüfen. Einen Entwurf danach auf Live stellen und speichern.

Der Befehl rendert immer alle zehn Dateien des Pakets neu (Videos und Standbilder in 1920x1080, 2560x1440, 3440x1440 und 3840x2160, dazu Video und Standbild im Quadrat) und lädt erst hoch, wenn alle geprüft sind. Die Beschreibung (`new-scenes/<slug>.json` im privaten Bucket) kommt zuletzt. Bricht er vorher ab, einfach erneut starten.

**Szene aktualisieren:** denselben Befehl erneut ausführen. Die Dateien werden unter denselben Namen ersetzt. Name, Beschreibung, Kategorie und Preis einer vorhandenen Szene ändert man im Admin, die `scene.json` überschreibt sie nicht. Wie bei `scripts/sync-assets` nie zwei Läufe gleichzeitig starten.

## Individuelle Wallpaper

Kunden bestellen auf `/custom` ein eigenes Motiv für 9,99 € und zahlen sofort. Vor dem Einschalten die offenen Punkte in [docs/plans/custom-anfragen.md](plans/custom-anfragen.md#vor-dem-einschalten-zu-klären) klären.

1. **Einschalten:** Admin, Settings, „Custom orders“ (ab Werk aus). Dort auch die Obergrenze für offene Aufträge setzen. Ausschalten stoppt nur neue Bestellungen, laufende Chats gehen weiter.
2. **Neuer Auftrag:** Es kommt die Mail „New order“, bei individuellen Aufträgen auch dann, wenn sie in den Settings aus ist. Unter Admin, Custom orders stehen alle bezahlten Aufträge, ungelesene oben, mit Name und Adresse, Wunsch, Stand, Zahlung und letzter Nachricht. „Open order“ zeigt neben dem Chat den Kunden („Customer“), den Wunsch („What they want“) sowie Bestellung und Zahlung („Order and payment“). Die Übersicht („Overview“) nennt, wie viele Aufträge in Arbeit und wie viele ungelesen sind, sobald es einen gibt. In Arbeit zählen wie bei der Obergrenze keine erstatteten und keine gesperrter Konten, im Livebetrieb auch keine Testaufträge. Gelöschte und anonymisierte Konten stehen ohne Adresse da.
3. **Antworten:** Im Chat des Auftrags schreiben und mit „Attach files“ Bilder oder Videos schicken. Der Kunde bekommt je Schwung ungelesener Nachrichten eine Mail mit dem Link.
4. **Rendern:** Die Szene wie jede andere im Art-Repo anlegen, mit `scene.json`, und im Shop-Repo rendern, ohne etwas hochzuladen:

   ```bash
   scripts/publish-scene --dry-run --keep <szene>
   ```

   Er rendert und prüft alle zehn Dateien und nennt den Ordner, in dem sie liegen. Die `scene.json` braucht der Befehl für die Prüfung, veröffentlicht wird nichts. Den Szenenordner nie ohne `--dry-run` veröffentlichen.
5. **Schicken:** Die Dateien im Chat anhängen und senden, oder vorher als ZIP packen. Erlaubt sind PNG, JPEG, WebP, MP4 und ZIP bis 500 MB je Datei, höchstens 12 je Nachricht. Sie gehen direkt vom Browser nach R2 und kommen unverändert an, unter ihrem Dateinamen. Die Seite bis „Reply sent.“ offen lassen.
6. **Erledigt:** „Mark as done“. Dafür geht keine Mail raus, die Nachricht mit den Dateien hat den Kunden schon benachrichtigt. Der Chat bleibt offen, „Reopen“ nimmt „Done“ zurück. Korrigierte Dateien einfach erneut schicken.
7. **Ablehnen und erstatten:** Nicht angenommen werden Vereinswappen, Logos, Figuren aus Filmen und Spielen, erkennbare Personen und fremde Kunstwerke. Im Chat begründen, dann die Bestellung des Auftrags öffnen und dort erstatten. Danach kann der Kunde nur noch lesen und herunterladen, was schon im Chat steht.

Bevor ein Auftrag erledigt oder erstattet ist, kann ein Kunde sein Konto nicht selbst löschen. Will er abbrechen, die Bestellung erstatten, danach geht die Löschung. Wird er trotzdem anonymisiert, kommt die Mail „Custom order lost its account“: die Bestellung erstatten. Der Chat ist dann geschlossen.

Vor dem Löschen und Anonymisieren beendet der Shop die offenen Stripe-Sitzungen unbezahlter Entwürfe. Ist Stripe nicht erreichbar, wird nichts geändert („try again later“). Kommt die Warnung mit der Nummer einer Anfrage statt einer Bestellung, wurde gerade bezahlt, als anonymisiert wurde: die Zahlung im Stripe-Dashboard suchen und erstatten.

Die Dateien der Chats liegen nur in R2 und nicht im Backup. Den Szenenordner deshalb behalten, solange der Kunde die Dateien bekommen soll. Mit dem Konto gehen auch die Dateien.

## Schlüssel und Passwörter wechseln

Grundsätzlich: neuen Schlüssel anlegen, eintragen, prüfen, erst dann den alten beim Anbieter löschen. Ist ein Schlüssel in fremde Hände geraten, den alten sofort löschen und die Unterbrechung hinnehmen.

| Wert | Was beim Wechsel bricht |
|---|---|
| [`BETTER_AUTH_SECRET`](#better_auth_secret) | Alle Sitzungen, alle verschickten Download-Links, Gast-Warenkörbe, offene Links zum Ändern der E-Mail-Adresse |
| [`ADMIN_PASSWORD`, `ADMIN_EMAIL`](#admin_password-und-admin_email) | Admin-Sitzungen |
| [`STRIPE_SECRET_KEY`](#stripe_secret_key) | Bei falschem Wert Checkout und Erstattungen |
| [`STRIPE_WEBHOOK_SECRET`](#stripe_webhook_secret) | Bei falschem Wert kommen keine Bestellungen an |
| [R2-Schlüssel](#r2) | Downloads, Uploads, Health-Prüfung |
| [`RESEND_API_KEY`](#resend) | Alle Mails |
| [Backup-Schlüssel](#backup-schlüssel) | Alte Backups brauchen weiter den alten Schlüssel |
| [SSH-Schlüssel für den Deploy](#ssh-schlüssel-für-den-deploy) | Deploy und Rollback |
| [`POSTGRES_PASSWORD`](#postgres_password) | Shop und Backups, wenn nicht alle drei Stellen geändert werden |

### BETTER_AUTH_SECRET

Nur wechseln, wenn es sein muss. Neuer Wert: `openssl rand -hex 32`, dann [Konfiguration ändern](#konfiguration-ändern).

Folgen:

- Alle Kunden und der Admin sind abgemeldet.
- **Alle verschickten Download-Links sind ungültig.** Kunden fordern unter `/help` mit Bestellnummer und E-Mail-Adresse neue an, oder der Admin sendet die Mail aus der Bestellung erneut. Downloads aus dem Konto („My wallpapers“) sind nicht betroffen, nur die Anmeldung ist nötig.
- Die Warenkörbe von Gästen sind leer. Die Warenkörbe von Konten bleiben.
- Noch nicht angeklickte Links zum Bestätigen oder Ändern einer E-Mail-Adresse sind ungültig.
- Die IP-Hashes im Download-Protokoll lassen sich nicht mehr mit neuen vergleichen.

### ADMIN_PASSWORD und ADMIN_EMAIL

In der `.env` ändern, dann [Konfiguration ändern](#konfiguration-ändern). Beim Start wird das Konto aktualisiert und jede Admin-Sitzung beendet.

- Das Passwort braucht mindestens 12 Zeichen. Ist es kürzer, bleibt das alte gültig, und im Log von `web` steht `[admin] ADMIN_PASSWORD needs at least 12 characters`.
- Die `.env` gewinnt: Ein in den Kontoeinstellungen geändertes Admin-Passwort wird beim nächsten Start wieder überschrieben.
- Bei neuer `ADMIN_EMAIL` wandert die Admin-Rolle auf das neue Konto. Das alte Konto bleibt als normales Konto bestehen.

### STRIPE_SECRET_KEY

1. Im Stripe-Dashboard einen neuen Schlüssel **desselben Modus** mit denselben Rechten anlegen, siehe [Scharfschalten](#stripe-scharfschalten-und-zurück), Schritt 3.
2. Eintragen, [Konfiguration ändern](#konfiguration-ändern).
3. Health-Seite: „Payments“ und „Stripe“ müssen OK sein.
4. Alten Schlüssel in Stripe löschen.

Ein Schlüssel des anderen Modus schaltet den Shop um, siehe README, [Stripe-Livebetrieb](../README.md#stripe-livebetrieb).

### STRIPE_WEBHOOK_SECRET

Solange der Wert nicht passt, antwortet der Webhook mit 400. Kunden können dann zahlen, bekommen aber nichts, bis Stripe das Ereignis mit dem richtigen Secret erneut zustellt.

1. Im Admin unter Einstellungen „Checkout enabled“ ausschalten.
2. Im Stripe-Dashboard das Secret des Endpunkts neu erzeugen und eintragen, [Konfiguration ändern](#konfiguration-ändern).
3. Checkout einschalten.
4. In Stripe prüfen, ob Zustellungen fehlgeschlagen sind, und diese erneut senden.

### R2

`R2_ACCESS_KEY_ID` und `R2_SECRET_ACCESS_KEY` gehören zu den Kundendateien und Vorschauen. `BACKUP_R2_ACCESS_KEY_ID` und `BACKUP_R2_SECRET_ACCESS_KEY` sind ein eigener Token nur für den Backup-Bucket.

1. In Cloudflare R2 einen neuen API-Token mit „Object Read & Write“ für dieselben Buckets anlegen.
2. Eintragen, [Konfiguration ändern](#konfiguration-ändern).
3. Prüfen. Kundendateien: Health-Seite „Storage (R2)“ (prüft nur den privaten Bucket) und ein Download. Backups: [ein Backup von Hand](#backups).
4. Alten Token löschen. Damit werden auch die damit signierten Adressen ungültig, die höchstens 10 Minuten gelten.

`scripts/sync-assets` liest die Werte aus der `.env.local` auf dem eigenen Rechner. Sie dort ebenfalls ersetzen.

### Resend

Neuen API-Key in Resend anlegen, `RESEND_API_KEY` eintragen, [Konfiguration ändern](#konfiguration-ändern). Die Health-Seite prüft nur, ob ein Key gesetzt ist, und sendet nichts. Deshalb zur Probe eine echte Mail auslösen, zum Beispiel „Forgot password“ für ein eigenes Konto, und im Posteingang prüfen. Danach den alten Key löschen.

Die Absenderadresse steht in `EMAIL_FROM` und braucht eine in Resend bestätigte Domain (Issue [#41](https://github.com/jona1502/ascii_shop/issues/41)). Sie gehört mit Anzeigenamen eingetragen, `EMAIL_FROM=ASCII Shop <support@example.com>`: Bei einer nackten Adresse zeigt der Posteingang als Absender nur „support“.

### Backup-Schlüssel

`BACKUP_AGE_RECIPIENT` ist der öffentliche Schlüssel. Der private liegt nie auf dem Server.

1. Neues Schlüsselpaar erzeugen wie unter [Backups](#backups), Schritt 1.
2. Den neuen öffentlichen Schlüssel eintragen, [Konfiguration ändern](#konfiguration-ändern).
3. Ein Backup von Hand anstoßen und [probeweise wiederherstellen](#probelauf-auf-dem-eigenen-rechner).
4. **Den alten privaten Schlüssel behalten**, bis das letzte damit verschlüsselte Backup gelöscht ist.

Ist der private Schlüssel verloren, sind alle damit verschlüsselten Backups unlesbar. Dann sofort ein neues Paar einrichten und ein Backup anstoßen.

### SSH-Schlüssel für den Deploy

1. Auf dem eigenen Rechner: `ssh-keygen -t ed25519 -f deploy-key -N ""`.
2. Den Inhalt von `deploy-key.pub` auf dem Server an `~/.ssh/authorized_keys` des Deploy-Benutzers anhängen.
3. In GitHub das Secret `SSH_PRIVATE_KEY` durch den Inhalt von `deploy-key` ersetzen.
4. Prüfen: den letzten Lauf von „Deploy“ erneut ausführen. Er spielt denselben Stand noch einmal aus.
5. Den alten öffentlichen Schlüssel aus `authorized_keys` entfernen und die lokalen Dateien löschen.

### POSTGRES_PASSWORD

`POSTGRES_PASSWORD` in der `.env` wirkt nur beim ersten Anlegen der Datenbank. Danach muss das Passwort in der Datenbank selbst geändert werden.

1. Neuen Wert erzeugen: `openssl rand -hex 32`. Andere Sonderzeichen müssten in `DATABASE_URL` kodiert werden.
2. `docker compose exec db psql -U shop -d shop -c '\password shop'` und den neuen Wert zweimal eingeben.
3. In der `.env` `POSTGRES_PASSWORD` **und** das Passwort in `DATABASE_URL` ersetzen.
4. `docker compose up -d --wait`.

## Backups

Der Dienst `backup` in `deploy/docker-compose.yml` nutzt das Shop-Image und startet jede Nacht um 02:00 UTC `scripts/backup-db`: `pg_dump` im Custom-Format, direkt durch `age` verschlüsselt, Upload nach `backups/ascii-shop-<Zeit>.dump.age` in einen eigenen Bucket. Der Server kennt nur den öffentlichen Schlüssel und kann seine Backups nicht lesen. Unverschlüsselt wird nichts hochgeladen, und die Buckets der Kundendateien lehnt das Skript ab.

Ohne die `BACKUP_`-Variablen sind Backups aus, der Dienst wartet nur und die Health-Seite meldet „Not configured“. Ist seit dem letzten Termin kein Backup gelungen, etwa direkt nach der Einrichtung, läuft es beim Start des Dienstes sofort. Ein Deploy beendet ein gerade laufendes Backup, der neue Container holt es nach.

Einrichtung, einmalig:

1. Auf dem eigenen Rechner, nicht auf dem Server, das Schlüsselpaar erzeugen: `age-keygen -o ascii-shop-backup.key`, ohne lokales `age` mit `docker run --rm ghcr.io/jona1502/ascii_shop:latest age-keygen > ascii-shop-backup.key`. Die Datei an zwei sicheren Orten aufbewahren, zum Beispiel im Passwortmanager. Ohne sie ist kein Backup lesbar. Der öffentliche Schlüssel steht in der Zeile `# public key:`, er beginnt mit `age1` und kann bei neueren `age`-Versionen rund 2000 Zeichen lang sein (er bleibt in einer Zeile).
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

Nicht im Backup: die `.env` des Servers und die Dateien in R2. Eine Kopie der `.env` gehört in den Passwortmanager. Die verkauften Dateien entstehen aus dem Repo `ascii_art` und lassen sich mit `scripts/sync-assets` erneut hochladen. `scripts/sync-assets --check` zeigt, welche Dateien im privaten Bucket fehlen, und lädt dabei nichts hoch.

## Wiederherstellung

`scripts/restore-db` spielt eine Datei in eine leere Datenbank ein, liest nur `RESTORE_DATABASE_URL` und bricht ab, sobald die Zieldatenbank Objekte enthält. Die laufende Datenbank kann so nicht überschrieben werden.

### Was man braucht

- die Kopie der `.env` aus dem Passwortmanager (ohne das alte `BETTER_AUTH_SECRET` sind alle verschickten Download-Links ungültig),
- den privaten `age`-Schlüssel `ascii-shop-backup.key`,
- Zugang zum Backup-Bucket in Cloudflare R2,
- Zugang zu GitHub (Secrets) und Cloudflare (DNS).

### Neuer Server

**Bis Schritt 7 darf kein Deploy und kein Rollback den neuen Server erreichen**, also die GitHub-Secrets noch nicht ändern. `web` legt beim Start Tabellen an, danach verweigert die Wiederherstellung.

1. Server mit Docker und dem Compose-Plugin einrichten. Der Benutzer für den Deploy muss `docker` ausführen dürfen. Nginx und Firewall einrichten: Nginx leitet auf `127.0.0.1:3024` weiter (siehe [Offene Punkte](#offene-punkte)).
2. `mkdir -p ~/apps/asciishop/restore`
3. [`deploy/docker-compose.yml`](../deploy/docker-compose.yml) als `~/apps/asciishop/docker-compose.yml` ablegen, **nicht** die aus dem Wurzelverzeichnis.
4. Die `.env` daneben legen. Eine Zeile `IMAGE_TAG=` darin entfernen, falls nicht bewusst ein alter Stand laufen soll.
5. Die neueste Backup-Datei im R2-Dashboard unter `backups/` herunterladen und als `restore/backup.dump.age` ablegen, den privaten Schlüssel als `restore/backup.key`.
6. Lässt sich das Image nicht ohne Anmeldung ziehen: `docker login ghcr.io` mit einem GitHub-Token mit `read:packages`.
7. In `~/apps/asciishop`, zuerst nur die Datenbank starten und einspielen:

   ```
   docker compose up -d --wait db
   docker compose run --rm --no-deps --user root -v "$PWD/restore:/restore:ro" backup \
     sh -c 'RESTORE_DATABASE_URL="$DATABASE_URL" node scripts/restore-db --file /restore/backup.dump.age --identity /restore/backup.key'
   ```

   Am Ende steht `Wiederhergestellt. Zeilen je Tabelle:` mit den Zahlen.
8. Den Shop starten und den privaten Schlüssel vom Server löschen:

   ```
   docker compose up -d --wait
   rm -r restore
   curl -fsS http://127.0.0.1:3024/api/health
   ```

   Die Antwort muss `{"ok":true}` sein.
9. In GitHub `SERVER_HOST` (bei Bedarf auch `SERVER_PORT`, `SERVER_USER`, `SSH_PRIVATE_KEY`) auf den neuen Server setzen und in Cloudflare den DNS-Eintrag umstellen.
10. Prüfen: Anmeldung als Admin, `/admin/settings/health`, eine Bestellung im Admin, ein Download.
11. **Die Lücke schließen.** Alles seit dem letzten Backup fehlt. Im Stripe-Dashboard die Zahlungen seit diesem Zeitpunkt ansehen und die Ereignisse dazu (`checkout.session.completed`, bei verzögerten Zahlungsarten auch `checkout.session.async_payment_succeeded`, danach Erstattungen und Streitfälle) erneut an den Endpunkt senden. Der Shop legt die Bestellungen neu an und verschickt die Mail mit neuer Bestellnummer. Die alte Bestellnummer und alte Links dieser Käufe gelten nicht mehr. Konten, Passwortänderungen und Katalog-Änderungen aus der Lücke sind verloren.

Ist beim Schritt 7 schon etwas in der Datenbank (`Die Zieldatenbank ist nicht leer`), ist `web` zu früh gestartet. **Nur auf dem neuen Server**, niemals auf einem mit echten Daten: `docker compose down -v` löscht das Volume, danach Schritt 7 wiederholen.

### Probelauf auf dem eigenen Rechner

Ohne den Server zu berühren, mit `backup.dump.age` und `backup.key` im aktuellen Verzeichnis. Empfohlen nach der Einrichtung und danach alle paar Monate:

```
docker run -d --name restore-test -e POSTGRES_PASSWORD=test postgres:17-alpine
docker exec restore-test sh -c 'until pg_isready -h 127.0.0.1 -q; do sleep 1; done'
docker run --rm --network container:restore-test --user root -v "$PWD:/restore:ro" \
  -e RESTORE_DATABASE_URL=postgresql://postgres:test@127.0.0.1:5432/postgres \
  ghcr.io/jona1502/ascii_shop:latest \
  node scripts/restore-db --file /restore/backup.dump.age --identity /restore/backup.key
docker rm -f -v restore-test
```

Am Ende gibt das Skript die Zeilenzahl je Tabelle aus. Lässt sich das Image nicht ziehen, im Checkout `docker build -t ascii-shop-restore .` ausführen und diesen Namen statt `ghcr.io/…` verwenden.

## Überwachung

### Von außen

`/api/health` fragt die Datenbank ab und antwortet nur mit `{"ok":true}` (200) oder `{"ok":false}` (503). Darauf prüft der Docker-Healthcheck. Nach drei Fehlschlägen, also rund 90 Sekunden, gilt `web` als `unhealthy`. Docker startet deshalb nichts neu, kürzere Ausfälle der Datenbank ändern den Status nicht.

Extern einzurichten: ein Uptime-Dienst, der `https://<shop-domain>/api/health` alle paar Minuten abruft und bei allem außer Status 200 eine Mail schickt. Er ist nötig, weil der Shop einen Ausfall von Server, Datenbank oder Resend nicht selbst per Mail melden kann.

### Health-Seite

`/admin/settings/health` prüft bei jedem Aufruf neu. „Problem“ heißt:

| Zeile | Bedeutung | Was tun |
|---|---|---|
| Database | Abfrage schlägt fehl oder dauert über 3 Sekunden | [Datenbank](#datenbank) |
| Payments | Checkout nicht verfügbar, der Text nennt den Grund (Schlüssel, `STRIPE_LIVE_MODE`, `NODE_ENV`, `BETTER_AUTH_URL`). Sonst steht dort „Test mode“ oder „Live mode“ | [Konfiguration ändern](#konfiguration-ändern) |
| Configured payment methods | Ein unbekannter Eintrag in `STRIPE_PAYMENT_METHODS`, oder eine Zahlung steht seit über 21 Tagen aus. Sonst zeigt die Zeile, was eingestellt ist und wie viele Zahlungen ausstehen. Ob Stripe eine Methode wirklich anbietet, zeigt sie nicht: Das meldet erst die Mail an den Betreiber nach einem Checkout | [Zahlungsarten](#zahlungsarten) |
| Stripe | Abfrage des Kontostands schlägt fehl: Stripe gestört, Schlüssel ungültig oder ohne Leserecht auf Balance | [Stripe](#stripe) |
| Storage (R2) | Privater Bucket nicht erreichbar oder Variable fehlt | [R2](#r2-ausfall) |
| Email (Resend) | Nur ob `RESEND_API_KEY` und `EMAIL_FROM` gesetzt sind. Ein OK sagt nichts über die Zustellung | [Mail](#mail-resend) |
| Settings | Einstellungen nicht lesbar, es gelten die Standardwerte (Shop offen, Checkout an) | [Datenbank](#datenbank) |
| Seller details | Name, Anschrift oder Kontakt des Verkäufers fehlen, Mail und Impressum zeigen sie nicht | [Verkäufer und Rechtstexte](#verkäufer-und-rechtstexte) |
| Legal texts in mail | `ORDER_MAIL_LEGAL_TEXTS=true`, aber AGB oder Widerrufsbelehrung fehlen. Aus ist kein Problem | [Verkäufer und Rechtstexte](#verkäufer-und-rechtstexte) |
| Last webhook | Letztes Stripe-Ereignis mit Empfangs- und Verarbeitungszeit. „processed never“ heißt: noch nicht verarbeitet | Log von `web`, Zustellungen im Stripe-Dashboard |
| Refused webhook | Ein Ereignis der letzten sieben Tage passte nicht zum Modus und wurde nicht angewendet. Erscheint nur dann | README, [Webhook und Modus](../README.md#webhook-und-modus) |
| Last backup | Aus, unvollständig eingerichtet, fehlgeschlagen oder älter als 48 Stunden | `docker compose logs backup`, [Backup von Hand](#backups) |
| Data cleanup | Lauf fehlgeschlagen, seit 48 Stunden keiner gelungen oder eine `CLEANUP_`-Variable nicht angewendet | [Aufräumlauf](#aufräumlauf) |
| App | Version und Commit des laufenden Images | nur Anzeige |

### Mails an den Betreiber

Sie gehen über Resend an `OPERATOR_EMAIL`, sonst an `ADMIN_EMAIL`, und enthalten keine Kundendaten. Die Warnungen nennen nur IDs, die Mail zu einer neuen Bestellung auch Betrag, Szenen, Rabatt und Code, Kaufzeit und die kurze Bestellnummer, aber weder Name noch Adresse, E-Mail oder Land.

| Betreff | Höchstens | Was tun |
|---|---|---|
| `[ascii_shop] Stripe webhook failed` | eine pro Stunde | Das genannte Ereignis im Stripe-Dashboard und das Log von `web` ansehen (`Stripe event could not be processed`). Stripe wiederholt selbst. Ist die Ursache behoben und die Wiederholung vorbei, das Ereignis erneut senden |
| `[ascii_shop] New message on a custom order` | je Auftrag eine, bis der Chat gelesen ist | Admin, Custom orders, siehe [Individuelle Wallpaper](#individuelle-wallpaper) |
| `[ascii_shop] Custom order payment needs a look` | je Bestellung eine pro Stunde | Die Bestellung prüfen und erstatten oder den Kunden anschreiben |
| `[ascii_shop] Custom order lost its account` | je Bestellung eine pro Stunde | Die Bestellung erstatten |
| `[ascii_shop] Order mail failed` | eine pro Stunde | Die verlinkte Bestellung und den Filter „Mail not sent“ prüfen, siehe [Mail](#mail-resend) |
| `[ascii_shop] Database backup needs attention` | eine pro Tag | Zeile „Last backup“, `docker compose logs backup` |
| `[ascii_shop] Data cleanup needs attention` | eine pro Tag | Zeile „Data cleanup“, `docker compose logs web` (`[cleanup]`), siehe [Aufräumlauf](#aufräumlauf) |
| `[ascii_shop] A payment method is not offered` | eine pro Tag je Art des Problems, bei weggelassenen Methoden je Methode | Ein Eintrag in der Einstellung ist unbekannt, oder ein Checkout ging ohne eine eingestellte Zahlungsart hinaus, [Zahlungsarten](#zahlungsarten) |
| `New order: €4.99 · Sakura` (bei mehreren Szenen „+2 more“, ohne Zahlbetrag „Free“, mit Testkarte „New test order“) | eine pro Bestellung | Nur wenn unter Admin, Settings eingeschaltet (ab Werk aus). Der Button öffnet die Bestellung im Admin |
| `[ascii_shop] Withdrawal declaration received` | je Bestellung eine pro Stunde, ohne passende Bestellung insgesamt eine pro Stunde | Admin, Withdrawals, siehe [Widerrufsfunktion](#widerrufsfunktion) |
| `[ascii_shop] Withdrawal confirmation not sent` | eine pro Stunde | Dort die Einträge mit „Not sent“ prüfen |

Die Bremse liegt in der Tabelle `RateLimit`. Lehnt Resend eine Warnung ab, wird frühestens nach fünf Minuten beim nächsten Anlass erneut gesendet, der Fehler steht im Log (`[notify]`). Ist Resend kaputt oder die Datenbank weg, kommt keine Mail. Ein abgewiesenes Webhook-Ereignis (Antwort 400 oder 503) löst ebenfalls keine aus. Dafür sind der Uptime-Dienst, die Dashboards von Stripe und Resend und der Filter „Mail not sent“ da.

### Logs

`docker compose logs --tail=200 web` (oder `backup`, `db`). Die Logs sind auf 5 Dateien zu 10 MB je Dienst begrenzt.

## Aufräumlauf

`web` löscht einmal am Tag, was fällig ist, unabhängig von Besuchern. Was je Tabelle gilt und was rechtlich offen ist, steht im [Löschkonzept](loeschkonzept.md).

### Ablauf

- `web` sieht 15 Sekunden nach dem Start und dann alle 5 Minuten nach. Fällig ist ein Lauf pro Kalendertag in Europe/Berlin, also in der Regel kurz nach Mitternacht. Nach einer Ausfallzeit wird er einmal nachgeholt.
- Auch mehrere Prozesse ergeben nur einen Lauf: Der Tag wird in der Tabelle `Setting` belegt.
- Stirbt der Prozess mittendrin, übernimmt ein anderer, sobald der alte 5 Minuten nichts gemeldet hat. Doppelt Löschen ist unmöglich, es wird nur gelöscht, was noch fällig ist.
- Vor dem Löschen vergleicht `web` die eigene Uhr mit der Uhr der Datenbank. Weichen sie um mehr als 5 Minuten ab, wird nichts gelöscht, und der Lauf gilt als fehlgeschlagen.
- Schlägt eine Tabelle fehl, laufen die anderen weiter. Der Lauf gilt als fehlgeschlagen und wird nach einer Stunde wiederholt.
- Gelöscht wird in Blöcken zu 1000 Zeilen mit kurzen Pausen. Im Log stehen nur Anzahlen.

Immer gelöscht werden: abgelaufene Sitzungen, Prüf-Tokens und Zähler für Limits, Download-Links 180 Tage nach Ablauf, Download-Protokoll nach 180 Tagen, Seitenaufrufe nach 25 Monaten, unbezahlte Entwürfe individueller Aufträge 30 Tage nach der letzten Änderung und alte Tages-Schlüssel der Statistik. Bestellungen nie.

### Fristen einschalten

Ohne diese Variablen bleiben die Daten. Werte sind ganze Tage von 1 bis 36500.

| Variable | Löscht |
|---|---|
| `CLEANUP_UNCONFIRMED_ACCOUNT_DAYS` | Nie bestätigte Konten ohne jede Spur, älter als die Frist |
| `CLEANUP_MAIL_LOG_DAYS` | Einträge im Mail-Log |
| `CLEANUP_STRIPE_EVENT_DAYS` | Verarbeitete Stripe-Ereignisse, mindestens 30, weil sie doppelte Verarbeitung verhindern |
| `CLEANUP_AUDIT_LOG_DAYS` | Einträge im Audit-Log |
| `CLEANUP_BAN_REASON_DAYS` | Den Text des Sperrgrunds im Audit-Log, so viele Tage nach dem Anonymisieren |

Vorgehen, weil sich Gelöschtes nur aus einem Backup zurückholen lässt:

1. Unter `/admin/settings/cleanup` („Preview“ auf der Health-Seite) die Frist im Formular ausprobieren. Die Seite zählt nur.
2. Ein [Backup von Hand](#backups) anstoßen.
3. Variable in die `.env` eintragen, [Konfiguration ändern](#konfiguration-ändern).
4. Health-Seite prüfen: Die Zeile „Data cleanup“ nennt die eingeschalteten Regeln.

Die Kontenregel braucht Fristen, die zusammenpassen: Ist `CLEANUP_MAIL_LOG_DAYS` oder `CLEANUP_AUDIT_LOG_DAYS` gesetzt und kürzer als `CLEANUP_UNCONFIRMED_ACCOUNT_DAYS`, wird kein Konto gelöscht. Sonst verschwände erst die Spur, die ein Konto schützt, und beim nächsten Lauf das Konto. Die Health-Seite und die Vorschau nennen den Widerspruch, die Log-Fristen selbst gelten weiter.

Mit `CLEANUP_STRIPE_EVENT_DAYS` verliert ein ruhiger Shop die Angabe in „Last webhook“ auf der Health-Seite: Kommt länger als die Frist kein Ereignis, steht dort „No events received yet“, bis das nächste eintrifft. Das ist dann kein Fehler.

Die neue Frist wirkt beim nächsten Lauf. War der Lauf des Tages schon da, ist das nach Mitternacht, sonst wenige Sekunden nach dem Neustart.

Ein ungültiger Wert oder ein unbekannter Name mit `CLEANUP_` löscht für diese Regel nichts, steht auf der Health-Seite und wird gemailt. Die anderen Regeln laufen weiter.

### Wenn er fehlschlägt

1. Die Zeile „Data cleanup“ nennt Regel und Fehlercode, zum Beispiel `sessions (P2010)`.
2. `docker compose logs --tail=200 web` und nach `[cleanup]` suchen. Ist die Datenbank nicht erreichbar, steht dort `could not run`, eine Mail kommt dann nicht.
3. Nach der Behebung läuft er von selbst, spätestens nach einer Stunde.

Bei `clock (CLOCK_SKEW)` geht eine der beiden Uhren falsch. Auf dem Server mit `timedatectl` prüfen, ob die Zeit synchronisiert ist.

## Störungen

### Verkauf anhalten

Im Admin unter Einstellungen „Checkout enabled“ ausschalten. Offene Zahlungen, Erstattungen und Downloads laufen weiter. Bei fehlender Datenbank wirkt der Schalter nicht, siehe README, [Fail-open](../README.md#shop-einstellungen-fail-open).

### Stripe

- Der Checkout meldet „Checkout is temporarily unavailable.“, im Log steht `Stripe checkout failed`.
- Bezahlte Käufe erscheinen erst, wenn Stripe das Ereignis zustellt. Die Erfolgsseite bittet so lange um erneutes Laden. Stripe wiederholt im Livemodus bis zu drei Tage lang.
- Erstattungen aus dem Admin sind nicht möglich, es wird dabei nichts erstattet.
- Bestehende Downloads laufen weiter.

Schritte: Statusseite von Stripe prüfen. Bei längerem Ausfall den Checkout ausschalten. Danach im Stripe-Dashboard fehlgeschlagene Zustellungen erneut senden und die Zahlungen mit den Bestellungen im Admin abgleichen.

### Mail (Resend)

- Die Bestellung wird gespeichert, aber die Mail schlägt fehl. Der Webhook antwortet mit 500, Stripe sendet das Ereignis erneut, und damit wird auch die Mail erneut versucht.
- Gäste sehen die Links nicht auf der Erfolgsseite. Sie brauchen die Mail.
- Code zum Bestätigen der Registrierung, Passwort zurücksetzen und „neue Links anfordern“ kommen nicht an. Die Formulare melden trotzdem keinen Fehler.
- Es kommt keine Warnmail, die geht über denselben Dienst.

Schritte:

1. Resend-Dashboard ansehen (Störung, Limit, Domain, Key).
2. Nach der Behebung im Admin unter Bestellungen den Filter „Mail not sent“ setzen und bei jeder Bestellung „Send order email“ wählen.
3. Kunden, deren Code fehlte, melden sich an: Dabei geht ein neuer Code raus.

Den Grund jedes Fehlschlags zeigt das Mail-Log auf der Bestellseite.

### R2 (Ausfall)

- Downloads: Der Shop leitet weiter, aber R2 liefert nicht. Jeder Versuch zählt trotzdem gegen die 50 Downloads pro Link.
- Vorschauen auf den Shop-Seiten fehlen, Uploads im Admin schlagen fehl, Backups schlagen fehl.
- Bestellungen und Bestellmails funktionieren weiter. Die Links in der Mail funktionieren, sobald R2 wieder da ist.
- Fehlt eine `R2_`-Variable ganz, schlägt dagegen auch die Bestellmail fehl.

Schritte: Statusseite von Cloudflare und Zeile „Storage (R2)“ prüfen. Nach dem Ausfall ein Backup von Hand anstoßen. Hat jemand das Limit eines Links erreicht, neue Links erzeugen. Das Limit im Konto setzt sich nach 30 Tagen zurück.

### Datenbank

- `/api/health` antwortet mit 503, die Seiten zeigen Fehler.
- Downloads antworten mit „Download not available right now“, der Link wird dabei nicht verbraucht.
- Der Webhook antwortet mit 500, Stripe wiederholt. Es kommt **keine** Warnmail.

Schritte:

1. `docker compose ps` und `docker compose logs --tail=200 db`.
2. Freien Platz prüfen: `df -h`.
3. `docker compose up -d --wait`.
4. Sind die Daten beschädigt, gilt die [Wiederherstellung](#wiederherstellung). Vorher das alte Volume sichern und nicht löschen.

Danach in Stripe fehlgeschlagene Zustellungen erneut senden.

## Kunde bekommt keine Dateien

In dieser Reihenfolge:

1. **Bestellung suchen:** `/admin/orders`, Suche nach E-Mail-Adresse oder Stripe-ID.
2. **Keine Bestellung da:** Im Stripe-Dashboard die Zahlung suchen. Ist sie bezahlt, die Zustellung des Webhooks prüfen und erneut senden. Health-Seite: „Refused webhook“ und „Last webhook“. Im Log: `Stripe webhook rejected` (falsches Secret), `Stripe event was not applied` (falscher Modus), `Stripe event could not be processed` (Fehler im Shop, zum Beispiel eine Szene ohne Dateien).
3. **„Payment pending“ oder „Payment failed“:** Die Zahlung ist nicht oder noch nicht da, geliefert wird nichts. Steht sie laut Stripe auf erfolgreich, das Ereignis `checkout.session.async_payment_succeeded` dort erneut senden und prüfen, ob der Endpunkt es abonniert.
4. **Status `REFUNDED` oder `DISPUTED`:** Gesperrt mit Absicht. Ebenso Testbestellungen, sobald ein Live-Key eingetragen ist.
5. **Mail nie versendet:** Fehler im Mail-Log der Bestellung lesen, beheben, „Send order email“.
6. **Mail versendet, nicht angekommen:** Spam-Ordner, dann im Resend-Dashboard den Zustellstatus ansehen. „Resend email“ schickt neue Links.
7. **Links funktionieren nicht:** Mit Konto lädt die Kundschaft ohne Link unter „My wallpapers“ (`/account`), ohne Ablauf, höchstens 50 Mal je Datei und Kauf in 30 Tagen. „Revoke links“ sperrt auch das, bis neue Links erzeugt werden. Die Links in Mails: Sie gelten 7 Tage und höchstens 50 Mal je Datei, und sie können widerrufen sein. Neue gibt es unter `/help#new-links` (Bestellnummer und E-Mail-Adresse, höchstens 3 Versuche in 15 Minuten) oder im Admin mit „Resend email“ beziehungsweise „Renew download links“ (ohne Mail).
8. **„Download not available right now“:** Datenbank oder Konfiguration, siehe Log (`[download] failed`).
9. **R2 zeigt einen XML-Fehler wie `NoSuchKey`:** Die Datei fehlt im privaten Bucket. Im Admin unter Catalog bei der Szene steht „Missing in storage“. Datei hochladen.
10. **Falsche E-Mail-Adresse beim Kauf:** Die Adresse auf der Bestellseite korrigieren, siehe [unten](#falsche-e-mail-adresse-korrigieren). Die aktiven Links nicht von Hand weitergeben.

### Falsche E-Mail-Adresse korrigieren

Damit gehen bezahlte Dateien an eine neue Adresse. Deshalb zuerst prüfen, ob wirklich der Käufer fragt:

1. Bestellnummer erfragen, falls die Person sie hat, sonst Datum der Zahlung, Betrag und die letzten vier Ziffern der Karte.
2. Die Angaben mit der Zahlung im Stripe-Dashboard vergleichen („Open in Stripe“ auf der Bestellseite). Bei einer Zahlung ohne Karte die dort sichtbaren Angaben zur Zahlungsart nehmen.
3. **Nie** nach der vollständigen Kartennummer, dem Ablaufdatum oder der Prüfziffer fragen. Passt etwas nicht, die Adresse nicht ändern.
4. Auf der Bestellseite unter „Downloads“ nachsehen, ob schon jemand geladen hat.
5. „Change email…“, neue Adresse eintragen, die Prüfung bestätigen.

Der Shop widerruft alle bisherigen Download-Links und schickt die vollständige Bestellbestätigung mit neuen Links an die neue Adresse. Gehört die Adresse zu einem bestätigten Konto, wandert die Bestellung in dieses Konto. Scheitert der Versand, bleibt die neue Adresse stehen, und „Send order email“ holt ihn nach.

Grenzen:

- Nicht möglich bei Bestellungen, die schon zu einem Konto gehören (auch wenn die falsche Adresse zufällig das bestätigte Konto einer anderen Person ist), bei anonymisierten Bestellungen und bei Bestellungen ohne Downloads.
- Bereits geladene Dateien lassen sich nicht zurückholen.
- Die alte Adresse bleibt im Mail-Log der Bestellung. Im Audit-Log stehen keine Adressen.

## Stripe scharfschalten und zurück

Wie der Shop den Modus bestimmt und was der Webhook in welchem Fall antwortet, steht in der README unter [Stripe-Livebetrieb](../README.md#stripe-livebetrieb).

### Checkliste zum Scharfschalten

Vorher müssen die Rechtsseiten fertig und die Steuerfrage geklärt sein. Der Server muss eine Version mit dieser Funktion ausführen.

1. Stripe-Konto verifizieren: Unternehmensangaben, Identität, Auszahlungskonto, Name auf der Kartenabrechnung. Zwei-Faktor-Anmeldung bei Stripe einschalten.
2. Nur bei `SHOP_TAX_MODE=stripe` (siehe [Umsatzsteuer](#umsatzsteuer)): Stripe Tax im Livemodus prüfen: Absenderadresse, Steuerregistrierungen und Standard-Steuerkategorie für digitale Güter. Registrierungen aus dem Testmodus gelten dort nicht automatisch. Ohne gültige Einstellungen schlägt der Checkout fehl.
3. Eingeschränkten Live-Key anlegen mit den Rechten: Checkout Sessions (Schreiben), Refunds (Schreiben), Payment Intents (Lesen), Charges (Lesen), Balance (Lesen), für Rabattcodes zusätzlich Coupons und Promotion Codes (Schreiben). Vorher mit einem Test-Key mit denselben Rechten einen Kauf und eine Erstattung durchspielen. Fehlt ein Recht, nennt die Meldung von Stripe im Log, welches.
4. Im Livemodus den Webhook-Endpunkt `https://<shop-domain>/api/webhooks/stripe` anlegen mit genau diesen sechs Ereignissen: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`. Signing Secret notieren. Einen Test-Endpunkt, der auf den Shop zeigt, deaktivieren.
5. Im Admin unter Einstellungen den Checkout ausschalten.
6. In der `.env` auf dem Server gemeinsam setzen: `STRIPE_SECRET_KEY` (Live), `STRIPE_WEBHOOK_SECRET` (vom Live-Endpunkt), `STRIPE_LIVE_MODE=true`, `BETTER_AUTH_URL=https://<shop-domain>`. Dann `docker compose up -d --wait web`. Ein bloßer Neustart liest die Datei nicht neu ein.
7. Health-Seite prüfen: „Payments“ zeigt `Live mode · STRIPE_LIVE_MODE is on`, „Stripe“ ist OK, „Refused webhook“ fehlt.
8. Checkout einschalten und mit einer echten Karte selbst kaufen. Prüfen: Erfolgsseite, Bestellmail, Download, Bestellung im Admin ohne „Test“, „Last webhook“ verarbeitet, Zustellung im Stripe-Dashboard erfolgreich.
9. Den Testkauf im Admin erstatten und prüfen, dass der Status auf „Refunded“ wechselt. Die Gebühren von Stripe kommen dabei in der Regel nicht zurück.

### Zurück

Um den Verkauf anzuhalten, reicht der Schalter „Checkout“ in den Einstellungen. Key und Webhook bleiben, offene Zahlungen, Erstattungen und Streitfälle laufen weiter. Das ist der normale Weg.

Zurück in den Testmodus nur, wenn es nötig ist:

1. Checkout ausschalten und 24 Stunden warten, bis offene Zahlungsseiten abgelaufen sind.
2. Test-Key, Secret des Test-Endpunkts und `STRIPE_LIVE_MODE=false` setzen, dann `docker compose up -d --wait web`.

Danach nimmt der Shop keine Live-Ereignisse mehr an. Erstattungen echter Bestellungen gehen dann nur im Stripe-Dashboard, und die Ereignisse muss man nach dem erneuten Umstellen dort noch einmal senden. Übersicht und Exporte zählen Testbestellungen wieder mit, Steuerexporte also vorher ziehen.

Kein Rollback des Images auf eine Version ohne Livebetrieb, solange der Live-Webhook aktiv ist, siehe [Rollback](#rollback).

## Zahlungsarten

Ohne Einstellung bietet der Checkout nur Karte an, mit Apple Pay und Google Pay, soweit Gerät und Stripe-Konto es zulassen. Weitere Arten stehen mit Komma getrennt in `STRIPE_PAYMENT_METHODS`, erlaubt sind `paypal`, `link`, `sepa_debit` und `klarna`. Die Karte bleibt immer dabei. Gebühren, Empfehlung und das Verhalten bei Fehlern stehen in [Zahlungsarten und verzögerte Zahlungen](decisions/2026-12-22-zahlungsarten.md).

**Bekannte Grenzen bei verzögerten Zahlungsarten** (`sepa_debit`), vor dem Einschalten lesen:

- **Bestelldatum:** Bestellmail („Order date“), Konto, Admin und CSV-Export nennen den Tag, an dem das Geld einging, nicht den Tag des Checkouts. Den Zeitpunkt der Zustimmung nennt die Mail weiterhin richtig.
- **Doppelt kaufen:** Solange eine Zahlung aussteht, hindert nichts daran, dasselbe Paket noch einmal zu kaufen. Gehen beide Zahlungen ein, eine davon erstatten.
- **Warenkorb von Gästen:** Er wird erst auf der Erfolgsseite geleert, in demselben Browser, innerhalb von 24 Stunden und nur für den letzten Checkout. Ist der Webhook beim Aufruf noch nicht angekommen oder kommt man nicht auf die Seite zurück, bleiben die Pakete im Warenkorb und lassen sich ein zweites Mal bezahlen.
- **Keine Mail** über eine ausstehende oder fehlgeschlagene Zahlung. Gäste sehen den Stand nur auf der Erfolgsseite.

Eine Zahlungsart einschalten, **in dieser Reihenfolge**:

1. Einen Stand mit dieser Funktion ausspielen. Die Migration läuft beim Start.
2. Am Webhook-Endpunkt in Stripe `checkout.session.async_payment_succeeded` und `checkout.session.async_payment_failed` abonnieren, im Testmodus und im Livemodus. Ohne sie zahlt man und bekommt nichts. Für Kartenzahlungen braucht es sie nicht.
3. Gebühren lesen und die Methode im Stripe-Dashboard unter den Zahlungsmethoden aktivieren. PayPal verlangt zusätzlich die Verbindung zum PayPal-Konto.
4. Mit Test-Key lokal durchspielen: kaufen, Bestellmail, erstatten.
5. `STRIPE_PAYMENT_METHODS` in der `.env` auf dem Server setzen, dann `docker compose up -d --wait web`.
6. Health-Seite prüfen („Configured payment methods“). Sie zeigt nur die Einstellung. Deshalb den Checkout öffnen und nachsehen, ob die Methode erscheint.
7. Die Datenschutzerklärung muss die Zahlungsart nennen, am besten schon vor Schritt 5.

Ausschalten: die Methode aus der Variable nehmen und den Container neu anlegen. Die beiden Ereignisse bleiben abonniert, sonst gehen offene Zahlungen verloren.

Ausstehende und fehlgeschlagene Zahlungen zeigt der Status-Filter „Payment pending or failed“ unter `/admin/orders`. Eine ausstehende Zahlung lässt sich nicht aus dem Admin erstatten. Eine Lastschrift erst erstatten, wenn sie bestätigt ist, sonst droht eine doppelte Gutschrift.

## Widerrufsfunktion

Ab Werk aus. Nur nach Rücksprache mit dem Anwalt einschalten, Hintergrund in [der Entscheidung](decisions/2026-12-22-widerrufsfunktion.md). Voraussetzung sind funktionierende [Mails](#mail-resend), sinnvoll ist eine gesetzte `SUPPORT_EMAIL`.

- Einschalten und ausschalten: Admin, Settings, „Withdrawal function“. Wirkt sofort, ohne Neustart. Danach einmal selbst durchspielen und den Eingang der Mail prüfen.
- Eingegangene Erklärungen: Admin, Withdrawals, außerdem an der Bestellung. Sie bleiben auch nach dem Ausschalten sichtbar.
- Bearbeiten: Zuordnung prüfen („Order match“), bei „other email address“ oder „No order“ beim Absender nachfragen. Ob ein Widerruf wirksam ist, entscheidet der Betreiber. Erstattet wird nur an der Bestellung, danach „Mark as handled“.
- „Confirmation: Not sent“: Die Mail ist fehlgeschlagen oder wurde zurückgehalten, weil an nicht zur Bestellung passende Adressen nur wenige gehen. Ursache im Mail-Log und im Log von `web` prüfen, dann „Send confirmation“. Die Bestätigung ist unverzüglich geschuldet, also nicht liegen lassen. Bei erkennbar fremden Adressen nicht nachsenden.
- Viele unsinnige Einträge: Die Funktion begrenzt selbst. Bei Bedarf in Cloudflare eine Regel für `/withdraw` setzen. Zum Ausschalten den Anwalt einbeziehen, falls die Funktion Pflicht ist.

## Herkunft messen und Bio-Links

Unter `/admin/traffic` zeigt „Channels“, wie viele Besucher über Links mit Kampagnennamen kamen, pro Tag und pro Produkt. Fertige Links für die Profile:

| Kanal | Link |
|---|---|
| TikTok (Bio) | `https://asciishop.com/?from=tiktok` |
| Instagram (Bio) | `https://asciishop.com/?from=instagram` |
| YouTube | `https://asciishop.com/?from=youtube` |
| Pinterest | `https://asciishop.com/?from=pinterest` |
| Newsletter | `https://asciishop.com/?from=newsletter` |

Für ein einzelnes Produkt: `https://asciishop.com/product/<slug>?from=tiktok`, mit dem Slug der Hauptszene. Die Weiterleitung von einer Varianten-Szene verliert den Namen. Nur diese fünf Namen zählen, klein geschrieben. Ein neuer Name braucht eine Änderung in `lib/campaign-rules.ts` und im Datenschutztext.

Nach dem Setzen testen: Link am Handy aus dem Profil öffnen und unter `/admin/traffic` nachsehen. Als angemeldeter Admin, mit Do Not Track oder Global Privacy Control wird nichts gezählt.

Käufe pro Kanal sind ab Werk aus. Einschalten unter Admin, Settings, „Count purchases per campaign“, erst nach anwaltlicher Prüfung des Datenschutztexts (siehe [Entscheidung](decisions/2026-12-22-besucherstatistik-ohne-cookies.md)). Gezählt wird nur ein Kauf im selben Besuch ohne Neuladen, und erst, wenn das Geld da ist (bei SEPA-Lastschrift also Tage später, am Tag des Eingangs). Wird der Schalter vorher ausgeschaltet, zählt der Kauf nicht.

## Rabatte

Ab Werk gibt es keine. Der Mengenrabatt wird unter `/admin/settings` eingestellt, Rabattcodes unter `/admin/discounts`; beides steht im Audit-Log. Regeln und Grenzen: [Mengenrabatt und Rabattcodes](decisions/2026-12-22-mengenrabatt-und-rabattcodes.md). Vor dem Einschalten die dort genannte rechtliche Prüfung klären.

### Mengenrabatt einschalten

1. Unter „Quantity discount“ mit „Add step“ Stufen anlegen, etwa 3 Szenen und 15 %, dann speichern.
2. Testen: Szenen in den Warenkorb legen. Er zeigt Summe vor Rabatt, Rabatt, Summe und den Abstand zur nächsten Stufe. Mit Test-Key bis zur Zahlungsseite gehen, dort müssen dieselben Beträge stehen.
3. Ausschalten: alle Stufen entfernen und speichern.

### Rabattcodes

**Recht des Keys:** Ein eingeschränkter Key (`rk_…`) braucht **Schreibrecht** auf Coupons und Promotion Codes. Früher reichte Lesen. Das Recht im Stripe-Dashboard am Key ergänzen, für Test- und Livemodus getrennt. Fehlt es, meldet `/admin/discounts` das beim Anlegen oder Umschalten; fehlt auch das Leserecht, erscheint die Meldung statt der Liste, und das Banner bleibt aus.

1. Unter `/admin/discounts` im Abschnitt „New code“ Code, Prozentsatz und bei Bedarf Ablauftag (gilt bis Tagesende, Berliner Zeit) und maximale Einlösungen angeben. Der Shop legt in Stripe einen Gutschein (einmalig) und dazu den Promotion-Code an; bei „First order only“ nur den Gutschein (siehe unten). Gespeichert wird nur bei Stripe.
2. Unter „Settings“ den Haken „Discount codes“ setzen und speichern. Ohne ihn kann niemand einen Code eingeben, die Seite „Discounts“ weist darauf hin.
3. Mit Test-Key und `stripe listen` durchspielen, jeweils Bestellmail, Admin und Konto ansehen:
   - Teilrabatt mit Testkarte: Der Betrag stimmt, der Code steht an der Bestellung.
   - Code über 100 %: Die Bestellung entsteht ohne Zahlung und wird geliefert.
   - Code zusammen mit dem Mengenrabatt.
   - Teil erstatten.
4. Abschalten: einzelne Codes unter `/admin/discounts` mit „Deactivate“, alle zusammen über den Haken „Discount codes“. Bereits offene Zahlungsseiten nehmen Codes noch bis zu 24 Stunden an, wenn der Haken entfernt wird.

Die Liste zeigt auch Codes aus dem Stripe-Dashboard (höchstens die neuesten 500). Dort angelegte Codes nicht auf einzelne Produkte beschränken. Ein abgelaufener oder aufgebrauchter Code lässt sich nicht wieder einschalten.

### Codes nur für die erste Bestellung

Mit „First order only“ angelegte Codes werden **im Warenkorb** eingegeben, nicht auf der Zahlungsseite. Bedingungen: angemeldet mit bestätigter Adresse und keine frühere Bestellung des Kontos oder der Adresse (auch erstattete, strittige und noch auf Zahlung wartende; fehlgeschlagene Zahlungen und im Livebetrieb Testbestellungen zählen nicht). In Stripe steht dafür nur ein Gutschein mit der Id `first-order-<CODE>`, ohne Promotion-Code.

- Die Seite der Zahlung nimmt in diesem Fall keinen weiteren Code an. Der Mengenrabatt gilt zusätzlich.
- Die Zahlungsseite läuft nach 31 Minuten ab. Ein neuer Checkout beendet die vorige offene Sitzung mit diesem Rabatt.
- „Deactivate“ markiert den Gutschein nur (Metadatum `active`). Bereits offene Zahlungsseiten behalten den Rabatt bis zum Ablauf. Den Gutschein nicht im Dashboard mit einem Promotion-Code versehen, sonst gilt der Code dort für alle.
- Ein Name bleibt vergeben, solange der Gutschein existiert. Zum Wiederverwenden den Gutschein im Dashboard löschen.
- **Grenze:** Wer ein neues Konto mit anderer Adresse anlegt (auch eine Variante mit `+`), bekommt den Rabatt erneut. Nach dem Anonymisieren einer Kundin zählt deren alte Bestellung nicht mehr.
- Promotion-Codes mit „first time“ aus dem Dashboard kann der Shop nicht durchsetzen. Die Liste nennt sie „not enforced“.
- Ein eingeschränkter Key braucht Schreibrecht auf Checkout Sessions (hat der Shop schon), denn er listet sie und lässt sie verfallen.

**Vor dem ersten Einsatz mit Test-Key prüfen:** Teilrabatt kaufen (Betrag, Code an der Bestellung, Mail), zusammen mit dem Mengenrabatt, ungerade Cent-Beträge, 100 %, zweiter Versuch mit demselben Konto, zwei Tabs mit zwei Zahlungsseiten (die erste muss „expired“ zeigen), maximale Einlösungen.

**Rollback** auf ein Image ohne diese Funktion: Solche Codes vorher deaktivieren und 31 Minuten warten. Das Image davor nennt an der Bestellung sonst keinen Code.

### Aktionsbanner

Unter `/admin/discounts`, Abschnitt „Promo banner“: Haken, Text (höchstens 280 Zeichen, reiner Text) und der zugehörige Code. Das Banner erscheint nur, wenn zusätzlich „Discount codes“ an ist, der Checkout offen ist (kein Wartungsmodus) und der Code bei Stripe nutzbar ist: aktiv, nicht abgelaufen, nicht aufgebraucht, nicht auf eine Person beschränkt. Bei Codes für die erste Bestellung sollte der Text sagen, dass man ihn im Warenkorb angemeldet eingibt. Die Seite sagt, warum es gerade fehlt. Den Zustand bei Stripe merkt sich der Shop etwa eine Minute; Änderungen im Admin gelten sofort, Änderungen im Dashboard und Einlösungen nach gut einer Minute. Ist Stripe nicht erreichbar, bleibt das Banner aus.

Lehnt der Webhook eine rabattierte Bestellung ab, steht im Log `Order items do not match the payment.` und Stripe wiederholt das Ereignis.

**Vor einem Rollback** auf ein Image ohne Rabattfunktion die Codes ausschalten und warten, bis offene Zahlungen abgeschlossen sind. Das alte Image lehnt Bestellungen mit Code ab und liefert Bestellungen über 0 € nicht. Bestellungen mit Mengenrabatt allein verarbeitet es.

## Verkäufer und Rechtstexte

**Verkäuferangaben** stehen in der `.env` und haben keinen Standardwert: `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_CONTACT` und freiwillig `SELLER_TAX_NOTE` (eine Zeile unter der Summe der Mail, Wortlaut mit dem Steuerberater klären). `|` trennt Zeilen, zum Beispiel `SELLER_ADDRESS=Straße 1|PLZ Ort|Land`, mit den eigenen Daten. Erst wenn Name, Anschrift und Kontakt gesetzt sind, erscheinen sie in der Bestellmail und auf `/imprint`. Danach `docker compose up -d --wait web` und die Health-Seite sowie `/imprint` prüfen.

**Rechtstexte:** AGB und Widerrufsbelehrung stehen in `content/legal.ts`, Datenschutz und Impressumstext in den Seiten. Alles sind Entwürfe vom 23.12.2026, noch ohne anwaltliche Prüfung. `{seller}` wird durch die Verkäuferangaben ersetzt. Fehlen diese, bleibt der Platzhalter stehen. Der Hinweis auf die Widerrufsfunktion erscheint nur, wenn sie eingeschaltet ist. Bei jeder Textänderung `version` anpassen. Erst nach der Freigabe `ORDER_MAIL_LEGAL_TEXTS=true` setzen, den Container neu anlegen und mit einer Testbestellung die Mail ansehen. Grenzen: [Bestellbutton, Rechtstexte und Verkäuferangaben](decisions/2026-12-22-bestellbutton-und-rechtstexte.md).

### Umsatzsteuer

Welcher Modus gilt, entscheidet der Steuerberater, nicht der Shop. Eingestellt wird er mit `SHOP_TAX_MODE` in der `.env`:

- `stripe` oder leer (Standard): Stripe Tax berechnet die Umsatzsteuer, die Preise enthalten sie, Produktseite und Warenkorb zeigen „incl. VAT“.
- `none`: Es wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung). Statt „incl. VAT“ steht dort `SELLER_TAX_NOTE`, deshalb auch diese setzen, mit dem Wortlaut vom Steuerberater.

Danach den Container mit `docker compose up -d --wait web` neu anlegen (ein bloßer Neustart liest die `.env` nicht neu ein) und auf der Health-Seite „Tax mode“ prüfen. Bereits offene Zahlungsseiten behalten den alten Modus, bis zu 24 Stunden lang. Bei jedem anderen Wert lehnt der Checkout ab.

## Offene Punkte

Das weiß nur der Betreiber oder ist noch nicht entschieden:

- Nginx-Konfiguration, TLS-Zertifikat, Firewall und Cloudflare-Einstellungen, ohne die sich der Server nicht vollständig neu aufbauen lässt ([#44](https://github.com/jona1502/ascii_shop/issues/44)).
- Ob das Image auf ghcr.io ohne Anmeldung ladbar ist und wie lange alte Images aufbewahrt werden ([#59](https://github.com/jona1502/ascii_shop/issues/59)).
- Backups auf dem Server einrichten und einmal mit einer echten Datei aus R2 wiederherstellen ([#42](https://github.com/jona1502/ascii_shop/issues/42)).
- Uptime-Dienst einrichten ([#43](https://github.com/jona1502/ascii_shop/issues/43)).
- Fristen für Konten, Mail-Log, Stripe-Ereignisse und Audit-Log ([#58](https://github.com/jona1502/ascii_shop/issues/58), [Löschkonzept](loeschkonzept.md)).
