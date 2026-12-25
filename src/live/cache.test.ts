import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cached, freshness } from "./cache";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

test("serves from cache inside the TTL and reloads after it", async () => {
  const load = vi.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b");
  const c = cached(load, { ttl: 1000, keep: 60_000 });
  expect(await c.read(100)).toMatchObject({ value: "a", stale: false });
  await vi.advanceTimersByTimeAsync(500);
  expect((await c.read(100)).value).toBe("a");
  await vi.advanceTimersByTimeAsync(600);
  expect((await c.read(100)).value).toBe("b");
  expect(load).toHaveBeenCalledTimes(2);
});

test("concurrent reads share one load", async () => {
  const load = vi.fn(async () => "a");
  const c = cached(load, { ttl: 1000, keep: 60_000 });
  await Promise.all([c.read(100), c.read(100), c.read(100)]);
  expect(load).toHaveBeenCalledTimes(1);
});

test("a failed refresh serves the old value as stale, backs off, then recovers", async () => {
  const load = vi.fn().mockResolvedValueOnce("a").mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce("b");
  const c = cached(load, { ttl: 1000, keep: 60_000, retryAfter: 5000 });
  const first = await c.read(100);
  await vi.advanceTimersByTimeAsync(1500);
  expect(await c.read(100)).toMatchObject({ value: "a", stale: true, fetchedAt: first.fetchedAt });
  await c.read(100);
  expect(load).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await c.read(100)).toMatchObject({ value: "b", stale: false });
});

test("a value past its keep time is not served", async () => {
  const c = cached(vi.fn().mockResolvedValueOnce("a").mockRejectedValue(new Error("down")), { ttl: 1000, keep: 5000 });
  await c.read(100);
  await vi.advanceTimersByTimeAsync(6000);
  expect((await c.read(100)).value).toBeUndefined();
});

test("a slow load returns at the budget and still fills the cache", async () => {
  const c = cached(() => new Promise<string>((r) => setTimeout(() => r("late"), 2000)), { ttl: 10_000, keep: 60_000 });
  const read = c.read(300);
  await vi.advanceTimersByTimeAsync(300);
  expect((await read).value).toBeUndefined();
  const settled = c.settled();
  await vi.advanceTimersByTimeAsync(1700);
  await settled;
  expect((await c.read(0)).value).toBe("late");
});

test("freshness dates a stale feed by its oldest stale part", () => {
  expect(freshness([{ at: 1000, stale: false }, { at: 2000, stale: false }])).toEqual({ state: "live", at: new Date(2000).toISOString() });
  expect(freshness([{ at: 500, stale: true }, { at: 2000, stale: false }])).toEqual({ state: "stale", at: new Date(500).toISOString() });
});
