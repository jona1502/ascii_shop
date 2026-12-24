// Short-lived memory of whether the banner's code can be used, so that pages do
// not call Stripe on every request. No imports, so the tests load it directly.

export type PromoState = { usable: boolean; expiresAt: number | null };

type Entry = PromoState & { id: string; at: number };

/**
 * An answer is fresh for `freshMs`. After that a page still gets it at once
 * while it is refreshed in the background, unless it is a "yes" older than
 * `staleMs`. No page waits longer than `waitMs`, and every doubt means "no".
 * `expiresAt` is in milliseconds, like `now`.
 */
export function createPromoCache({
  load,
  now = Date.now,
  freshMs = 60_000,
  staleMs = 120_000,
  waitMs = 800,
}: {
  load: (id: string) => Promise<PromoState>;
  now?: () => number;
  freshMs?: number;
  staleMs?: number;
  waitMs?: number;
}) {
  let entry: Entry | null = null;
  let pending: { id: string; done: Promise<void> } | null = null;
  /** Grows with every invalidation; older answers are thrown away. */
  let generation = 0;

  function refresh(id: string) {
    if (pending?.id === id) return pending.done;
    const started = generation;
    const store = (state: PromoState) => {
      if (started === generation) entry = { ...state, id, at: now() };
    };
    const done: Promise<void> = load(id)
      // A failure is remembered too, so it costs one wait and not one per page.
      .then(store, () => store({ usable: false, expiresAt: null }))
      .finally(() => {
        if (pending?.done === done) pending = null;
      });
    pending = { id, done };
    return done;
  }

  async function wait(id: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      refresh(id),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
      }),
    ]);
    clearTimeout(timer);
  }

  const answer = (id: string) =>
    entry?.id === id &&
    entry.usable &&
    (entry.expiresAt === null || now() < entry.expiresAt);

  return {
    async usable(id: string) {
      const age = entry?.id === id ? now() - entry.at : null;
      if (age === null || (entry!.usable && age > staleMs)) {
        await wait(id);
        // Still the old answer after the wait: too old to be trusted.
        if (entry?.id === id && now() - entry.at > staleMs) return false;
      } else if (age > freshMs) void refresh(id);
      return answer(id);
    },
    invalidate() {
      generation++;
      entry = null;
      pending = null;
    },
  };
}
