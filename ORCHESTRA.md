# ORCHESTRA

Arbeitsweise für ascii_shop mit mehreren Agenten. Ein Orchestrator leitet, kleine Spezialisten setzen um, und alles läuft über saubere Pull Requests auf main.

ascii_shop ist ein Webshop für animierte ASCII-Art-Wallpaper. Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Prisma mit PostgreSQL, Better Auth, Stripe Checkout mit Stripe Tax und Webhook, Resend für Mails, Cloudflare R2 für signierte Download-Links. Betrieb per Docker auf Hetzner hinter Cloudflare, Images über GitHub Actions nach ghcr.io. Die Seite ist englisch, die Dokumentation (README.md, DESIGN.md, ORCHESTRA.md) deutsch.

## Rollen

### Orchestrator
Claude Opus 5.5 mit Effort medium.

* plant, briefet, reviewt und mergt erst nach Review
* zerlegt jede Anforderung in kleine, unabhängige Aufgaben
* wählt für jede Aufgabe den passenden Subagent und dessen Effort
* schreibt ein knappes, vollständiges Briefing für jede Aufgabe
* prüft jedes Ergebnis per Review, bevor etwas in main landet
* entscheidet bei Konflikten, Rückschlägen und Zielkonflikten
* schreibt selbst nur wenig Code, vor allem Plan, Briefings und Review Kommentare
* committet gemeinsame Schnittstellen und Stubs zuerst, wenn parallele Agents davon abhängen

### Subagents
Claude Sonnet 5.5 mit Effort low, medium oder high, je nach Anforderung.

* arbeiten genau eine Aufgabe auf einem eigenen Branch in einem eigenen Git Worktree ab
* ändern nur die Dateien, die im Briefing genannt sind
* melden am Ende, was sie getan haben, welche Tests laufen und was offen blieb
* raten nicht bei Unklarheiten, sondern fragen den Orchestrator

## Effort Wahl für Subagents

Der Orchestrator wählt den niedrigsten Effort, der die Aufgabe sicher löst.

### Low
* Texte, Übersetzungen, Dokumentation und Kommentare
* Umbenennungen und kleine CSS Änderungen
* Datenänderungen in content/products
* kleine, mechanische Änderungen über mehrere Dateien

### Medium
* Seiten und Komponenten nach einem bestehenden Muster
* API Routen mit klar beschriebenem Verhalten
* Tests zu klar beschriebenem Verhalten
* Refactoring mit eindeutigen Grenzen

### High
* Bezahlablauf und Stripe Webhooks
* Authentifizierung, Sessions und Berechtigungen
* Prisma Schema und Migrationen
* sicherheitsrelevanter Code
* Canvas Animationen und Performance
* übergreifende Änderungen und Architektur

### Eskalation
Scheitert eine Aufgabe, erhöht der Orchestrator den Effort genau eine Stufe und gibt das Ergebnis des ersten Versuchs mit. Scheitert sie wieder, ändert der Orchestrator den Plan oder übernimmt selbst. Nie dreimal dasselbe versuchen.

## Reihenfolge der Arbeit

Immer in dieser Reihenfolge, ohne Abkürzung.

### 1 Testen
* Den Ist Zustand prüfen, also `npm run lint`, `npm run typecheck` und `npm test` laufen lassen und festhalten, was grün oder rot ist
* Für das gewünschte neue Verhalten zuerst Tests als `node --test` in `tests/*.test.mjs` schreiben. Lokal wird geprüft, dass sie ohne die Umsetzung scheitern. Committet werden sie als `todo` (`test("…", { todo: true }, …)` oder `t.todo`), damit sie laufen und gemeldet werden, die Suite aber nicht rot wird
* Änderungen an der Oberfläche werden zusätzlich im lokalen Container geprüft, bei Desktop und Mobil Breite, möglichst mit einem Headless Chrome Screenshot
* Schema Änderungen brauchen eine Prisma Migration (`npx prisma migrate dev --name ...`)
* Test Commits kommen vor dem Code Commit. Erst der Code Commit, der die Tests grün macht, entfernt das `todo`

