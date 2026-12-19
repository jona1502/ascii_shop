import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Text,
} from "react-email";
import type { ReactNode } from "react";
import type { SignedLink } from "@/lib/types";

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Html lang="de">
      <Head />
      <Preview>{title}</Preview>
      <Body
        style={{
          backgroundColor: "#0f172a",
          color: "#f8fafc",
          fontFamily: "monospace",
          padding: "24px",
        }}
      >
        <Container>
          <Text style={{ color: "#67e8f9" }}>ASCII SHOP</Text>
          <Heading>{title}</Heading>
          {children}
        </Container>
      </Body>
    </Html>
  );
}

export function AuthEmail({ title, url }: { title: string; url: string }) {
  return (
    <Frame title={title}>
      <Button
        href={url}
        style={{
          backgroundColor: "#67e8f9",
          color: "#0f172a",
          padding: "12px 20px",
        }}
      >
        {title}
      </Button>
      <Text>
        Falls du diese Aktion nicht angefordert hast, kannst du diese E-Mail
        ignorieren.
      </Text>
    </Frame>
  );
}

export function OrderEmail({
  orderId,
  links,
  renewed,
  renewUrl,
}: {
  orderId: string;
  links: SignedLink[];
  renewed: boolean;
  renewUrl: string;
}) {
  const date = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  });
  return (
    <Frame
      title={
        renewed ? "Deine neuen Download-Links" : "Deine Bestellung ist bezahlt"
      }
    >
      <Text>Bestellnummer {orderId}</Text>
      {!renewed && (
        <Text>
          Du hast der sofortigen Lieferung zugestimmt und bestätigt, dass dein
          Widerrufsrecht mit Beginn der Lieferung erlischt.
        </Text>
      )}
      <Text>
        Deine Dateien stehen bis {date.format(links[0].expiresAt)} Uhr (Berlin)
        zum Download bereit.
      </Text>
      <ul>
        {links.map(({ file, url }) => (
          <li key={file}>
            <Link href={url} style={{ color: "#67e8f9" }}>
              {file.split("/").at(-1)}
            </Link>
          </li>
        ))}
      </ul>
      <Text>
        Mit Bestellnummer und Kauf-E-Mail kannst du{" "}
        <Link href={renewUrl} style={{ color: "#67e8f9" }}>
          neue Links anfordern
        </Link>
        .
      </Text>
    </Frame>
  );
}
