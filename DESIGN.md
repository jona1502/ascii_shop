---
version: 2
name: ascii_shop
description: "Ein schlichter, weißer Shop. Viel Weißraum, schwarze Schrift, feine graue Linien, schwarze Buttons. Die Wallpaper sind die einzige Farbe auf der Seite. ASCII gibt es nur in der Hero und in Details wie der Dateiliste."

colors:
  canvas: "#ffffff"
  surface: "#f7f7f7"
  line: "#e5e5e5"
  line-strong: "#d4d4d4"
  line-control: "#8f8f8f"
  ink: "#111111"
  ink-mute: "#6b6b6b"
  ink-faint: "#a3a3a3"
  action: "#111111"
  action-hover: "#333333"
  on-action: "#ffffff"
  success: "#15803d"
  danger: "#dc2626"

typography:
  sans: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
  mono: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
  base-size: 16px
  line-height: 1.5
  scale:
    sm: 14px
    md: 16px
    lg: 20px
    xl: 28px
    2xl: 40px

spacing:
  base: 4px
  steps: [4, 8, 12, 16, 24, 32, 48, 64, 96]

radius:
  sm: 6px
  md: 10px
  pill: 999px

shadow: none

layout:
  width: min(100% - 32px, clamp(1024px, 80vw, 2400px))
  max-width: 2400px
  gutter: 24px
---

# ascii_shop Design

## Idee

Ein ruhiger, weißer Shop, der sich zurücknimmt. Die animierten Wallpaper sind bunt und laut genug, die Oberfläche drumherum bleibt schwarz-weiß. ASCII kommt als Akzent vor: groß in der Hero, klein in der Dateiliste auf der Produktseite. Sonst sieht der Shop aus wie ein normaler, aufgeräumter Online-Shop.

## Farben

| Token | Wert | Verwendung |
|---|---|---|
| `canvas` | `#ffffff` | Seitenhintergrund |
| `surface` | `#f7f7f7` | Hinterlegte Bereiche, Hover von Karten, Footer |
| `line` | `#e5e5e5` | Rahmen und Trennlinien |
| `line-strong` | `#d4d4d4` | Rahmen beim Hover, Sekundärknöpfe |
| `line-control` | `#8f8f8f` | Rahmen von Eingabefeldern (3:1) |
| `ink` | `#111111` | Text, Überschriften, Preise |
| `ink-mute` | `#6b6b6b` | Nebentext, inaktive Navigation |
| `ink-faint` | `#a3a3a3` | Platzhalter, Hintergrundzeichen in der Hero |
| `action` | `#111111` | Primärbutton, aktiver Zustand, Warenkorb-Zähler |
| `success` / `danger` | `#15803d` / `#dc2626` | Nur Meldungen und Formularfehler |

Keine weitere Farbe in der Oberfläche.

## Typografie

- Inter für die gesamte Oberfläche.
- JetBrains Mono nur für ASCII-Art, die Dateiliste und Dateinamen.
- Überschriften: 28px (Seiten), 40px (nur Hero-Zeile), Gewicht 600, Laufweite -0.02em.
- Preise: 20px, Gewicht 600, `tabular-nums`, Format `12,00 €`.
- Nebentext: 14px in `ink-mute`.

## Layout

- Die Inhaltsspalte (`.wrap`) ist zentriert und `min(100% - 32px, clamp(1024px, 80vw, 2400px))` breit: ab 1280px Fensterbreite 80 %, zwischen 1056px und 1280px fest 1024px, darunter volle Breite mit 16px Seitenabstand. So wird der Inhalt beim Vergrößern des Fensters nie schmaler. Obergrenze 2400px, damit es auf sehr breiten Monitoren nicht zerfließt. Kopf, Footer, Shop, Konto, Admin und Banner nutzen dieselbe Spalte; Linien, Flächen und das Bild der Anmeldeseiten gehen bis zum Rand.
- Fließtext (Beschreibungen, Rechtstexte) bleibt trotzdem maximal 70 Zeichen breit, damit er lesbar bleibt.
- Abstände in 4px-Schritten. Zwischen Seitenbereichen 96px.
- Produktraster (Startseite, „Popular“): 5 Spalten ab 1920px, 4 ab 1440px, 3 ab 1024px, 2 ab 640px, darunter 1. „New“ und „Categories“ sind immer 2 Spalten.

