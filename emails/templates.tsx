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
import { Fragment, type ReactNode } from "react";
import type { LegalText } from "@/content/legal";
import type { Sale } from "@/lib/notify-rules";
import type { Seller } from "@/lib/seller";
import type { SignedLink } from "@/lib/types";
import { declarationText, receiptTime } from "../lib/withdrawal-rules.ts";
import { customOrderIdOf } from "../lib/custom-order-rules.ts";
import { discountText } from "../lib/discount-rules.ts";

const sans = "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const mono = "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace";

function Frame({
  title,
  preview = title,
  children,
}: {
  title: string;
  /** The line inboxes show after the subject. */
  preview?: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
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

const ignore = { color: "#6b6b6b", fontSize: "14px" };

const button = {
  backgroundColor: "#111111",
  color: "#ffffff",
  padding: "12px 24px",
  borderRadius: "6px",
  fontSize: "16px",
  fontWeight: 500,
  lineHeight: "20px",
};

export function CodeEmail({
  title,
  preview,
  code,
}: {
  title: string;
  preview: string;
  code: string;
}) {
  return (
    <Frame title={title} preview={preview}>
      <Text>Enter this code on the page where you signed up or signed in:</Text>
      <Text
        style={{
          fontFamily: mono,
          fontSize: "36px",
          fontWeight: 700,
          letterSpacing: "0.2em",
          lineHeight: "1.25",
          backgroundColor: "#f7f7f7",
          borderRadius: "6px",
          padding: "16px",
          textAlign: "center",
        }}
      >
        {code}
      </Text>
      <Text>The code is valid for 10 minutes.</Text>
      <Text style={ignore}>
        If you did not request this, you can ignore this email.
      </Text>
    </Frame>
  );
}

export function AuthEmail({
  title,
  preview,
  url,
}: {
  title: string;
  preview: string;
  url: string;
}) {
  return (
    <Frame title={title} preview={preview}>
      <Button href={url} style={button}>
        {title}
      </Button>
      <Text style={{ color: "#6b6b6b", fontSize: "14px" }}>
        If you did not request this, you can ignore this email.
      </Text>
    </Frame>
  );
}

/** Something waits in the chat of a custom order. Holds nothing of it. */
export function CustomNewsEmail({ url }: { url: string }) {
  return (
    <Frame title="News about your custom wallpaper">
      <Text>There is something new for you in the chat of your order.</Text>
      <Button href={url} style={button}>
        Open the chat
      </Button>
      <Text style={ignore}>
        You get no further email about this order until you have opened it.
      </Text>
    </Frame>
  );
}

/** The stored order, as far as the mail shows it. */
export type OrderSummary = {
  id: string;
  createdAt: Date;
  consentAt: Date;
  consentText: string | null;
  currency: string;
  total: number;
  refundedAmount: number;
  discount?: number | null;
  codeDiscount?: number | null;
  discountCode?: string | null;
  discountPercent?: number | null;
  items: { scene: string; name: string | null; price: number }[];
};

/**
 * Has to be passed to `render` for the text version of the order mail: keeps
 * label and amount of a row apart, which a layout table would run together.
 */
export const textOptions = {
  selectors: [{ selector: "table.row", format: "dataTable" }],
};

const dateTime = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Europe/Berlin",
  timeZoneName: "short",
});

const expiry = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const link = { color: "#111111", textDecoration: "underline" };

