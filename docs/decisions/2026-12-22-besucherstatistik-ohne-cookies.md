# Besucherstatistik ohne Cookies

- Datum: 2026-12-22
- Status: angenommen

## Kontext

Das Admin-Dashboard soll zeigen, wie viele Menschen den Shop besuchen und welche Seiten und Produkte sie ansehen. Fremde Analysedienste geben Besucherdaten weiter und brauchen meist Cookies und damit eine Einwilligung.

## Entscheidung

Der Shop zählt selbst, ohne Cookies und ohne Speicher im Browser. Pro Aufruf werden Pfad, Stunde, Produkt und ein Hash aus IP-Adresse, Browser-Kennung und einem zufälligen Salt gespeichert. Das Salt gilt für einen Berliner Kalendertag und wird beim ersten Aufruf eines späteren Tages gelöscht. IP-Adresse und Browser-Kennung werden nicht gespeichert. Nicht gezählt werden Bots, Admins, Browser mit Do Not Track oder Global Privacy Control sowie alles über 1000 Aufrufe pro IP-Adresse (bei IPv6 pro /64-Netz) und Tag. Dieses Limit zählt über einen eigenen Hash mit demselben Salt, der nach spätestens einigen Tagen gelöscht wird. Aufrufe werden nach 25 Monaten gelöscht.

## Folgen

- Vorteil: keine Cookies, kein Drittanbieter, die Daten bleiben in der eigenen Datenbank.
- Nachteil: Besucher werden pro Tag gezählt und nicht über Tage wiedererkannt. Summen über Zeiträume sind Tagesbesucher, keine eindeutigen Personen.
- Nachteil: Die Zahlen sind Näherungen. Geteilte IP-Adressen fallen zusammen, getarnte Bots zählen mit.
- Gelöscht wird nur, wenn am neuen Tag ein Aufruf eingeht. Datenbank-Backups können alte Salts enthalten, solange sie aufbewahrt werden.
- Die Zeit wird nur auf die Stunde genau gespeichert, damit sich Aufrufe schwerer mit Bestellungen oder Anmeldungen abgleichen lassen. Bei sehr wenigen Besuchern bleibt ein Abgleich denkbar.
- Offen: Die rechtliche Bewertung und der Wortlaut der Datenschutzerklärung müssen noch von einem Anwalt geprüft werden.

## Ergänzung: Herkunft über feste Kampagnennamen

### Kontext

Der Betreiber will sehen, welcher Kanal Besucher und Käufe bringt, ohne Cookies und ohne Speicher im Browser.

### Entscheidung

- Gezählt wird nur `?from=` mit einem Namen aus einer festen Liste im Code (`lib/campaign-rules.ts`): `tiktok`, `instagram`, `youtube`, `pinterest`, `newsletter`. Alles andere verwirft der Browser vor dem Senden und der Server noch einmal. Referrer, freie Texte, `utm_*`, `fbclid` und `gclid` werden nicht gelesen.
- Der Name wird nur an der ersten Seite eines Besuchs gespeichert. Besucher pro Kanal und Produkt ergeben sich über den Tages-Hash, also nie über den Tag hinaus.
- Käufe pro Kanal sind **ab Werk aus** (Admin, Settings, „Count purchases per campaign“). Eingeschaltet hält die offene Seite den Namen nur im Arbeitsspeicher und gibt ihn beim Checkout als Metadatum an die Stripe-Sitzung. Der Webhook zählt ihn in `CampaignPurchase` (Tag, Kanal, Anzahl), und zwar erst, wenn das Geld da ist: am Tag des Zahlungseingangs, einmal je Bestellung, nie für eine offene oder fehlgeschlagene Zahlung und nicht mehr, wenn der Schalter inzwischen aus ist. Die Bestellung bekommt kein Feld, es gibt keine Verbindung zu einem Seitenaufruf, und Aufrufzeiten bleiben auf die Stunde gerundet. Do Not Track und Global Privacy Control gelten auch hier.
- Verworfen: der Name an der Bestellung (personenbezogen, für Zählungen nicht nötig) und ein Abgleich von Bestellungen mit Seitenaufrufen.

### Folgen

- Die Kaufzahlen sind eine Untergrenze: Nach einem Neuladen, in einem neuen Tab oder bei einem Kauf an einem späteren Besuch fehlt der Name. Spätere Erstattungen werden nicht abgezogen. Exportieren oder anonymisieren muss man nichts, weil keine Kundendaten dazukommen.
- Geteilte Links behalten `?from=` und zählen für den Kanal mit.
- Die Zahl pro Tag und Kanal kann bei sehr wenigen Bestellungen auf eine einzelne Bestellung hindeuten. Zählungen werden wie Aufrufe nach 25 Monaten gelöscht.
- Die Stripe-Sitzung enthält den Namen zusammen mit der Zahlung.
- Offen: Ob das Weiterreichen bis zum Kauf ohne Einwilligung zulässig ist (§ 25 TDDDG, Art. 6 DSGVO) und der Wortlaut der Datenschutzerklärung müssen vor dem Einschalten anwaltlich geprüft werden.
