import { Glob, TOML } from "bun";
import { expect, test } from "bun:test";
import path from "node:path";
import { DATA_DIR } from "../src/load.ts";
import { comparablePrice } from "../src/price.ts";
import type { ModelInput } from "../src/schema.ts";
import { modelToml } from "../src/toml.ts";
import { apply, merge, type Rules } from "../sync/run.ts";
import type { Listing } from "../sync/types.ts";

const today = "2026-12-22";
const rules: Rules = {
  providers: { azure: "microsoft", agency: false },
  names: { microsoft: { "Old Name": "Speech 2" } },
  huggingface: { live: [], stt: [], tts: [], s2s: [] },
};
const listing = (extra: Partial<Listing>): Listing => ({ provider: "azure", name: "Speech 2", type: "stt", modes: ["batch"], source: "https://a.test", ...extra });
const price = (amount: number) => ({ amount, unit: "hour" as const, source: "https://a.test" });

test("merges one model listed by several sources", () => {
  const merged = merge([
    listing({ released: "2026-05-02", price: price(1) }),
    listing({ name: "Old Name", modes: ["realtime"], released: "2026-04-01", price: price(2) }),
    listing({ type: "tts" }),
    listing({ provider: "agency" }),
  ], rules);
  expect(merged).toHaveLength(2);
  expect(merged[0]).toMatchObject({ provider: "microsoft", name: "Speech 2", modes: ["batch", "realtime"], released: "2026-04-01", price: { amount: 1 } });
});

test("sync never overwrites a value written by hand", () => {
  const byHand: ModelInput = { ...apply(undefined, listing({}), "Microsoft", today), price: price(3), synced: undefined };
  const next = apply(byHand, listing({ price: price(9), released: "2026-05-02" }), "Microsoft", today);
  expect(next).toMatchObject({ price: { amount: 3 }, released: "2026-05-02", synced: ["released"] });
  expect(apply(next, listing({ released: "2026-05-03" }), "Microsoft", today).released).toBe("2026-05-03");
});

test("a second identical sync changes nothing", () => {
  const first = apply(undefined, listing({ price: price(1) }), "Microsoft", today);
  expect(apply(first, listing({ price: price(1) }), "Microsoft", "2027-01-01")).toBe(first);
});

test("every model file survives a round trip", async () => {
  for (const file of new Glob("providers/*/models/**/*.toml").scanSync(DATA_DIR)) {
    const data = TOML.parse(await Bun.file(path.join(DATA_DIR, file)).text()) as Record<string, unknown>;
    expect(TOML.parse(modelToml(data))).toEqual(data);
  }
});

test("a speech to speech hour is half listening and half speaking", () => {
  const tokens = { unit: "million_tokens" as const, amount: 10, outputAmount: 20, tokensPerMinute: { input: 600, output: 1200 } };
  expect(comparablePrice("s2s", tokens)).toBeCloseTo((0.006 + 0.024) * 30);
  expect(comparablePrice("s2s", { unit: "minute", amount: 0.05 })).toBeCloseTo(3);
});
