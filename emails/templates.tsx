import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Heading,
  Html,
  Link,
  Preview,
  Text,
} from "react-email";
import type { ReactNode } from "react";
import type { SignedLink } from "@/lib/types";

const sans = "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const mono = "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace";

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Html lang="de">
      <Head />
      <Preview>{title}</Preview>
      <Body
        style={{
          backgroundColor: "#ffffff",
          color: "#111111",
          fontFamily: sans,
          fontSize: "16px",
          lineHeight: "1.5",
          padding: "24px",
        }}
      >
        <Container style={{ maxWidth: "640px" }}>
          <Text
            style={{
              color: "#111111",
              fontSize: "16px",
              fontWeight: 700,
              fontFamily: mono,
            }}
          >
            ascii_shop
          </Text>
          <Hr style={{ borderColor: "#e5e5e5" }} />
          <Heading
            style={{
              fontSize: "28px",
              fontWeight: 600,
              letterSpacing: "-0.02em",
              lineHeight: "1.25",
            }}
          >
            {title}
          </Heading>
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
          backgroundColor: "#111111",
          color: "#ffffff",
          padding: "12px 24px",
          borderRadius: "6px",
          fontSize: "16px",
          fontWeight: 500,
          lineHeight: "20px",
        }}
      >
        {title}
      </Button>
      <Text style={{ color: "#6b6b6b", fontSize: "14px" }}>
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
      <ul
        style={{
          margin: "16px 0",
          padding: "16px 16px 16px 32px",
          borderRadius: "10px",
          backgroundColor: "#f7f7f7",
        }}
      >
        {links.map(({ file, url }) => (
          <li key={file}>
            <Link
              href={url}
              style={{
                color: "#111111",
                fontFamily: mono,
                fontSize: "13px",
                textDecoration: "underline",
                overflowWrap: "anywhere",
              }}
            >
              {file.split("/").at(-1)}
            </Link>
          </li>
        ))}
      </ul>
      <Text>
        Mit Bestellnummer und Kauf-E-Mail kannst du{" "}
        <Link
          href={renewUrl}
          style={{ color: "#111111", textDecoration: "underline" }}
        >
          neue Links anfordern
        </Link>
        .
      </Text>
    </Frame>
  );
}
