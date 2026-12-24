import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import Stripe from "stripe";
import pkg from "../package.json";
import {
  assessBackup,
  backupConfig,
  type BackupAssessment,
} from "@/lib/backup-rules";
import { readBackupStatus } from "@/lib/backup-status";
import { readCleanupStatus } from "@/lib/cleanup-daily";
import { cleanupConfig } from "@/lib/cleanup-rules";
import { assessCleanup, type CleanupAssessment } from "@/lib/cleanup-schedule";
import { prisma } from "@/lib/db";
import { settingsFellBack } from "@/lib/settings";
import {
  missingVars,
  runCheck,
  stripeKeyMode,
  type CheckResult,
} from "@/lib/health-rules";
import { paymentMethodStatus } from "@/lib/payment-methods";
import {
  paymentStatus,
  refusedEventQuery,
  revenueWhere,
  shopStripe,
} from "@/lib/stripe-mode";
import { sellerStatus } from "@/lib/seller";
import { taxStatus } from "@/lib/tax-mode";
import { legalTexts } from "@/content/legal";
import { mailTextsStatus } from "@/lib/legal-rules";

const TIMEOUT_MS = 3000;

export type Health = {
  database: CheckResult;
  payments: ReturnType<typeof paymentStatus>;
  methods: ReturnType<typeof paymentMethodStatus>;
  /** An event of the past week refused for the shop's mode, live ones first. */
  refused: { type: string; livemode: boolean; receivedAt: Date } | null;
  stripe: CheckResult;
  r2: CheckResult;
  resend: CheckResult;
  webhook: {
    receivedAt: Date | null;
    processedAt: Date | null;
    type: string | null;
    error: boolean;
  };
  settingsFallback: boolean;
  seller: ReturnType<typeof sellerStatus>;
  tax: ReturnType<typeof taxStatus>;
  legalMail: ReturnType<typeof mailTextsStatus>;
  backup: BackupAssessment;
  cleanup: CleanupAssessment;
  app: { version: string; commit: string };
};

async function checkDatabase() {
  await prisma.$queryRaw`SELECT 1`;
  return "Query succeeded";
}

async function checkStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  const mode = stripeKeyMode(key);
  if (mode === "missing") throw new Error("missing");
  if (mode === "invalid") throw new Error("invalid");
  const stripe = new Stripe(key!, { timeout: TIMEOUT_MS, maxNetworkRetries: 0 });
  await stripe.balance.retrieve();
  return mode === "live"
    ? "Live mode, balance request succeeded"
    : "Test mode, balance request succeeded";
}

async function checkR2(signal: AbortSignal) {
  const {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_PRIVATE,
  } = process.env;
  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID!,
      secretAccessKey: R2_SECRET_ACCESS_KEY!,
    },
    maxAttempts: 1,
  });
  try {
    await s3.send(new HeadBucketCommand({ Bucket: R2_BUCKET_PRIVATE }), {
      abortSignal: signal,
    });
  } finally {
    s3.destroy();
  }
  return "Private bucket reachable";
}

/** Config problems get a clear message; provider errors never reach the page. */
async function configured(
  check: () => Promise<string>,
  missing: string[],
  timeoutMs = TIMEOUT_MS,
): Promise<CheckResult> {
  if (missing.length)
    return {
      status: "error",
      detail: `Not configured (missing ${missing.join(", ")})`,
      ms: 0,
    };
  return runCheck(check, timeoutMs);
}

async function loadWebhook(): Promise<Health["webhook"]> {
  const empty = { receivedAt: null, processedAt: null, type: null };
  let found: Health["webhook"] | undefined;
  const result = await runCheck(async () => {
    const event = await prisma.stripeEvent.findFirst({
      orderBy: { createdAt: "desc" },
    });
    found = {
      receivedAt: event?.createdAt ?? null,
      processedAt: event?.processedAt ?? null,
      type: event?.type ?? null,
      error: false,
    };
    return "ok";
  }, TIMEOUT_MS);
  return result.status === "ok" && found ? found : { ...empty, error: true };
}

