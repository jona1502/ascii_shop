// The one place for ports and invented settings of the browser tests. Nothing
// here is a secret: every service is a local stand-in or a throwaway database.
import { resolve } from "node:path";

export const ports = {
  app: 3160,
  stripe: 3161,
  resend: 3162,
  r2: 3163,
  control: 3164,
  database: 55460,
};

export const baseURL = `http://127.0.0.1:${ports.app}`;
export const controlURL = `http://127.0.0.1:${ports.control}`;

export const databaseURL =
  process.env.E2E_DATABASE_URL ??
  `postgresql://shop:shop@127.0.0.1:${ports.database}/shop`;

/** Outgoing requests nobody expected, one per line. Must stay empty. */
// The server under test runs in another directory, so it gets the path handed in.
export const violationsFile =
  process.env.E2E_VIOLATIONS ?? resolve("test-results/violations.log");

export const webhookSecret = "whsec_e2e_invented";

export const r2 = {
  account: "e2eaccount",
  bucket: "e2e-private",
};

/** The hosts the SDKs really use. R2 puts the bucket in front of the account. */
export const hosts = {
  stripe: "api.stripe.com",
  resend: "api.resend.com",
  r2: `${r2.bucket}.${r2.account}.r2.cloudflarestorage.com`,
  checkout: "checkout.stripe.com",
};

// Every variable of .env.example is set, also the empty ones: a value from a
// developer's .env.local must never reach the server under test.
export const appEnv = {
  NODE_ENV: "production",
  HOSTNAME: "127.0.0.1",
  PORT: String(ports.app),
  DATABASE_URL: databaseURL,
  BETTER_AUTH_SECRET: "e2e-invented-auth-secret-0123456789abcdef",
  BETTER_AUTH_URL: baseURL,
  STRIPE_SECRET_KEY: "sk_test_e2e_invented",
  STRIPE_WEBHOOK_SECRET: webhookSecret,
  STRIPE_LIVE_MODE: "false",
  STRIPE_PAYMENT_METHODS: "",
  R2_ACCOUNT_ID: r2.account,
  R2_ACCESS_KEY_ID: "e2e-access-key",
  R2_SECRET_ACCESS_KEY: "e2e-invented-storage-key",
  R2_BUCKET_PRIVATE: r2.bucket,
  R2_BUCKET_PUBLIC: "e2e-public",
  R2_PUBLIC_URL: "",
  RESEND_API_KEY: "re_e2e_invented",
  EMAIL_FROM: "ASCII Shop <shop@example.test>",
  SELLER_NAME: "",
  SELLER_ADDRESS: "",
  SELLER_CONTACT: "",
  SELLER_TAX_NOTE: "",
  SHOP_TAX_MODE: "",
  ORDER_MAIL_LEGAL_TEXTS: "",
  ADMIN_EMAIL: "",
  OPERATOR_EMAIL: "operator@example.test",
  ADMIN_PASSWORD: "",
  NEXT_TELEMETRY_DISABLED: "1",
  CHECKPOINT_DISABLE: "1",
  E2E_VIOLATIONS: violationsFile,
};
