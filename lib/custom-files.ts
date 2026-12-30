// Server only: the files of a custom order chat in the private bucket. Every
// object that belongs to no attachment is noted as `PendingFile`, so that the
// daily cleanup finds what was never sent or could not be deleted. Callers
// check the origin and who is signed in.
import { randomUUID } from "node:crypto";
import {
  imageMaxBytes,
  isFileType,
  fileExtensions,
  selectionError,
  sniffLength,
  sniffType,
  videoMaxBytes,
  type Author,
} from "@/lib/custom-file-rules";
import { sendMessage, type SendInput, type SendResult } from "@/lib/custom-chat";
import { reencode } from "@/lib/custom-image";
import { withinCustomLimit, type NewAttachment } from "@/lib/custom-order";
import {
  attachmentLimits,
  attachmentPrefix,
  checkMessage,
  lockedOrderStatuses,
} from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import {
  deleteObject,
  getObject,
  headObject,
  presignUpload,
  putObject,
  type ObjectState,
} from "@/lib/r2-admin";

/** Everything that reaches outside, replaced by the tests. */
export type FileDeps = {
  db: typeof prisma;
  /** Counts one uploaded file of a customer. */
  withinUploadLimit: (userId: string) => Promise<boolean>;
  put: (key: string, data: Uint8Array, type: string) => Promise<boolean>;
  remove: (key: string) => Promise<boolean>;
  head: (key: string) => Promise<ObjectState>;
  /** The first bytes of an object, null if it cannot be read. */
  start: (key: string, length: number) => Promise<Uint8Array | null>;
  presign: (key: string, type: string, size: number) => Promise<string | null>;
  send: (input: SendInput) => Promise<SendResult>;
};

async function readStart(key: string, length: number) {
  const object = await getObject(
    key,
    `bytes=0-${length - 1}`,
    AbortSignal.timeout(8000),
  );
  if (!object) return null;
  const bytes = await new Response(object.body).arrayBuffer();
  return new Uint8Array(bytes);
}

function defaultDeps(): FileDeps {
  return {
    db: prisma,
    withinUploadLimit: (userId) => withinCustomLimit("upload", userId),
    put: putObject,
    remove: deleteObject,
    head: headObject,
    start: readStart,
    presign: presignUpload,
    send: (input) => sendMessage(input),
  };
}

const logFailure = (message: string, error: unknown) =>
  console.error(`[custom] ${message}`, {
    error: error instanceof Error ? error.message : "Unknown error",
  });

/**
 * Deletes objects that no attachment needs. Never throws: what fails stays
 * noted and the daily cleanup tries again.
 */
export async function discardFiles(
  keys: readonly string[],
  deps: Pick<FileDeps, "db" | "remove"> = defaultDeps(),
) {
  const result = { deleted: 0, failed: 0 };
  for (const key of keys)
    try {
      // A send may have failed after its commit: then the file stays.
      const attached = await deps.db.customAttachment.count({
        where: { key },
      });
      if (!attached && !(await deps.remove(key))) {
        result.failed++;
        continue;
      }
      await deps.db.pendingFile.deleteMany({ where: { key } });
      if (!attached) result.deleted++;
    } catch (error) {
      logFailure("file not deleted", error);
      result.failed++;
    }
  return result;
}

const DAY = 24 * 60 * 60 * 1000;
/** An upload older than this is not attached any more, so no sweep runs into it. */
const attachableMs = DAY / 2;

/** The daily cleanup: files never sent and deletions that failed. */
export async function sweepFiles(
  now: Date,
  deps: Pick<FileDeps, "db" | "remove"> = defaultDeps(),
) {
  const due = await deps.db.pendingFile.findMany({
    where: { createdAt: { lt: new Date(now.getTime() - DAY) } },
    orderBy: { createdAt: "asc" },
    take: 1000,
  });
  return discardFiles(
    due.map((file) => file.key),
    deps,
  );
}