/** A label on the left and its amount on the right, also at 320 px. */
function Row({
  label,
  amount,
  strong,
}: {
  label: string;
  amount: string;
  strong?: boolean;
}) {
  const cell = {
    color: "#111111",
    fontWeight: strong ? 700 : 400,
    padding: "4px 0",
    verticalAlign: "top",
  };
  return (
    <table
      className="row"
      role="presentation"
      width="100%"
      cellPadding="0"
      cellSpacing="0"
      border={0}
    >
      <tbody>
        <tr>
          <td
            style={{
              ...cell,
              paddingRight: "12px",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {label}
          </td>
          <td align="right" style={{ ...cell, whiteSpace: "nowrap" }}>
            {amount}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

// Everything here has to come out the same when the first mail is retried
// with its idempotency key: only what the order holds, never the catalogue,
// and nothing that changes after the purchase. Refunds do, so only the later
// mails, which have no key, name them.
export function OrderEmail({
  order,
  links,
  renewed,
  renewUrl,
  installUrl,
  supportEmail,
  seller,
  taxNote,
  legal = [],
}: {
  order: OrderSummary;
  links: SignedLink[];
  renewed: boolean;
  renewUrl: string;
  installUrl: string;
  supportEmail?: string;
  seller?: Seller;
  taxNote?: string;
  /** Approved texts to repeat in full, only for the first confirmation. */
  legal?: { title: string; text: LegalText }[];
}) {
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: order.currency.toUpperCase(),
  });
  const amount = (cents: number) => money.format(cents / 100);
  const discount = discountText(order);
  const custom = order.items.some(({ scene }) => customOrderIdOf(scene));
  const paidTitle = order.total ? "Your order is paid" : "Your order is complete";
  return (
    <Frame title={renewed ? "Your new download links" : paidTitle}>
      <Text>
        Order number {order.id}
        <br />
        Order date {dateTime.format(order.createdAt)}
      </Text>
      <Text>
        Your files are available to download until{" "}
        {expiry.format(links[0].expiresAt)} (Berlin time).
      </Text>
      {order.items.map(({ scene, name, price }) => (
        <div
          key={scene}
          style={{ borderTop: "1px solid #e5e5e5", padding: "8px 0" }}
        >
          <Row label={name ?? scene} amount={amount(price)} strong />
          <ul style={{ margin: "4px 0", paddingLeft: "20px" }}>
            {links
              .filter(({ file }) => file.startsWith(`${scene}/`))
              .map(({ file, url }) => (
                <li key={file} style={{ padding: "2px 0" }}>
                  <Link
                    href={url}
                    style={{
                      ...link,
                      fontFamily: mono,
                      fontSize: "13px",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}
                  >
                    {file.split("/").at(-1)}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
      <Hr style={{ borderColor: "#111111" }} />
      {discount && (
        <Row
          label={`${discount}, already included`}
          amount={amount(order.discount!)}
        />
      )}
      <Row label="Order total" amount={amount(order.total)} strong />
      {renewed && order.refundedAmount > 0 && (
        <Row label="Refunded so far" amount={amount(order.refundedAmount)} />
      )}
      {taxNote && <Text>{taxNote}</Text>}
      {order.consentText ? (
        <>
          <Text>
            On {dateTime.format(order.consentAt)} you agreed to the following{" "}
            {custom ? "with your order" : "in the cart"}:
          </Text>
          <Text
            style={{ borderLeft: "3px solid #e5e5e5", paddingLeft: "12px" }}
          >
            “{order.consentText}”
          </Text>
        </>
      ) : (
        <Text>
          On {dateTime.format(order.consentAt)} you agreed to immediate delivery
          and confirmed that your right of withdrawal expires once delivery
          begins.
        </Text>
      )}
      <Text>
        Not sure how to use the files? Read{" "}
        <Link href={installUrl} style={link}>
          how to install your wallpapers
        </Link>
        .
      </Text>
      <Text>
        With your order number and purchase email you can{" "}
        <Link href={renewUrl} style={link}>
          request new links
        </Link>
        .
      </Text>
      {supportEmail && (
        <Text>
          Questions about your order? Write to{" "}
          <Link href={`mailto:${supportEmail}`} style={link}>
            {supportEmail}
          </Link>
          .
        </Text>
      )}
      <SellerAndLegal seller={seller} legal={legal} />
    </Frame>
  );
}

/** The seller and, in a first confirmation, the texts of the contract. */
function SellerAndLegal({
  seller,
  legal,
}: {
  seller?: Seller;
  legal: { title: string; text: LegalText }[];
}) {
  return (
    <>
      {seller && (
        <Text>
          <strong>Seller</strong>
          {[seller.name, ...seller.address, ...seller.contact].map(
            (line, index) => (
              <Fragment key={index}>
                <br />
                {line}
              </Fragment>
            ),
          )}
        </Text>
      )}
      {legal.map(({ title, text }) => (
        <Fragment key={title}>
          <Hr style={{ borderColor: "#e5e5e5" }} />
          <Text>
            <strong>{title}</strong>
            <br />
            Version {text.version}
          </Text>
          {text.sections.map(({ heading, paragraphs }, index) => (
            <Fragment key={index}>
              {heading && (
                <Text>
                  <strong>{heading}</strong>
                </Text>
              )}
              {paragraphs.map((line, at) => (
                <Text key={at}>{line}</Text>
              ))}
            </Fragment>
          ))}
        </Fragment>
      ))}
    </>
  );
}

/** The confirmation of a paid custom order, before there are any files. */
export function CustomOrderEmail({
  order,
  url,
  chat,
  supportEmail,
  seller,
  taxNote,
  legal = [],
}: {
  order: {
    id: string;
    createdAt: Date;
    consentAt: Date;
    consentText: string | null;
    currency: string;
    total: number;
  };
  url: string;
  /** False if `url` is the order list, because no chat could be opened. */
  chat: boolean;
  supportEmail?: string;
  seller?: Seller;
  taxNote?: string;
  legal?: { title: string; text: LegalText }[];
}) {
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: order.currency.toUpperCase(),
  }).format(order.total / 100);
  return (
    <Frame title="Your order is paid">
      <Text>
        Order number {order.id}
        <br />
        Order date {dateTime.format(order.createdAt)}
      </Text>
      <Row label="Custom wallpaper" amount={amount} strong />
      <Hr style={{ borderColor: "#111111" }} />
      <Row label="Order total" amount={amount} strong />
      {taxNote && <Text>{taxNote}</Text>}
      <Text>
        There is nothing to download yet. We make your wallpaper first
        {chat
          ? ": talk to us and see previews on the page of your order."
          : " and will get in touch with you."}
      </Text>
      <Button href={url} style={button}>
        {chat ? "Open your custom order" : "Open your orders"}
      </Button>
      {order.consentText && (
        <>
          <Text>
            On {dateTime.format(order.consentAt)} you agreed to the following
            with your order:
          </Text>
          <Text
            style={{ borderLeft: "3px solid #e5e5e5", paddingLeft: "12px" }}
          >
            “{order.consentText}”
          </Text>
        </>
      )}
      {supportEmail && (
        <Text>
          Questions about your order? Write to{" "}
          <Link href={`mailto:${supportEmail}`} style={link}>
            {supportEmail}
          </Link>
          .
        </Text>
      )}
      <SellerAndLegal seller={seller} legal={legal} />
    </Frame>
  );
}

// The text of a retry has to come out the same, see the idempotency key.
export function WithdrawalEmail({
  withdrawal,
  supportEmail,
}: {
  withdrawal: {
    createdAt: Date;
    name: string;
    email: string;
    orderNumber: string;
    items: string;
  };
  supportEmail?: string;
}) {
  const { createdAt, name, email, orderNumber, items } = withdrawal;
  return (
    <Frame title="We received your withdrawal declaration">
      <Text>Received on {receiptTime(createdAt)}.</Text>
      <Text style={{ borderLeft: "3px solid #e5e5e5", paddingLeft: "12px" }}>
        {declarationText(orderNumber)}
      </Text>
      <Text>Name: {name}</Text>
      <Text>Order number: {orderNumber}</Text>
      {items && <Text>Only these items: {items}</Text>}
      <Text>Email for this confirmation: {email}</Text>
      <Text>
        This confirms that the declaration arrived. It does not say whether a
        right of withdrawal applies.
      </Text>
      {supportEmail && (
        <Text>
          Questions? Write to{" "}
          <Link href={`mailto:${supportEmail}`} style={link}>
            {supportEmail}
          </Link>
          .
        </Text>
      )}
      <Text style={{ color: "#6b6b6b", fontSize: "14px" }}>
        If you did not send this, you can ignore this email.
      </Text>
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

/** The mail to the operator about one sale, made to be read on a phone. */
export function NewOrderEmail({
  preview,
  sale,
  url,
}: {
  preview: string;
  sale: Sale;
  url?: string;
}) {
  return (
    <Frame title={sale.title} preview={preview}>
      {sale.test && <Text>Paid in Stripe test mode: no real money.</Text>}
      {sale.items.map(({ name, pack, amount }, index) => (
        <div
          key={index}
          style={{ borderTop: "1px solid #e5e5e5", padding: "8px 0" }}
        >
          <Row label={name} amount={amount} strong />
          <Text style={{ ...ignore, margin: 0 }}>{pack}</Text>
        </div>
      ))}
      <Hr style={{ borderColor: "#111111" }} />
      {sale.discount && (
        <Row
          label={`${sale.discount.label}, already included`}
          amount={sale.discount.amount}
        />
      )}
      <Row label="Total paid" amount={sale.total} strong />
      <Text>
        Order {sale.reference}
        <br />
        {sale.time}
      </Text>
      {url && (
        <Button href={url} style={button}>
          Open order in admin
        </Button>
      )}
    </Frame>
  );
}