async function loadBackup(): Promise<BackupAssessment> {
  let found: BackupAssessment | undefined;
  await runCheck(async () => {
    const status = await readBackupStatus(prisma);
    found = assessBackup(backupConfig(process.env), status, new Date());
    return "ok";
  }, TIMEOUT_MS);
  return found ?? { level: "failed", detail: "Could not read the status" };
}

async function loadCleanup(): Promise<CleanupAssessment> {
  let found: CleanupAssessment | undefined;
  await runCheck(async () => {
    const status = await readCleanupStatus(prisma);
    found = assessCleanup(cleanupConfig(process.env), status, new Date());
    return "ok";
  }, TIMEOUT_MS);
  return found ?? { level: "failed", detail: "Could not read the status" };
}

async function loadRefused(): Promise<Health["refused"]> {
  let found: Health["refused"] = null;
  // A failed read shows in the database and webhook rows already.
  await runCheck(async () => {
    const event = await prisma.stripeEvent.findFirst(refusedEventQuery());
    if (event)
      found = {
        type: event.type,
        livemode: event.refusedLivemode!,
        receivedAt: event.createdAt,
      };
    return "ok";
  }, TIMEOUT_MS);
  return found;
}

async function loadMethods(): Promise<Health["methods"]> {
  // A failed read shows in the database row already.
  let pending = { count: 0, oldest: null as Date | null };
  await runCheck(async () => {
    const found = await prisma.order.aggregate({
      where: {
        status: "PENDING",
        paymentFailedAt: null,
        ...revenueWhere(process.env),
      },
      _count: true,
      _min: { createdAt: true },
    });
    pending = { count: found._count, oldest: found._min.createdAt };
    return "ok";
  }, TIMEOUT_MS);
  return paymentMethodStatus(process.env, pending);
}

export async function loadHealth(): Promise<Health> {
  const env = process.env;
  const stripeMode = stripeKeyMode(env.STRIPE_SECRET_KEY);
  // A refused live key is not used for a balance request either.
  const refusedLiveKey =
    stripeMode === "live" && shopStripe(env).mode === null;
  const controller = new AbortController();
  const [
    database,
    stripe,
    r2,
    resend,
    webhook,
    backup,
    refused,
    methods,
    cleanup,
  ] =
    await Promise.all([
    runCheck(checkDatabase, TIMEOUT_MS),
    refusedLiveKey
      ? Promise.resolve<CheckResult>({
          status: "error",
          detail: "Not checked: the live key is refused, see Payments",
          ms: 0,
        })
      : stripeMode === "missing" || stripeMode === "invalid"
      ? Promise.resolve<CheckResult>({
          status: "error",
          detail:
            stripeMode === "missing"
              ? "Not configured (missing STRIPE_SECRET_KEY)"
              : "STRIPE_SECRET_KEY has an unexpected format",
          ms: 0,
        })
      : runCheck(checkStripe, TIMEOUT_MS),
    configured(
      () => checkR2(controller.signal),
      missingVars(env, [
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET_PRIVATE",
      ]),
    ),
    configured(
      async () => "API key present, no test mail sent",
      missingVars(env, ["RESEND_API_KEY", "EMAIL_FROM"]),
    ),
    loadWebhook(),
    loadBackup(),
    loadRefused(),
    loadMethods(),
    loadCleanup(),
  ]);
  controller.abort();
  return {
    database,
    payments: paymentStatus(env),
    methods,
    refused,
    stripe,
    r2,
    resend,
    webhook,
    settingsFallback: settingsFellBack(),
    seller: sellerStatus(env),
    tax: taxStatus(env),
    legalMail: mailTextsStatus(env, legalTexts),
    backup,
    cleanup,
    app: {
      version: (pkg as { version?: string }).version ?? "unversioned",
      commit: (env.GIT_SHA ?? env.SOURCE_COMMIT ?? "").slice(0, 12) || "unknown",
    },
  };
}
