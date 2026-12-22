# Bestellbutton, Rechtstexte und Verkäuferangaben

Datum: 2026-12-22. Zu den Issues #36 und #37. Die Rechtstexte selbst folgen in #35.

## Heutiger Ablauf

1. Warenkorb: Positionen, Summe mit „incl. VAT“, Zustimmung zum sofortigen Lieferbeginn, Links zu AGB, Datenschutz und Widerruf, Button „Checkout“.
2. Bezahlseite von Stripe: Dort liegt der zahlungspflichtige Klick, auf einem Button von Stripe.

## Was auf dem Button steht

Der Shop setzt `submit_type: "pay"`. Das ist auch der Standard für Einmalzahlungen, ändert also nichts und hält die Beschriftung nur fest.

- Die [API-Referenz](https://docs.stripe.com/api/checkout/sessions/create) sagt zu `pay`: Der Button trägt die Beschriftung „Pay“.
- Die [deutsche Anleitung](https://docs.stripe.com/payments/checkout/custom-components) nennt ihn „Bezahlen“. Sie belegt nicht den genauen Wortlaut auf der Seite, auch nicht mit oder ohne Betrag. Den lässt nur ein Test-Checkout sehen.
- Für die übrigen Sprachen ist der Wortlaut nicht belegt. `locale` bleibt ungesetzt, Stripe wählt also die Sprache des Browsers. Die Liste der möglichen Sprachen steht in der API-Referenz.

## Was sich einstellen lässt

| Einstellung | Wirkung | Entscheidung |
|---|---|---|
| `submit_type` | Wählt nur zwischen vorgegebenen Beschriftungen: `pay`, `book`, `donate`, `subscribe` (Standard `auto`). Ein eigener Wortlaut wie „zahlungspflichtig bestellen“ ist nicht möglich | `pay` |
| `locale` | Legt die Sprache der ganzen Bezahlseite fest, zum Beispiel `de` oder `en`. Ändert nicht, welche Art Beschriftung gezeigt wird | nicht gesetzt |
| `custom_text.submit` | Eigener Text neben dem Button, bis 1200 Zeichen. Die Beschriftung bleibt | nicht gesetzt, der Wortlaut wäre ein Rechtstext |
| `consent_collection.terms_of_service` mit `custom_text.terms_of_service_acceptance` | Kästchen für die AGB auf der Stripe-Seite. Braucht die AGB-Adresse in den Stripe-Einstellungen und kann laut Anleitung Apple Pay und Google Pay verschieben oder in manchen Browsern ausblenden | nicht gesetzt |

## Umgesetzt

- **Verkäuferangaben aus der Umgebung** (`SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_CONTACT`, `SELLER_TAX_NOTE`), nicht aus dem Admin: wie `SUPPORT_EMAIL` und die Zahlungsarten. Der Admin hat noch keine zweite Anmeldestufe, und eine übernommene Sitzung soll nicht ändern können, als wer der Shop auftritt. Nachteil: Ändern braucht einen Neustart des Containers.
- **Rechtstexte an einer Stelle** (`content/legal.ts`): Die Seiten `/terms` und `/withdrawal` und die Mail lesen dieselbe Quelle. Die Platzhalter stehen in den Seiten, nicht in der Quelle, und können so nicht verschickt werden.
- **Anhängen an die Mail ist aus**, bis `ORDER_MAIL_LEGAL_TEXTS=true` gesetzt ist und beide Texte vorhanden sind.

## Grenzen

- Angehängt wird nur an die erste Bestellbestätigung, mit dem Stand beim Versand. Spätere Mails mit neuen Links enthalten die Texte nicht.
- Die Bestellung speichert den Wortlaut der Zustimmung, aber keine Version der AGB. Welche Fassung galt, zeigen die Mail und die Versionsgeschichte des Repositorys.
- Wird eine fehlgeschlagene erste Mail erst nach einer Änderung der Angaben oder Texte wiederholt, kann Resend sie innerhalb von 24 Stunden wegen des gleichen Idempotency-Keys ablehnen, falls der erste Versuch dort doch angekommen war.
- Sehr lange Texte kürzt Gmail ab rund 102 kB ein. Vor dem Einschalten eine Testbestellung ansehen.
