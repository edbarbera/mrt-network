/** Tiny in-memory cache: TTL, single-flight refresh, last good value kept when a refresh fails. */
export type Reading<T> = { value?: T; fetchedAt?: number; stale: boolean; error?: unknown };
export type Cached<T> = {
  /** Refreshes when due and waits at most `budgetMs`; a slower refresh carries on in the background. Never rejects. */
  read(budgetMs: number): Promise<Reading<T>>;
  /** Resolves once no refresh is in flight. Never rejects. */
  settled(): Promise<void>;
};

type Options = {
  ttl: number;
  /** How long a value may be served after it was fetched. */
  keep: number;
  /** Quiet time after a failure before trying again. */
  retryAfter?: number;
};

export function cached<T>(load: () => Promise<T>, { ttl, keep, retryAfter = 15_000 }: Options): Cached<T> {
  let good: { value: T; fetchedAt: number } | undefined;
  let failure: { error: unknown; at: number } | undefined;
  let flight: Promise<void> | undefined;

  const refresh = () =>
    (flight ??= (async () => {
      try {
        good = { value: await load(), fetchedAt: Date.now() };
        failure = undefined;
      } catch (error) {
        failure = { error, at: Date.now() };
      } finally {
        flight = undefined;
      }
    })());

  const snapshot = (): Reading<T> => {
    const age = good ? Date.now() - good.fetchedAt : Infinity;
    if (!good || age > keep) return { stale: false, error: failure?.error };
    return { ...good, stale: failure !== undefined || age > 2 * ttl, error: failure?.error };
  };

  return {
    async read(budgetMs) {
      const now = Date.now();
      const fresh = good && !failure && now - good.fetchedAt < ttl;
      const coolingDown = failure && now - failure.at < retryAfter;
      if (!fresh && !coolingDown) await within(refresh(), budgetMs);
      return snapshot();
    },
    settled: () => flight ?? Promise.resolve(),
  };
}

async function within(work: Promise<void>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

/** One state for a feed made of several readings. Anything stale makes the feed stale, dated by its oldest stale reading. */
export function freshness(parts: { at: number; stale: boolean }[]): { state: "live" | "stale"; at: string } {
  const stale = parts.filter((p) => p.stale).map((p) => p.at);
  const at = stale.length ? Math.min(...stale) : Math.max(...parts.map((p) => p.at));
  return { state: stale.length ? "stale" : "live", at: new Date(at).toISOString() };
}