const refused = { ok: false, error: "This order takes no messages." } as const;
const storageFailed = {
  ok: false,
  error: "Your files could not be stored. Please try again.",
} as const;

export type Picture = { size: number; bytes: () => Promise<Uint8Array> };

export type FilesInput = {
  customOrderId: string;
  author: Author;
  /** Required for the customer. */
  userId?: string;
  body: unknown;
  pictures?: Picture[];
  /** Names from `presignVideo`, only of the shop. */
  videos?: string[];
};

/** Null unless the author may write to the order at all. */
async function writable(
  { customOrderId, author, userId }: FilesInput,
  db: FileDeps["db"],
) {
  const customer = author === "CUSTOMER";
  // An undefined value would drop the condition.
  if (!customOrderId || (customer && !userId)) return null;
  const order = await db.customOrder.findFirst({
    where: { id: customOrderId, ...(customer && { userId }) },
    select: {
      status: true,
      description: true,
      order: { select: { status: true } },
    },
  });
  // Without a description it was erased with its account.
  if (!order || order.status === "DRAFT" || order.description === "")
    return null;
  const locked = lockedOrderStatuses.some((s) => s === order.order?.status);
  return customer && locked ? null : order;
}

type Prepared = NewAttachment & { data?: Uint8Array };

/** The stored video of an earlier `presignVideo`, if it is what it should be. */
async function checkVideo(
  customOrderId: string,
  name: string,
  deps: FileDeps,
): Promise<NewAttachment | null> {
  if (!/^[0-9a-f-]{36}\.mp4$/.test(name)) return null;
  const key = attachmentPrefix(customOrderId) + name;
  const noted = await deps.db.pendingFile.findFirst({
    where: { key, createdAt: { gt: new Date(Date.now() - attachableMs) } },
  });
  if (!noted) return null;
  const head = await deps.head(key);
  if (head.state !== "present" || !head.size || head.size > videoMaxBytes)
    return null;
  if (head.contentType !== "video/mp4") return null;
  const start = await deps.start(key, sniffLength);
  if (!start || sniffType(start) !== "video/mp4") return null;
  return { key, name: "", contentType: "video/mp4", size: head.size };
}

/**
 * Stores the files of one message and sends it with them, through the one send
 * path of the chat. Nothing stays behind if any step fails.
 */
