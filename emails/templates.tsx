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
    <Html lang="en">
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
        If you did not request this, you can ignore this email.
      </Text>
    </Frame>
  );
}

export function OrderEmail({
  orderId,
  links,
  renewed,
  renewUrl,
  installUrl,
  supportEmail,
}: {
  orderId: string;
  links: SignedLink[];
  renewed: boolean;
  renewUrl: string;
  installUrl: string;
  supportEmail?: string;
}) {
  const date = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  });
  return (
    <Frame title={renewed ? "Your new download links" : "Your order is paid"}>
      <Text>Order number {orderId}</Text>
      {!renewed && (
        <Text>
          You agreed to immediate delivery and confirmed that your right of
          withdrawal expires once delivery begins.
        </Text>
      )}
      <Text>
        Your files are available to download until{" "}
        {date.format(links[0].expiresAt)} (Berlin time).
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
        Not sure how to use the files? Read{" "}
        <Link
          href={installUrl}
          style={{ color: "#111111", textDecoration: "underline" }}
        >
          how to install your wallpapers
        </Link>
        .
      </Text>
      <Text>
        With your order number and purchase email you can{" "}
        <Link
          href={renewUrl}
          style={{ color: "#111111", textDecoration: "underline" }}
        >
          request new links
        </Link>
        .
      </Text>
      {supportEmail && (
        <Text>
          Questions about your order? Write to{" "}
          <Link
            href={`mailto:${supportEmail}`}
            style={{ color: "#111111", textDecoration: "underline" }}
          >
            {supportEmail}
          </Link>
          .
        </Text>
      )}
    </Frame>
  );
}

export function OperatorEmail({
  title,
  lines,
  url,
}: {
  title: string;
  lines: string[];
  url?: string;
}) {
  return (
    <Frame title={title}>
      {lines.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {url && <Link href={url}>Open in the admin</Link>}
    </Frame>
  );
}
