# Katalog in der Datenbank

- Datum: 2026-12-20
- Status: angenommen

## Kontext

Produkte, Preise, Kategorien und Varianten liegen als JSON im Repo (`content/products`) und werden synchron importiert. Jede Änderung braucht einen Deploy. Das Admin-Dashboard soll den Katalog ohne Deploy verwalten können.

## Entscheidung

Der Katalog zieht von `content/products` nach Postgres (`Product`, `ProductFile`, `Category`, Varianten). Die JSON-Dateien dienen nur noch als Seed.

## Folgen

- Vorteil: Szenen, Preise und Status sind im Admin ohne Deploy änderbar.
- Vorteil: Fremdschlüssel verbinden Bestellungen, Dateien und Produkte sauber.
- Nachteil: großer Umbau, `getProduct`/`getProducts` werden asynchron, alle Verbraucher müssen angepasst werden.
- Nachteil: Seed und Migration sind nötig. `sync-assets` und die Tests müssen aus der DB oder aus dem Seed lesen.