### 2 Planen
* Aus den Testergebnissen und der Anforderung einen kurzen Plan machen
* In Aufgaben zerlegen, die unabhängig voneinander umsetzbar sind
* Pro Aufgabe festlegen, welche Dateien betroffen sind, welcher Subagent mit welchem Effort arbeitet und wann sie fertig ist
* Abhängigkeiten ordnen und parallelisierbare Aufgaben markieren
* Der Plan steht in der Beschreibung des ersten Pull Requests oder in einem Ticket, nicht nur im Kopf

### 3 Umsetzen
* Jeder Subagent arbeitet auf seinem Branch bis seine Tests grün sind
* Danach Review durch den Orchestrator, Korrekturen, dann Merge
* Am Ende läuft die komplette Testsuite noch einmal auf main
* Nach Änderungen an der Oberfläche wird der lokale Container neu gebaut (`docker compose up -d --build app`, erreichbar auf localhost:3000) und geprüft. Der Screenshot geht zum Beispiel so: `google-chrome-stable --headless=new --virtual-time-budget=4000 --screenshot=...`

## Git Regeln

### Branches
* Jede Aufgabe bekommt einen eigenen Branch direkt von main
* Namensschema ist Typ, Schrägstrich, kurzer Name in einem Wort, zum Beispiel feat/notfound oder fix/admincrypto
* Parallele Subagents arbeiten in getrennten Worktrees unter `.claude/worktrees`, damit sie sich nicht in die Quere kommen. Eslint und Docker ignorieren diesen Ordner
* In Worktrees ist node_modules per Symlink eingebunden, das bricht Turbopack. Dort laufen deshalb `next build --webpack` und `next dev --webpack`
* Branches und Worktrees bleiben kurzlebig und werden nach dem Merge gelöscht

### Pull Requests
* Jeder Pull Request geht auf main. Ausnahme sind gestapelte Pull Requests: Hängt Arbeit von noch nicht gemergten Pull Requests ab, ist die Basis der vorherige Feature Branch. Sie werden später auf main umgestellt und der Reihe nach gemergt
* Kein Squash Merge, weder per Einstellung noch von Hand. Die einzelnen Commits bleiben in der Historie erhalten
* Zielzustand, noch einzurichten: In GitHub wird Squash Merging in den Repository Einstellungen ausgeschaltet. Erlaubt sind Merge Commit oder Rebase Merge, bevorzugt Merge Commit
* Zielzustand, noch einzurichten: Branch Schutz für main. Kein direkter Push, Checks müssen grün sein
* Ein Pull Request erledigt eine Sache und bleibt klein, grob unter 400 geänderten Zeilen
* Der Orchestrator mergt erst nach Review und grünen Checks

### Commits
Systematisch und nach Conventional Commits.

```
typ(bereich): kurze Aussage im Imperativ

Optionaler Text, der erklärt warum die Änderung nötig ist
und worauf man achten muss.
```

Erlaubte Typen sind feat, fix, test, refactor, perf, docs, build, ci und chore. Bereiche sind ui, app, products, auth, cart, checkout, admin, db, email, assets, docker, ci, lint und docs.

Regeln für jeden Commit.

1. Eine logische Änderung pro Commit
2. Betreffzeile bis etwa 72 Zeichen, Imperativ, ohne Punkt am Ende
3. Der Text erklärt das Warum und nicht das Wie
4. Jeder Commit besteht typecheck und Tests, damit git bisect funktioniert. Neue Tests aus einem Test Commit sind dafür als `todo` markiert
5. Test Commit vor dem Implementierungs Commit. Der Test Commit markiert die neuen Tests als `todo`, der Implementierungs Commit entfernt das Flag
6. Keine Zwischenstände wie wip, fix fix oder nochmal in der Historie. Vor dem Pull Request wird mit Rebase aufgeräumt
7. Formatierungs und Umbenennungs Änderungen stehen in eigenen Commits, getrennt von Logik
8. Ein Breaking Change wird im Text ausdrücklich benannt