## Komponenten

### Navbar

Über die volle Inhaltsbreite, weiß, Höhe 64px, Unterkante 1px `line`, bleibt beim Scrollen oben.

- Links: Logo `ascii_shop` in JetBrains Mono, 16px, fett.
- Mitte: die sichtbaren Kategorien aus der Datenbank in 14px `ink-mute`. Aktive Kategorie in `ink` mit 2px Unterstrich.
- Rechts: Warenkorb-Symbol mit Zähler als kleiner schwarzer Kreis, daneben „Sign in“ als Text-Link und „Sign up“ als Sekundärbutton. Eingeloggt ersetzt ein Konto-Menü beide.
- Mobil: Kategorien hinter einem Menü-Symbol, Warenkorb bleibt sichtbar.

### Aktionsbanner

Unter der Navbar, volle Breite, Hintergrund `action`, Text weiß, 14px, Gewicht 500, zentriert, bricht um. Schwarz, damit er nicht mit dem grauen Wartungshinweis verwechselt wird. Nicht im Admin. Im Wartungsmodus erscheint nur der Wartungshinweis.

### Buttons

- **Primär:** Hintergrund `action`, Text weiß, Höhe 44px, Radius `sm`, Gewicht 500. Hover `action-hover`. Pro Ansicht ein Primärbutton.
- **Sekundär:** weiß, Rahmen `line-strong`, Text `ink`. Hover: Hintergrund `surface`.
- **Text-Link:** `ink`, unterstrichen beim Hover.
- Deaktiviert: Hintergrund `surface`, Text `ink-faint`. „Coming soon“ bei Fußball-Szenen ist ein deaktivierter Button.

### Produktkarte

- Keine Rahmen. Vorschau im Format 16:9 mit Radius `md`, darunter Name (16px, 500) und „€3.00“ (14px, `ink-mute`).
- Ruhezustand Standbild, beim Hover (Desktop) oder im Sichtbereich (Mobil) läuft das Video. Mobil immer nur eines, bei Datensparmodus oder langsamer Verbindung keines.
- Große Karte auf Kategorieseiten und unter „More scenes“ (höchstens 3 Spalten): Name links, Preis rechts in `ink`, darunter der Inhalt in Kurzform, z. B. „Video and still · up to 4K · Night / Day“. Die Startseite behält die kleine Karte.
- Hover: Name unterstrichen. Kein Schatten, keine Vergrößerung.

### Produktseite

Zwei Spalten ab 1024px, darunter gestapelt.

- **Links (7 von 12 Spalten):** Vorschau groß mit Radius `md`. Darunter links Umschalter Desktop / Quadrat als Pill-Gruppe, aktive Pill schwarz mit weißer Schrift, rechts „Pause animations“.
- **Rechts (5 von 12, beim Scrollen fixiert):** Kategorie klein in `ink-mute`, Titel 28px, Beschreibung in ein bis drei Absätzen, Preis, Primärbutton „Add to cart“, darunter der Paketinhalt und die Dateiliste.
- **Paket:** keine Auswahl. „What you get“ listet den aus den Dateien abgeleiteten Inhalt, eine Zeile pro Verwendung („Live wallpaper“, „Still wallpaper“, „Square version“) mit den Größen als kleine Rahmen-Etiketten, getrennt durch `line`. Darunter der Link „How to install“.
- **Dateiliste:** eingeklappt hinter „Show 6 files“, in JetBrains Mono, 13px, als Baum. Der Ordner heißt `wallpaper-pack/` (die interne ID bleibt `komplett`), hinter jeder Datei stehen Auflösung und Format in `ink-mute`:

```
wallpaper-pack/
├── aurora-1920x1080.mp4
├── aurora-2560x1440.mp4
└── …
```

Kennt das Konto die Szene schon (nur angemeldet mit bestätigter Adresse), steht über dem Kaufbutton und an der Warenkorbposition „You already own this.“ mit Link zu den Downloads. Unter den zwei Spalten folgen bis zu drei weitere Szenen („More scenes“).

