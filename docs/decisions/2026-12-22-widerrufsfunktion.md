# Elektronische Widerrufsfunktion

Datum: 2026-12-22

## Stand

Gebaut, ab Werk aus ([#38](https://github.com/jona1502/ascii_shop/issues/38)). Solange der Schalter aus ist, gibt es keinen Footer-Link, `/withdraw` antwortet mit 404 und nimmt nichts an. Eingeschaltet wird sie unter Admin, Settings, „Withdrawal function“.

## Grundlage

[§ 356a BGB](https://www.gesetze-im-internet.de/bgb/__356a.html), gelesen am 2026-12-22. Daraus übernommen:

- Absatz 1: Beschriftung „Vertrag widerrufen“ oder gleichbedeutend, ständig verfügbar, hervorgehoben, leicht zugänglich. Im Shop: „Withdraw from contract“ als Schaltfläche im Footer jeder Seite, auch auf den Anmeldeseiten, ohne Konto.
- Absatz 2: Name, Angaben zum Vertrag oder zum betroffenen Teil, Kommunikationsmittel für die Eingangsbestätigung. Im Formular: Name, Bestellnummer, E-Mail-Adresse, wahlweise „Only these items“.
- Absatz 3: eigene Bestätigungsfunktion „Widerruf bestätigen“ oder gleichbedeutend. Im Shop: zweiter Schritt mit „Confirm withdrawal“. Erst dieser Klick speichert.
- Absatz 4: unverzüglich eine Eingangsbestätigung auf dauerhaftem Datenträger mit Inhalt, Datum und Uhrzeit. Im Shop: Mail mit diesen Angaben (Zeitzone Europe/Berlin) sofort nach dem Klick, dieselben Angaben auf der Ergebnisseite.

## Entscheidungen

- **Nichts wird automatisch erstattet.** Der Admin prüft die Erklärung und erstattet mit der vorhandenen Aktion an der Bestellung. „Handled“ ändert nichts an der Bestellung.
- **Der Endpunkt liest keine Bestellung, bevor er antwortet.** Er speichert, was eingegeben wurde. Text, Status und Laufzeit sind damit für vorhandene und erfundene Bestellnummern gleich. Die Zuordnung entsteht erst beim Lesen über die Bestellnummer, auch für anonymisierte, offene oder erstattete Bestellungen.
- **Auch Erklärungen ohne passende Bestellung werden gespeichert.** Ein Tippfehler darf eine Erklärung nicht verschwinden lassen. Die Liste unter Admin, Withdrawals zeigt je Eintrag, ob Nummer und Adresse passen.
- **Mengen sind begrenzt**, je Netz, je Bestellnummer und insgesamt, für passende und unpassende Erklärungen gleich. Wird eine Grenze erreicht, sagt die Seite ausdrücklich, dass nichts angekommen ist, und nennt den anderen Weg (Support-Adresse oder Impressum). Nichts geht stillschweigend verloren. Die Werte stehen in `lib/withdrawal-rules.ts`.
- **Die Bestätigung geht an die angegebene Adresse**, weil das Gesetz den Verbraucher das Mittel wählen lässt. Weil so auch fremde Adressen eingetragen werden können:
  - Die Mail enthält nur das Eingegebene, nie Daten einer Bestellung.
  - Name und Artikel dürfen keine Links, Web- oder Mailadressen enthalten, alle Felder sind kurz.
  - An Adressen, die nicht zur genannten Bestellung gehören, gehen nur wenige Mails je Empfänger und je Tag. Die Prüfung läuft nach der Antwort, von außen ist sie nicht zu sehen. An die Adresse der Bestellung geht jede Bestätigung.
  - Eine zurückgehaltene oder fehlgeschlagene Mail bleibt im Admin als „Not sent“ stehen, der Betreiber bekommt eine Nachricht und kann sie nachsenden.
- **Eine gleiche Wiederholung zählt nicht.** Dieselben vier Angaben innerhalb von zehn Minuten (Doppelklick, neu geladene Ergebnisseite) ergeben dieselbe Ergebnisseite, aber keinen zweiten Eintrag und keine zweite Mail.
- **Ohne JavaScript bedienbar** (Server Action).

## Datenschutz

Je Erklärung in der Tabelle `Withdrawal`: Zeitpunkt, Name, E-Mail-Adresse, Bestellnummer wie eingegeben und normalisiert, genannte Artikel, Zeitpunkt der Bestätigungsmail und der Erledigung. Keine IP-Adresse. Die Bremse in `RateLimit` hält nur Schlüssel-Hashes, abgelaufene werden entfernt. Die Bestätigung steht wie jede Kundenmail mit Empfänger im Mail-Log.

Beim Anonymisieren eines Kunden werden an seinen Erklärungen die Adresse ersetzt und Name und Artikel geleert. Im Mail-Log wird auch eine andere Adresse ersetzt, wenn eine Erklärung zu seiner Bestellung mit ihr kam und den Namen seines Kontos trägt oder es eine Adresse seiner Bestellungen ist. Andere Adressen bleiben im Mail-Log stehen: Die Bestellnummer kann auch ein Fremder angeben. Der DSGVO-Export enthält die Erklärungen mit seinen Adressen, nicht solche, die eine fremde Adresse zu seiner Bestellnummer angeben.

**Die Aufbewahrungsfrist ist offen.** Erklärungen werden bisher nicht automatisch gelöscht.

## Grenzen

- Kann die Datenbank nicht gelesen werden, ist offen, ob der Schalter an ist. `/withdraw` zeigt dann das Formular (der Footer-Link fehlt), speichert aber nichts: Beim Bestätigen sagt die Seite, dass nichts angekommen ist, und nennt den anderen Weg.
- Gegen massenhaften Missbrauch kann die Gesamtgrenze auch echte Absender abweisen. Sie werden auf den anderen Weg verwiesen.
- Die Mail an den Betreiber kommt je Bestellung höchstens einmal in der Stunde, für Erklärungen ohne passende Bestellung höchstens eine in der Stunde. Die Liste im Admin ist vollständig.
