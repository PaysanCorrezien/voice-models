import path from "node:path";
import { z } from "zod";
import { DATA_DIR, parse } from "../src/load.ts";
import { type ModelInput, ModelType, Model } from "../src/schema.ts";
import { modelToml } from "../src/toml.ts";
import { Glob, TOML } from "bun";
import { artificialAnalysis } from "./sources/artificial-analysis.ts";
import { huggingface } from "./sources/huggingface.ts";
import { openrouter } from "./sources/openrouter.ts";
import type { Listing } from "./types.ts";

const Rules = z.strictObject({
  providers: z.record(z.string(), z.union([z.string(), z.literal(false)])),
  names: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.literal(false)]))),
  huggingface: z.strictObject({ live: z.array(z.string()), stt: z.array(z.string()), tts: z.array(z.string()), s2s: z.array(z.string()) }),
});
export type Rules = z.infer<typeof Rules>;

const FILLED = ["released", "openWeights", "weights", "languages", "price"] as const;
const TYPE_PHRASE = { stt: "speech to text", tts: "text to speech", s2s: "speech to speech" } as const;

export const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");
export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-|-$/g, "");

const VARIANT = /,\s[^,()]+$|\s\((?:Minimal|Low|Medium|High|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4})\)$/;

export function merge(listings: Listing[], rules: Rules): Listing[] {
  const merged = new Map<string, Listing>();
  for (const listing of listings) {
    const alias = listing.provider.toLowerCase();
    const provider = rules.providers[alias] ?? alias;
    if (provider === false) continue;
    const names = rules.names[provider] ?? {};
    const name = names[`${listing.type}:${listing.name}`] ?? names[listing.name] ?? listing.name.replace(VARIANT, "");
    if (name === false) continue;
    const key = `${provider}/${listing.type}/${normalize(name)}`;
    const known = merged.get(key);
    const next = { ...listing, provider, name, id: name === listing.name ? listing.id : undefined };
    if (!known) merged.set(key, next);
    else {
      merged.set(key, {
        ...next,
        ...Object.fromEntries(Object.entries(known).filter(([, value]) => value !== undefined)) as unknown as Listing,
        modes: [...new Set([...known.modes, ...listing.modes])].sort(),
        released: [known.released, listing.released].filter(Boolean).sort()[0],
      });
    }
  }
  return [...merged.values()];
}

export function apply(existing: ModelInput | undefined, listing: Listing, providerName: string, today: string): ModelInput {
  const owned = new Set(existing?.synced ?? (existing ? [] : ["model"]));
  const base: ModelInput = existing ?? {
    name: listing.name,
    type: listing.type,
    modes: listing.modes,
    status: /\bpreview\b/i.test(listing.name) ? "preview" : "ga",
    description: `${listing.openWeights ? "Open weights" : providerName} ${TYPE_PHRASE[listing.type]} model${listing.openWeights ? ` from ${providerName}` : ""}.`,
    checked: today,
    source: listing.source,
  };
  const filled: Partial<ModelInput> = {};
  for (const field of FILLED) {
    const value = listing[field];
    if (value === undefined || (base[field] !== undefined && !owned.has(field))) continue;
    owned.add(field);
    Object.assign(filled, { [field]: value });
  }
  const { features, ...head } = { ...base, ...filled, ...(owned.size > 0 && { synced: [...owned] }) };
  const next: ModelInput = { ...head, ...(features && { features }) };
  return Bun.deepEquals(JSON.parse(JSON.stringify(next)), JSON.parse(JSON.stringify(base))) ? base : next;
}

async function download(url: string, cache?: string): Promise<string> {
  const file = cache && path.join(cache, Bun.hash(url).toString(16));
  if (file && (await Bun.file(file).exists())) return Bun.file(file).text();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const text = await response.text();
  if (file) await Bun.write(file, text);
  return text;
}

async function pool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]!);
    }
  }));
  return results;
}

async function main() {
  const flag = (name: string) => process.argv.includes(`--${name}`);
  const cache = process.argv.find((arg) => arg.startsWith("--cache="))?.slice("--cache=".length);
  const rules = await parse(path.join(import.meta.dir, "rules.toml"), Rules);
  const { live, ...repos } = rules.huggingface;
  const listings: Listing[] = [];
  for (const source of [artificialAnalysis, openrouter, huggingface(repos, live)]) {
    const found = source.translate(await pool(source.urls, 6, (url) => download(url, cache)));
    console.log(`${source.id}: ${found.length} listings`);
    listings.push(...found);
  }
  const today = new Date().toISOString().slice(0, 10);
  const report = { created: new Set<string>(), updated: new Set<string>(), unknown: new Set<string>() };
  const root = path.join(DATA_DIR, "providers");
  const files = new Map<string, string>();
  const models = new Map<string, ModelInput>();
  for (const file of new Glob("*/models/**/*.toml").scanSync(root)) {
    const provider = file.split("/")[0]!;
    const data = TOML.parse(await Bun.file(path.join(root, file)).text()) as ModelInput;
    const { type, name } = data;
    models.set(file, data);
    files.set(`${provider}/${type}/${normalize(file.split("/models/")[1]!.slice(0, -".toml".length))}`, file);
    files.set(`${provider}/${type}/${normalize(name)}`, file);
  }
  for (const listing of merge(listings, rules)) {
    const provider = Bun.file(path.join(root, listing.provider, "provider.toml"));
    if (!(await provider.exists())) {
      report.unknown.add(listing.provider);
      continue;
    }
    const { name: providerName } = TOML.parse(await provider.text()) as { name: string };
    const at = (name: string) => files.get(`${listing.provider}/${listing.type}/${normalize(name)}`);
    const known = at(listing.name) ?? (listing.id && at(listing.id));
    const file = known || `${listing.provider}/models/${listing.id ?? slugify(listing.name)}.toml`;
    const existing = known ? models.get(known) : undefined;
    const next = apply(existing, listing, providerName, today);
    if (next === existing) continue;
    Model.parse(next);
    if (!known && models.has(file)) throw new Error(`${file}: a model of another type already uses this id`);
    models.set(file, next);
    report[known ? "updated" : "created"].add(`${listing.type} ${file}`);
    for (const name of [listing.name, listing.id ?? listing.name]) files.set(`${listing.provider}/${listing.type}/${normalize(name)}`, file);
    if (!flag("dry-run")) await Bun.write(path.join(root, file), modelToml(next as Record<string, unknown>));
  }
  console.log(`created ${report.created.size}, updated ${report.updated.size}`);
  if (flag("verbose") || flag("dry-run")) console.log([...[...report.created].sort().map((f) => `+ ${f}`), ...[...report.updated].sort().map((f) => `~ ${f}`)].join("\n"));
  for (const type of ModelType.options) console.log(type, [...report.created].filter((f) => f.startsWith(type)).length);
  if (report.unknown.size > 0) {
    console.error(`Providers without a provider.toml: ${[...report.unknown].sort().join(", ")}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
