# Löschkonzept

Grundlage für das Gespräch mit Anwalt und Steuerberater (Issue [#58](https://github.com/jona1502/ascii_shop/issues/58)). Die Tabelle beschreibt, was der Shop heute speichert und löscht. Sie ist keine Rechtsberatung und nennt keine gesetzlichen Fristen: Alles Ungeklärte steht in der Spalte „Offene Frage“.

Wie der Aufräumlauf betrieben wird, steht im [Betriebshandbuch](betrieb.md#aufräumlauf). Die verbindliche Liste im Code ist `modelRetention` in `lib/cleanup-rules.ts`. Ein Test schlägt fehl, wenn ein neues Modell dort fehlt. Dann auch diese Tabelle ergänzen.

## Grundsätze

- Technisch Wertloses wird nach Ablauf gelöscht, ohne Einstellung.
- Alles, was eine rechtliche Entscheidung braucht, ist gebaut, aber aus, bis eine Frist gesetzt ist. Es gibt dafür bewusst keinen Vorgabewert.
- Bestellungen und Bestellpositionen löscht der Lauf nie und ändert sie nicht.
- Gelöschte Daten bleiben in den Backups, bis diese selbst gelöscht werden, siehe [Backups](#backups).

## Daten in der Datenbank

„Aus“ heißt: Die Daten bleiben unbegrenzt, bis die genannte Variable gesetzt ist.

| Modell | Personenbezogene Daten | Zweck | Regel heute | Offene Frage |
|---|---|---|---|---|
| `User` | Name, E-Mail-Adresse, Sperrgrund, Rolle, Zeitpunkte | Kundenkonto | Bleibt. Nie bestätigte Konten ohne jede Spur: aus (`CLEANUP_UNCONFIRMED_ACCOUNT_DAYS`). Kunden können ihr Konto löschen, der Admin kann anonymisieren | Frist für nie bestätigte Konten? Braucht es eine Regel für lange ungenutzte bestätigte Konten (nicht gebaut)? |
| `Session` | IP-Adresse, Browser-Kennung, Konto | Angemeldet bleiben, Schutz des Kontos | Nach Ablauf gelöscht. Eine Sitzung läuft 7 Tage und verlängert sich bei Nutzung | Ist das Speichern von IP-Adresse und Browser-Kennung so in Ordnung? |
| `Account` | Passwort-Hash | Anmeldung | Mit dem Konto gelöscht | keine |
| `Verification` | Konto-ID zu einem Link | Passwort zurücksetzen, Konto löschen bestätigen | Nach Ablauf gelöscht | keine |
| `Cart`, `CartItem` | Warenkorb eines Kontos | Einkauf | Mit dem Konto gelöscht | Sollen alte Warenkörbe verfallen (nicht gebaut)? |
| `Order` | E-Mail-Adresse, Land, Beträge, Stripe-IDs, Zeitpunkt und Wortlaut der Zustimmung, interne Notiz | Vertrag, Buchhaltung, Steuer | Nie gelöscht. Anonymisieren ersetzt die E-Mail-Adresse und leert die Notiz | Welche gesetzliche Aufbewahrungsfrist gilt, ab wann läuft sie, und was passiert danach (Löschen ist nicht gebaut)? |
| `OrderItem` | keine eigenen, Teil der Bestellung | Gekaufte Szene und Preis | Wie `Order` | wie `Order` |
| `DownloadLink` | Bezug zur Bestellung, Zahl der Downloads | Auslieferung | 180 Tage nach Ablauf gelöscht (ein Link läuft nach 7 Tagen ab) | Reicht diese Zeit als Nachweis der Lieferung? |
| `DownloadEvent` | Bestellung, Datei, Ergebnis, Zeit, Hash der IP-Adresse | Missbrauch verhindern, Hilfe, Liefernachweis bei Zahlungsstreitfällen | 180 Tage, so auch in der Datenschutzerklärung genannt | Frist bestätigen |
| `RateLimit` | Hashes (IP-Adresse des Tages, Bestellnummer mit E-Mail-Adresse), Zähler der Konto-Downloads (Bestellposition und Datei, 30 Tage) | Begrenzung von Anfragen und Warnmails | Nach Ablauf gelöscht | keine |
| `AuditLog` | E-Mail und IP-Adresse des Admins, IDs der betroffenen Konten und Bestellungen, Werte vorher und nachher, darunter der Sperrgrund als Freitext | Nachvollziehen von Admin-Aktionen | Aus (`CLEANUP_AUDIT_LOG_DAYS`). Sperrgrund anonymisierter Kunden: aus (`CLEANUP_BAN_REASON_DAYS`) | Welche Frist? Darf der Freitext nach dem Anonymisieren stehen bleiben? Zählen Einträge zu Erstattungen zu den Buchhaltungsunterlagen? |
| `EmailLog` | Empfängeradresse, Art der Mail, Bestellung, Fehlertext | Nachweis des Versands, Hilfe bei Problemen | Aus (`CLEANUP_MAIL_LOG_DAYS`) | Welche Frist? Länger für Mails zu Bestellungen (nicht gebaut)? |
| `StripeEvent` | keine: ID, Art und Zeit eines Ereignisses | Verhindert doppelte Verarbeitung von Zahlungen | Aus (`CLEANUP_STRIPE_EVENT_DAYS`, mindestens 30) | Muss das Protokoll für die Buchhaltung länger bleiben? |
| `Withdrawal` | Name, E-Mail-Adresse, Bestellnummer, genannte Artikel, Zeitpunkte | Widerrufserklärung und Nachweis des Eingangs | Bleibt. Der Lauf löscht sie nie | Welche Frist, und ab wann läuft sie (Löschen ist nicht gebaut)? |
| `CustomOrder` | Konto, Motivart, Beschreibung als Freitext, Bildschirm, Preis, Status, Bestellung, Stripe-Sitzung, Zeitpunkte | Individuelles Wallpaper herstellen und liefern | Unbezahlte Entwürfe 30 Tage nach der letzten Änderung, sie sind technisch wertlos. Bezahlte Aufträge bleiben bei ihrer Bestellung | Welche Frist für bezahlte Aufträge, und ab wann läuft sie (Löschen ist nicht gebaut)? |
| `CustomMessage` | Text des Chats, Absender (Kunde oder Shop), Zeitpunkt | Abstimmung des Motivs | Geht mit dem Auftrag, außerdem beim Löschen des Kontos und beim Anonymisieren | Frist nach „Done“ festlegen (nicht gebaut) |
| `CustomAttachment` | Dateiname, Typ, Größe und Schlüssel einer Datei aus dem Chat | Vorlagen und Übergabe der fertigen Dateien | Geht mit der Nachricht. Die Datei im Bucket wird direkt danach gelöscht, siehe [Dateien im Chat](#dateien-im-chat) | Frist nach „Done“ festlegen (nicht gebaut) |
| `PendingFile` | keine: Schlüssel einer Datei im Bucket, die zu keiner Nachricht gehört (darin die ID des Auftrags), Zeitpunkt | Nie gesendete Uploads und offene Löschungen wiederfinden | Der tägliche Lauf löscht Datei und Zeile, sobald der Eintrag 24 Stunden alt ist, offene Löschungen beim nächsten Lauf | keine |
| `PageView` | Seite, Stunde, Kampagnenname des Links, Tages-Hash aus IP-Adresse und Browser-Kennung | Besucherstatistik | 25 Monate, so auch in der Datenschutzerklärung genannt | Frist bestätigen |
| `CampaignPurchase` | keine: Zahl der Käufe je Tag und Kampagnenname, ohne Bezug zur Bestellung | Erfolg der Kampagnen | 25 Monate, wie `PageView`. Gezählt wird nur, wenn der Schalter an ist | Frist bestätigen. Bei sehr wenigen Käufen am Tag ist ein Rückschluss auf die Bestellung möglich |
| `AnalyticsSalt` | keine: Zufallswert je Tag | Schlüssel für den Tages-Hash | Am nächsten Tag gelöscht | keine |
| `Setting` | Konto-ID des Admins, der zuletzt geändert hat | Einstellungen, Stand von Backup und Aufräumlauf | Bleibt | keine |
| `Category`, `Product`, `ProductFile` | keine | Katalog | Bleiben | keine |

### Individuelle Aufträge beim Löschen und Anonymisieren

Löscht eine Person ihr Konto oder anonymisiert der Admin es, werden unbezahlte Entwürfe gelöscht. Bezahlte Aufträge bleiben bei ihrer Bestellung, ohne Beschreibung, Chat und Einträge zu Anhängen. Motivart, Bildschirm, Preis und Status bleiben.

Solange ein bezahlter Auftrag weder erledigt noch erstattet oder strittig ist, kann die Person ihr Konto nicht selbst löschen: Die Kontoeinstellungen sagen das und verweisen auf den Chat und den Support. Ist er erledigt oder erstattet, geht es. Der Admin kann trotzdem anonymisieren, dann kommt die Warnung „Custom order lost its account“. In einen gelöschten Chat schreibt auch der Shop nichts mehr.

Ein unbezahlter Entwurf kann noch eine offene Stripe-Sitzung haben. Löschen und Anonymisieren beenden sie zuerst, damit niemand mehr dafür zahlen kann. Ist sie schon bezahlt und nicht erstattet, bleibt der Entwurf: Die Selbstlöschung wird wie oben abgelehnt. Beim Anonymisieren bleibt die Zeile ohne Beschreibung, und der Betreiber bekommt die Warnung. Antwortet Stripe nicht, wird nichts gelöscht und nichts anonymisiert: Die Person oder der Admin versucht es später erneut.

### Dateien im Chat

Die Dateien liegen im privaten Bucket unter `custom-orders/<Auftrag>/`. Bilder des Kunden werden vor dem Speichern neu kodiert, ohne Ortsdaten und andere Metadaten, sein Dateiname wird nicht gespeichert. Dateien des Betreibers (Bilder, MP4, ZIP) werden unverändert und mit Namen gespeichert, darunter die fertigen Wallpaper. Sie gehen mit dem Konto verloren, worauf die Datenschutzerklärung hinweist.

Beim Löschen des Kontos und beim Anonymisieren merkt dieselbe Transaktion, die die Einträge löscht, jede Datei als `PendingFile` vor. Danach löscht der Server die Objekte. Schlägt das fehl, bleibt der Eintrag, und der tägliche Aufräumlauf versucht es erneut. Die Löschung des Kontos hängt nie am Speicher. Ein Upload, der nie zu einer Nachricht wurde, ist ebenso vorgemerkt und geht nach 24 Stunden.

Der Datenexport eines Kunden enthält seine Aufträge mit Beschreibung, Chat und den Namen der Anhänge.

### Was „ohne jede Spur“ bei Konten heißt

Ein nie bestätigtes Konto wird nur gelöscht, wenn alles zutrifft: älter als die Frist, keine Bestellung zum Konto oder zur E-Mail-Adresse, kein individueller Auftrag, kein Warenkorb mit Inhalt, keine laufende Sitzung, nicht gesperrt (also auch nicht anonymisiert), kein Admin, kein Eintrag im Audit-Log zu diesem Konto und keine Mail an das Konto innerhalb der Frist. Mit dem Konto gehen seine Einträge im Mail-Log ohne Bestellbezug und seine offenen Links.

Die Regel bleibt aus, solange eine Frist für das Mail-Log oder das Audit-Log gesetzt und kürzer als die Frist für Konten ist. Auch bei passenden Fristen schützt ein Eintrag im Audit-Log nur, solange er vorhanden ist: Läuft er nach der Frist des Audit-Logs ab, kann ein späterer Lauf das Konto löschen.

### Sperrgründe

Die Regel entfernt nur den Text des Grundes aus den Einträgen „Sperren“ und „Entsperren“ eines anonymisierten Kontos. Die Einträge selbst bleiben. Nicht erfasst ist ein Konto, das sein Besitzer selbst gelöscht hat: Ein früher eingetragener Sperrgrund bleibt, bis die Frist des Audit-Logs greift. Ob das genügt, ist offen.

## Backups

Ein Backup enthält die ganze Datenbank, auch später Gelöschtes. Das [Betriebshandbuch](betrieb.md#backups) sieht in R2 das Löschen nach 30 Tagen und eine Sperre gegen Löschen für 14 Tage vor. Beides richtet der Betreiber im Bucket ein, der Code prüft es nicht (Issue [#42](https://github.com/jona1502/ascii_shop/issues/42)).

Nach einer Wiederherstellung sind gelöschte Zeilen wieder da. Was fällig ist, löscht der nächste Lauf erneut. Anonymisierungen aus der Zeit nach dem Backup muss man von Hand wiederholen.

Offen: Ist es zulässig, dass gelöschte Daten so lange in den Backups bleiben?

## Außerhalb der Datenbank

Diese Stellen erfasst der Lauf nicht:

| Ort | Inhalt | Regel heute | Offene Frage |
|---|---|---|---|
| Logs der Container | IDs und Fehlermeldungen, die E-Mail-Adresse des Admins beim Start | Begrenzt nach Größe, nicht nach Zeit | Reicht die Begrenzung nach Größe? |
| Logs von Nginx und Cloudflare | IP-Adressen | nicht im Repository (Issue [#44](https://github.com/jona1502/ascii_shop/issues/44)) | Welche Frist? |
| Stripe, Resend | Zahlungs- und Mail-Daten | beim Anbieter | Fristen und Verträge zur Auftragsverarbeitung prüfen |

## Noch zu tun

- Fristen festlegen und in der `.env` setzen.
- Die Fristen in der Datenschutzerklärung nennen. Sie ist noch ein Platzhalter und nennt heute nur 25 Monate (Statistik) und 180 Tage (Download-Protokoll).
