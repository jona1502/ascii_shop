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