export async function sendFiles(
  input: FilesInput,
  deps: FileDeps = defaultDeps(),
): Promise<SendResult> {
  const { customOrderId, author, userId, pictures = [] } = input;
  const videos = input.videos ?? [];
  const count = pictures.length + videos.length;
  if (!count) return { ok: false, error: "Choose a file." };
  if (count > attachmentLimits.perMessage)
    return {
      ok: false,
      error: `Please send at most ${attachmentLimits.perMessage} files in one message.`,
    };
  if (!(await writable(input, deps.db))) return refused;
  if (author === "CUSTOMER" && videos.length)
    return { ok: false, error: "Only pictures can be sent." };
  const { error } = checkMessage(input.body, true);
  if (error) return { ok: false, error };

  const prepared: Prepared[] = [];
  const noted: string[] = [];
  const fail = async (result: SendResult) => {
    await discardFiles(noted, deps);
    return result;
  };
  try {
    // One after the other: each picture takes a lot of memory for a moment.
    for (const [index, picture] of pictures.entries()) {
      const label = `File ${index + 1}`;
      if (picture.size > imageMaxBytes)
        return {
          ok: false,
          error: `${label} is too large (limit ${imageMaxBytes / 1024 / 1024} MB).`,
        };
      if (userId && author === "CUSTOMER")
        if (!(await deps.withinUploadLimit(userId)))
          return {
            ok: false,
            error: "You sent many files. Please try again in an hour.",
          };
      const bytes = await picture.bytes();
      const type = sniffType(bytes);
      const problem = selectionError(
        [{ type: type ?? "", size: picture.size }],
        "CUSTOMER",
      );
      if (problem || !type || type === "video/mp4")
        return {
          ok: false,
          error: `${label}: only JPEG, PNG and WebP pictures can be sent.`,
        };
      let data: Buffer;
      try {
        data = await reencode(bytes, type);
      } catch {
        return {
          ok: false,
          error: `${label} could not be read. It is damaged or has too many pixels.`,
        };
      }
      prepared.push({
        key: `${attachmentPrefix(customOrderId)}${randomUUID()}.${fileExtensions[type]}`,
        name: "",
        contentType: type,
        size: data.length,
        data,
      });
    }
    for (const name of videos) {
      const video = await checkVideo(customOrderId, name, deps);
      if (!video) {
        // Also the other uploads: the sender chooses the files again.
        noted.push(
          ...videos
            .filter((other) => /^[0-9a-f-]{36}\.mp4$/.test(other))
            .map((other) => attachmentPrefix(customOrderId) + other),
        );
        return fail({
          ok: false,
          error: "A video did not arrive as an MP4 file. Please choose it again.",
        });
      }
      noted.push(video.key);
      prepared.push(video);
    }

    const files: NewAttachment[] = [];
    for (const [index, { data, ...file }] of prepared.entries()) {
      if (data) {
        // Noted first: an interrupted upload is still found.
        await deps.db.pendingFile.create({ data: { key: file.key } });
        noted.push(file.key);
        if (!(await deps.put(file.key, data, file.contentType)))
          return fail(storageFailed);
      }
      const kind = file.contentType === "video/mp4" ? "video" : "picture";
      // Never the name of the sender's file, which may be personal.
      files.push({
        ...file,
        name: `${kind}-${index + 1}.${isFileType(file.contentType) ? fileExtensions[file.contentType] : "bin"}`,
      });
    }
    const result = await deps.send({
      customOrderId,
      author,
      userId,
      body: input.body,
      files,
    });
    return result.ok ? result : fail(result);
  } catch (error) {
    logFailure("files not sent", error);
    return fail({
      ok: false,
      error: "Your message was not sent. Please try again.",
    });
  }
}

/** A presigned address for one video of the shop. */
export async function presignVideo(
  customOrderId: string,
  size: unknown,
  deps: FileDeps = defaultDeps(),
) {
  const problem = selectionError(
    [{ type: "video/mp4", size: Number.isInteger(size) ? Number(size) : 0 }],
    "SHOP",
  );
  if (problem) return { ok: false as const, error: problem };
  const order = await writable(
    { customOrderId, author: "SHOP", body: "" },
    deps.db,
  );
  if (!order) return { ok: false as const, error: refused.error };
  const name = `${randomUUID()}.mp4`;
  const key = attachmentPrefix(customOrderId) + name;
  // Set here, as `checkVideo` asks for it.
  await deps.db.pendingFile.create({ data: { key, createdAt: new Date() } });
  const url = await deps.presign(key, "video/mp4", Number(size));
  if (!url) return { ok: false as const, error: "Storage is not configured." };
  return { ok: true as const, name, url };
}

export type Viewer = {
  id: string;
  role?: string | null;
  emailVerified?: boolean;
} | null;

/** Null for unknown and foreign ids alike. */
export async function findAttachment(
  id: string | undefined,
  viewer: Viewer,
  { db }: Pick<FileDeps, "db"> = defaultDeps(),
) {
  if (!id || !viewer?.id) return null;
  const file = await db.customAttachment.findUnique({
    where: { id },
    select: {
      key: true,
      name: true,
      contentType: true,
      message: { select: { customOrder: { select: { userId: true } } } },
    },
  });
  if (!file) return null;
  const owner =
    viewer.emailVerified && file.message.customOrder.userId === viewer.id;
  return owner || viewer.role === "admin" ? file : null;
}