## Briefing Vorlage für Subagents

Jedes Briefing enthält diese Punkte.

1. Ziel in ein bis zwei Sätzen
2. Kontext, der zum Verständnis nötig ist
3. Betroffene Dateien und Dateien, die nicht angefasst werden dürfen
4. Regeln, die gelten: Oberflächentexte englisch, Dokumentation deutsch, keine Geheimnisse im Code, Preise nur serverseitig, keine neuen Abhängigkeiten ohne Grund
5. Akzeptanzkriterien und welche Tests grün sein müssen
6. Branch Name und gewünschte Commit Aufteilung
7. Zugewiesener Effort
8. Was bei Unklarheiten zu tun ist, nämlich zurückfragen statt raten

## Review Checkliste

Der Orchestrator prüft bei jedem Pull Request.

* Erfüllt die Änderung genau das Briefing, nicht mehr und nicht weniger
* Sind neue Tests vorhanden und prüfen sie wirklich das Verhalten
* Werden Preise und Summen nur serverseitig berechnet
* Prüft der Stripe Webhook die Signatur und ist er idempotent
* Gibt es Auth Guards und Rollenprüfungen, etwa für Admin Seiten und Konto Seiten
* Stehen keine Geheimnisse oder .env Inhalte in Code, Logs oder Client Bundles
* Sind Prisma Migrationen sicher für vorhandene Daten
* Werden Eingaben in API Routen validiert
* Barrierefreiheit (Labels, Fokus, reduzierte Bewegung) und responsives Layout
* Oberflächentexte sind englisch
* Sind öffentliche Schnittstellen sinnvoll und dokumentiert
* Sind die Commits sauber, kleinschrittig und gut beschrieben
* Für Bezahlung, Auth, Datenbank und sicherheitsrelevanten Code gibt es eine zweite Prüfung durch einen Sonnet Reviewer mit Effort high

## Qualitätstore

Vor jedem Merge müssen diese Prüfungen grün sein.

```
npm run lint
npm run typecheck
npm test
npm run build
```

Statt `npm run build` geht auch `docker compose build app`. Eine CI für Pull Requests ist noch einzurichten, bis dahin laufen die Prüfungen lokal und der Orchestrator bestätigt sie im Review.

## Parallel arbeiten

* Aufgaben werden so geschnitten, dass sie verschiedene Dateien betreffen
* Der Orchestrator achtet auf Überschneidungen und legt eine Reihenfolge fest
* Konflikte löst der Orchestrator oder ein High Subagent, nie mehrere gleichzeitig
* Gemeinsame Änderungen an Schnittstellen kommen zuerst in main, bevor abhängige Aufgaben starten

## Sicherheit und Disziplin

* Keine Geheimnisse, Schlüssel oder Zugangsdaten im Repository
* .env.local wird nie committet
* Stripe läuft außerhalb von Produktion nur im Testmodus
* Das Admin Passwort kommt nur über die Umgebung (ADMIN_EMAIL, ADMIN_PASSWORD)
* Neue Abhängigkeiten nur mit Begründung im Pull Request, mit Lizenz und Pflegezustand
* Keine Änderungen außerhalb des Auftrags, auch nicht gut gemeinte
* Entscheidungen mit Gewicht werden kurz im Ordner docs unter decisions festgehalten, damit man später weiß warum

## Definition of Done

Eine Aufgabe ist fertig, wenn

1. alle Akzeptanzkriterien erfüllt sind
2. alle Qualitätstore grün sind
3. der Review bestanden ist
4. die Commits sauber sind
5. bei Änderungen an der Oberfläche der lokale Container neu gebaut und geprüft ist
6. der Pull Request ohne Squash in main gemergt ist
7. README und DESIGN.md bei Bedarf aktualisiert sind