### Warenkorb

- Liste der Positionen: kleines Vorschaubild, Szene, Paket, Preis rechts, „Remove“ als Text-Link.
- Rechts daneben (mobil darunter) eine Zusammenfassung auf `surface` mit Radius `md`: Summe, „incl. VAT“, Primärbutton „Checkout“.
- Leerer Warenkorb: kurzer Text und Sekundärbutton „Continue shopping“.

### Custom wallpaper (`/custom`)

Oben Titel und Einleitung, darunter über die Inhaltsbreite ein Bild mit Beispielmotiven (`components/custom-examples.tsx`), ab 700px quer, darunter hoch. Ab 1024px steht die Überschrift rechts daneben, damit der Anfang des Formulars auf dem Schirm bleibt. Darunter zwei Spalten ab 1024px, darunter gestapelt. Links Preis, „How it works“ als nummerierte Liste und „What we do not make“. Rechts das Formular auf `surface` mit Radius `md`, wie die Zusammenfassung im Warenkorb. Abgemeldet steht dort stattdessen „Sign in to order“. Fehler stehen unter ihrem Feld und gesammelt unter dem Knopf, der erste bekommt den Fokus. Links auf die Seite (Footer, Kategorieseiten) gibt es nur, wenn der Schalter an ist.

### Formulare (Login, Registrieren, Konto)

- Formular zentriert, maximal 400px breit.
- Label über dem Feld, 14px, Gewicht 500.
- Eingabefeld: Höhe 44px, Rahmen `line-control`, Radius `sm`. Fokus: Rahmen `ink`, 3px Ring in `line`.
- Fehler in `danger`, 14px, unter dem Absende-Knopf.
- Passwortfelder haben rechts im Feld einen 44px breiten Augen-Knopf („Show password“ / „Hide password“). Verborgen ist der Standard, beim Absenden wird wieder verborgen (`components/password-field.tsx`).
- Bestätigen der Adresse: Nach „Sign up“ (oder „Sign in“ mit unbestätigter Adresse) ersetzt der Schritt „Confirm your email“ das Formular samt Seitentitel (als eigene `h1`): ein Feld für den 6-stelligen Code, „Confirm“, „Resend code“ mit sichtbarer Wartezeit (höchstens 5 Codes je Adresse und Stunde, ohne dass die Seite das Erreichen verrät) und „Use a different address“. Die Überschrift bekommt den Fokus.
- Kontoeinstellungen: Felder in umrandeten Kästen über die ganze Inhaltsbreite, ausnahmsweise nicht auf 400px begrenzt. Ab 1280px Profil, E-Mail und Passwort nebeneinander, ab 768px zwei Spalten (Passwort über die volle Breite), darunter eine. Unten abgesetzt die „Danger zone“ als Kasten über die volle Breite mit „Delete account“ als Text-Button in `danger`.

### Konto

- Kopf auf allen Kontoseiten: „Signed in as …“, „Sign out“ und die Reiter „My wallpapers“, „Orders“, „Settings“. Der aktive Reiter in `ink` mit 2px Unterstrich.
- **My wallpapers:** eine Karte pro gekaufter Szene mit Vorschau, Name und den Downloads nach Verwendung und Größe (wie „What you get“), als Knöpfe von 44px Höhe. Gekaufte Varianten teilen sich eine Karte mit dem Pill-Umschalter. Meldungen als Text in der Karte.
- **Orders:** eine Zeile pro Bestellung (Datum, Szenen, Betrag, Status, Kurznummer), aufklappbar mit ganzer Bestellnummer, Positionen und „Request new links“.
- Leeres Konto: ein Satz und drei Szenen aus dem Shop.

### Chat der individuellen Aufträge

