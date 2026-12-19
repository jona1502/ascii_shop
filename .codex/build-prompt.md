Baue das Grundgerüst des Webshops in diesem Repo. README.md ist die verbindliche Spezifikation: lies sie zuerst vollständig, besonders „Seiten und Navigation“, „Pakete“, „Kategorien“, „Datenmodell“ und „Lokale Entwicklung“. DESIGN.md ist das verbindliche Design-System: alle Farben, Schrift, Abstände und Komponenten kommen von dort.

Stack (fest, nicht ändern):
- Next.js (App Router) mit TypeScript, Tailwind CSS, output: "standalone"
- Prisma mit PostgreSQL
- Better Auth mit Prisma-Adapter: E-Mail und Passwort, E-Mail-Verifizierung und Passwort-Reset über Resend
- Stripe Checkout mit Stripe Tax (automatic_tax), Webhook checkout.session.completed mit Signaturprüfung
- Resend für Mails, Vorlagen mit React Email
- Cloudflare R2 über @aws-sdk/client-s3 und @aws-sdk/s3-request-presigner: öffentlicher Bucket für Vorschauen, privater Bucket für Vollversionen, signierte Links mit 7 Tagen Laufzeit
- Docker: node alpine, Prisma binaryTargets und openssl passend setzen. docker-compose.yml mit den Diensten db (postgres, benanntes Volume, Healthcheck) und app; app wartet auf db und führt beim Start prisma migrate deploy aus. Lokal muss sowohl `docker compose up -d db` + `npm run dev` als auch `docker compose up --build` funktionieren.
- GitHub Actions: Build und Push nach ghcr.io/jona1502/ascii_shop mit Tags latest und Commit-SHA

Vorgehen mit Subagents:

Phase 0, machst du selbst, nacheinander:
1. Next.js-Projekt, Tailwind mit den Tokens aus DESIGN.md (Farben, Radien, Inter und JetBrains Mono über next/font), Ordnerstruktur aus der README, .gitignore (.env* außer .env.example ignorieren), .env.example mit allen Variablen aus der README.
2. docker-compose.yml mit dem Dienst db, damit alle Agents lokal eine Datenbank haben.
3. Das vollständige Prisma-Schema aus „Datenmodell“ inklusive der Better-Auth-Tabellen, erste Migration.
4. Gemeinsame Typen und Funktionssignaturen in lib/ als Stubs: Product, Package, Category, getProducts, getProduct, getSession, getCart, getCartCount, addToCart, createSignedLinks, sendOrderMail.
5. Produktdaten in content/products/ für alle zehn Szenen mit Kategorie und den drei Paketen (Desktop, Handy, Komplett) mit Platzhalterpreisen. fc_koeln und arminia mit dem Feld available: false.
Committe auf einem neuen Branch feat/scaffold.

Phase 1, spawne fünf builder-Subagents parallel. prisma/schema.prisma ändert in dieser Phase niemand; wer eine Änderung braucht, meldet sie. Jeder schreibt nur in seinen Pfaden:
1. Layout und Shop-Seiten: app/layout.tsx, app/page.tsx, app/kategorie/, app/produkt/, components/. Navbar wie in der README (Logo, Kategorien, rechts Warenkorb mit Anzahl, Anmelden und Registrieren, eingeloggt Konto-Menü, mobil Burger-Menü). Showcase-Startseite, Kategorieraster mit Hover-Vorschau, Produktseite mit Vorschau links (umschaltbar Desktop, Handy, Quadrat) und rechts Paketauswahl und „In den Warenkorb“. Bei available: false statt Button „Bald verfügbar“. Gestaltung exakt nach DESIGN.md: Inhalt 90 % der Bildschirmbreite (max. 2400px), Produktraster bis 5 Spalten, inklusive der animierten ASCII-Hero als Canvas-Komponente mit Mauseffekt, Reduced-Motion-Fallback und verborgenem h1. Videos mit autoplay muted loop playsinline und poster.
2. Login und Konto (Formulare nach DESIGN.md): lib/auth.ts, lib/auth-client.ts, app/api/auth/, app/anmelden/, app/registrieren/, app/passwort-vergessen/, app/konto/ (Bestellungen und Kontoeinstellungen: Name, E-Mail, Passwort, Konto löschen). Gastbestellungen nach E-Mail-Verifizierung dem Konto zuordnen.
3. Warenkorb und Zahlung: lib/cart.ts, lib/stripe.ts, app/warenkorb/, app/api/cart/, app/api/checkout/, app/api/webhooks/stripe/. Gast-Warenkorb im signierten Cookie, Zusammenführung beim Login. Preise nur serverseitig aus content/products/. Der Checkout muss vor der Zahlung die ausdrückliche Zustimmung zur sofortigen Lieferung und zum Erlöschen des Widerrufsrechts einholen. Der Webhook muss idempotent sein.
4. Auslieferung: lib/r2.ts, lib/email.ts, emails/, app/api/orders/resend-links/, app/checkout/erfolg/. Neue Links per Bestellnummer und E-Mail anfordern, mit Rate-Limit.
5. Infrastruktur und Rechtliches: Dockerfile, .dockerignore, Dienst app in docker-compose.yml, .github/workflows/, scripts/sync-assets (Szenen aus ../ascii_art lesen, mit ffmpeg Vorschauen mit Wasserzeichen erzeugen, nach R2 hochladen), scripts/backup-db (pg_dump nach R2), Platzhalterseiten app/impressum/, app/datenschutz/, app/agb/, app/widerruf/.

Warte, bis alle fünf fertig sind. Führe ihre Ergebnisse zusammen und ersetze die Stubs in lib/ durch die echten Implementierungen.

Phase 2:
Spawne den checker-Subagent. Behebe alle gemeldeten Fehler und lass checker erneut laufen, bis alles grün ist. Committe.

Regeln:
- Nicht pushen.
- Keine echten Keys. Stripe nur im Testmodus.
- Keine Videos oder Bilder ins Git.
- README.md nur anpassen, wenn sich etwas an der Spezifikation ändert, und das im Ergebnis nennen.

Ergebnis: was gebaut wurde, was offen ist, wie man es lokal mit Docker startet und mit der Stripe CLI (stripe listen --forward-to localhost:3000/api/webhooks/stripe) testet.