- Konto und Admin zeigen dieselbe Nachrichtenliste (`components/custom-messages.tsx`), älteste zuerst, ohne eigenen Scrollbereich.
- Eigene Nachrichten rechts auf `surface`, fremde links mit breiter schwarzer Kante. Autor und Zeit stehen als Text darüber, die Unterscheidung hängt nie nur an der Farbe.
- Text bleibt Text: Zeilenumbrüche ja, keine Links, kein HTML.
- Anhänge stehen unter dem Text als Raster mit zwei Spalten (mobil eine). Bilder und Videos liegen in einem Feld 16:9, ganz sichtbar statt beschnitten; ein Bild öffnet sich per Klick in einem neuen Tab, ein Video hat Bedienelemente und startet nie von selbst. Darunter stehen Dateiname in JetBrains Mono, Größe und „Download“, bei ZIP nur diese Zeile.
- Unter dem Textfeld ein Feld „Attach files“ mit Vorschau und „Remove“ je Datei, beim Senden ein Fortschrittsbalken. Der Knopf heißt „Send“. Ohne JavaScript fehlt das Dateifeld.
- Die offene Seite fragt alle 15 Sekunden nach, nur solange der Tab sichtbar ist. Neue Nachrichten werden Screenreadern angesagt.
- Kundenseite: Link zurück zu „Orders“, Überschrift, Chat und daneben (mobil darüber) die Beschreibung des Auftrags mit Preis und Zahlung. Nur ein erledigter, erstatteter oder strittiger Auftrag zeigt eine Zeile dazu.
- „Orders“ im Konto: Ein individueller Auftrag ist ein Eintrag wie jeder andere, mit Motiv, Bildschirm, Stand, Beschreibung und „Open the chat“. Er ist offen, solange er in Arbeit ist oder eine neue Nachricht hat, und trägt dann „New message“.
- Admin: derselbe Chat, daneben (ist der Platz neben der Seitenleiste schmaler als 768px, darüber) die Felder „Customer“, „What they want“ und „Order and payment“, als einziger Statusknopf „Mark as done“ oder „Reopen“.

### Anmeldeseiten

Formular links, rechts ab 1024px eine eigene Szene in Farbe über die volle Höhe (54 %). Das Formular beginnt nicht weiter links als die Inhaltsspalte. Darunter steht das Bild oben und das Formular direkt darunter, ohne Lücke: bis zu 45svh hoch (höchstens 88vw), aber nur so hoch, dass der Absende-Knopf bei 390 × 844 ohne Scrollen sichtbar bleibt, deshalb bei „Sign up“ und im Code-Schritt kürzer. Im Hochformat bleibt es mindestens 28svh hoch, auch wenn der Knopf dann auf kleinen Telefonen oder unter den Leisten des Browsers erst nach kurzem Scrollen kommt. Im Querformat schrumpft es bis auf 72px. „Sign in“ und die Passwortseiten zeigen Northern Lights (`aurora`), „Sign up“ zeigt Sakura (`sakura`); der Code-Schritt behält das Bild seiner Seite. Überall läuft die quadratische Vorschau, beschnitten, nie verzerrt; die Kartenversion (768 × 432) wäre auf Telefonen mit dreifacher Pixeldichte unscharf. Unter 1024px liegt der Ausschnitt mittig (52 %): Polarlicht über den Bergen, Baumkrone mit Torii, das Wasserzeichen liegt außerhalb. Ab 1024px ist das Bild 8 % höher als sein Feld, so fällt das Wasserzeichen am unteren Rand der Vorschau heraus. Unten links der Name der Szene als Link zur Produktseite, das Bild selbst ist Dekoration. Ist die Szene nicht live, die Datenbank nicht erreichbar oder die Dateien laden nicht, steht dort die ASCII-Stadt.

### Meldungen

Keine Pop-ups. Eine Meldung steht in 14px direkt beim Knopf oder Formular, das sie ausgelöst hat, und bleibt bis zur nächsten Aktion (`components/status-message.tsx`, `role="status"`). In den Formularen für Anmeldung und Passwort stehen Meldungen und Fehler direkt unter dem Absende-Knopf, über „Forgot password?“.

### Footer

Hintergrund `surface`, oben Linie `line`. Links Logo, rechts die Rechtslinks in 14px `ink-mute`.

## Hero (Startseite)

Die einzige Stelle, an der ASCII groß auftritt.

- Höhe etwa 70 % des Bildschirms, weißer Hintergrund.
- Ein `<canvas>` zeichnet ein Raster aus Zeichen der Rampe ` .:-=+*#%@` als langsames, fließendes Rauschfeld in `ink-faint` auf Weiß.
- In der Mitte der Shop-Name als großer ASCII-Schriftzug in `ink`, aus denselben Zeichen aufgebaut. Beim Laden rasten zufällige Zeichen innerhalb von 1 Sekunde in den Schriftzug ein.
- Maus: Im Umkreis von etwa 8 Zeichen um den Zeiger werden die Zeichen dichter und dunkler.
- Darunter eine Zeile in Inter, 20px, `ink-mute`: „Animated ASCII wallpapers for your desktop.“ Dann Primärbutton „Browse the shop“ und Sekundärbutton „New: Aurora“.
- Technik: höchstens 30 Bilder pro Sekunde, pausiert außerhalb des Sichtbereichs, berücksichtigt `devicePixelRatio`. Bei `prefers-reduced-motion` ein statischer Frame. Der Shop-Name steht zusätzlich als echtes `h1` im HTML (visuell verborgen), die Canvas hat `aria-hidden="true"`.

## Startseite unterhalb der Hero

Neu und Kategorien stehen ab 1024px nebeneinander (zwei gleiche Hälften, 64px Abstand), darunter untereinander, Neu zuerst. Fehlt einer der beiden, nimmt der andere die volle Breite.

1. **Neu:** die ersten vier Szenen als 2×2-Raster mit Produktkarten.
2. **Kategorien:** höchstens vier, als 2×2-Raster (alle stehen in der Navbar), eine Kachel pro Kategorie mit einer Szene als Hintergrund (Video wie bei den Produktkarten erst beim Hover, mobil im Sichtbereich), Radius `md`, Name in Weiß unten links auf einem dunklen Verlauf von unten.
3. **So funktioniert's:** drei Spalten mit Nummer, Titel und einem Satz: Szene wählen, Paket kaufen, sofort herunterladen.

## Bewegung

- Übergänge 150ms, ease-out, nur Farbe und Deckkraft.
- Keine Parallaxe, kein Skalieren.
- Bei `prefers-reduced-motion` keine Animationen, Videos zeigen nur das Standbild.

## Barrierefreiheit

- `ink` und `ink-mute` liegen auf `canvas` und `surface` über 4,5:1 (`ink-mute`: 5,33:1 und 4,98:1). `ink-faint` (2,52:1) nie für lesbaren Text, nur für deaktivierte Elemente und Dekoration. Der Rahmen eines Eingabefelds braucht 3:1, dafür gibt es `line-control`.
- Fokus immer sichtbar.
- Videos immer `muted`, `playsinline`, über ihrem Standbild.
- Alles, was sich endlos bewegt (Vorschauen, Hero, Bild auf den Login-Seiten), hält der Schalter „Pause animations“ an. Er steht einmal pro Seite, nicht auf jeder Karte, und die Wahl bleibt im Browser gespeichert (`localStorage`, Schlüssel `animations-paused`). Bei reduzierter Bewegung ist er ausgeblendet.
- Vorschaubilder heißen nach der Szene. Steht der Name direkt daneben (Karten), ist das Bild für Screenreader stumm.
- Menüs: Enter oder Leertaste öffnen, Pfeiltasten, Pos1 und Ende bewegen, Escape schließt und gibt den Fokus an den Knopf zurück.
- Erster Tab-Stopp jeder Seite ist „Skip to content“.
- Einzeln stehende Links und Knöpfe sind mindestens 24px hoch, Hauptaktionen 44px. Links im Fließtext sind ausgenommen.
- Knöpfe, die gerade arbeiten, bekommen `aria-disabled` statt `disabled`, damit der Fokus bleibt.

## Nicht tun

- Keine Farbe in der Oberfläche außer Schwarz, Grautönen und den Meldungsfarben.
- Keine Schatten, keine Verläufe außer dem Lesbarkeitsverlauf auf den Kategorie-Kacheln.
- Keine Stockfotos. Bilder sind ausschließlich die Szenen selbst.
