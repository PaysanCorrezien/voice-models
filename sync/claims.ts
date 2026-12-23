import { TOML } from "bun";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, FACTS, loadCatalog, parse } from "../src/load.ts";
import { Model, type ModelInput, type OtherFeature, Support } from "../src/schema.ts";
import { modelToml } from "../src/toml.ts";

const CACHE = path.join(import.meta.dir, "..", ".cache");

const Claim = z.strictObject({
  models: z.array(z.string()).min(1),
  field: z.string(),
  source: z.url({ protocol: /^https$/ }),
  quote: z.string().min(8).optional(),
  documented: z.boolean().default(true),
  replaces: z.boolean().default(false),
  value: z.unknown().optional(),
});
const Claims = z.strictObject({ provider: z.string(), docs: z.url().optional(), claims: z.array(Claim) });

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}$%.]+/gu, "");
const AZURE_PRICE = /<span class='price-data[^>]*"us-east":([\d.]+)[^>]*><span class='price-value'>\$-/g;
const strip = (html: string) => html
  .replace(AZURE_PRICE, (_, amount: string) => `$${Number(amount)} `)
  .replace(/<[^>]{0,2000}>/g, " ")
  .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, name: string) => ENTITIES[name]!)
  .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)));
const EMBEDDED = /"MDContent":("(?:\\.|[^"\\])+")/;
const unwrap = (page: string): string => {
  const markdown = EMBEDDED.exec(page)?.[1];
  return markdown ? JSON.parse(markdown) : page;
};
const plain = (html: string) => letters(strip(html));

const factKey = (field: string) => (field in FACTS ? FACTS[field as keyof typeof FACTS] : undefined);
const OTHER = "other.";
const answered = (model: Pick<ModelInput, "features" | "other" | (typeof FACTS)[keyof typeof FACTS]>, field: string) => {
  if (field.startsWith(OTHER)) return !!model.other?.[field.slice(OTHER.length)];
  const fact = factKey(field);
  return !!(fact ? model[fact] : model.features?.[field]);
};

const pages = new Map<string, Promise<string>>();
async function read(url: string): Promise<string> {
  const file = Bun.file(path.join(CACHE, "pages", Bun.hash(url).toString(16)));
  if (await file.exists()) return unwrap(await file.text());
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const text = await response.text();
  if (text.length < 10_000 && /captcha/i.test(text)) throw new Error(`${url}: the site asks for a CAPTCHA`);
  await Bun.write(file, text);
  return unwrap(text);
}
function page(url: string): Promise<string> {
  const known = pages.get(url) ?? read(url).then((text) => plain(text) + letters(text));
  pages.set(url, known);
  return known;
}

async function reject(claim: z.infer<typeof Claim>): Promise<string | undefined> {
  const text = await page(claim.source).catch((error: Error) => error);
  if (text instanceof Error) return `cannot read the source: ${text.message}`;
  if (!claim.documented) {
    if (claim.field.startsWith(OTHER)) return "leave out a provider-only feature the docs don't mention";
    if (claim.quote || claim.value !== undefined) return "an undocumented field has no quote or value";
    return text.length < 500 ? "the source page has almost no text; it is probably rendered in the browser" : undefined;
  }
  if (!claim.quote) return "needs a quote";
  if (!text.includes(letters(claim.quote))) return `quote not found on the page: ${claim.quote}`;
  const request = (claim.value as { field?: { path?: string } } | undefined)?.field?.path;
  const name = request?.split(".").at(-1);
  if (name && !text.includes(letters(name))) return `request field "${name}" not found on the page`;
}

function write(model: ModelInput, claim: z.infer<typeof Claim>): ModelInput {
  if (claim.field.startsWith(OTHER)) {
    const value = { ...(claim.value as object), source: claim.source } as z.input<typeof OtherFeature>;
    return { ...model, other: { ...model.other, [claim.field.slice(OTHER.length)]: value } };
  }
  const { [claim.field]: _, ...undocumented } = model.undocumented ?? {};
  const { features = {}, undocumented: __, ...head } = model;
  const rest = { ...undocumented, ...(!claim.documented && { [claim.field]: claim.source }) };
  const fact = factKey(claim.field);
  const synced = head.synced?.filter((field) => field !== fact);
  const value = typeof claim.value === "string" ? claim.value : { ...(claim.value as object), source: claim.source };
  return {
    ...head,
    ...(claim.documented && fact && { [fact]: value }),
    ...(synced && { synced }),
    ...(Object.keys(rest).length > 0 && { undocumented: rest }),
    features: claim.documented && !fact ? { ...features, [claim.field]: value as z.input<typeof Support> } : features,
  };
}

async function apply(file: string, dryRun: boolean): Promise<number> {
  const { provider, docs, claims } = await parse(file, Claims);
  const root = path.join(DATA_DIR, "providers", provider);
  const problems: string[] = [];
  const edited = new Map<string, ModelInput>();
  for (const [index, claim] of claims.entries()) {
    const problem = await reject(claim);
    if (problem) {
      problems.push(`${provider} claim ${index + 1} (${claim.field}): ${problem}`);
      continue;
    }
    for (const id of claim.models) {
      const at = path.join(root, "models", `${id}.toml`);
      if (!edited.has(at) && !(await Bun.file(at).exists())) {
        problems.push(`${provider} claim ${index + 1}: no model ${id}`);
        continue;
      }
      const model = edited.get(at) ?? (TOML.parse(await Bun.file(at).text()) as ModelInput);
      if (!claim.replaces && answered(model, claim.field) && !model.synced?.includes(factKey(claim.field) ?? "")) {
        problems.push(`${provider} claim ${index + 1}: ${id} already answers ${claim.field}; drop the claim, or set replaces = true to correct it`);
        continue;
      }
      const next = write(model, claim);
      const checked = Model.safeParse(next);
      if (checked.success) edited.set(at, next);
      else problems.push(`${provider} claim ${index + 1}: ${z.prettifyError(checked.error)}`);
    }
  }
  if (problems.length === 0 && !dryRun) {
    const today = new Date().toISOString().slice(0, 10);
    for (const [at, model] of edited) await Bun.write(at, modelToml({ ...model, checked: today }));
    if (docs) {
      const at = path.join(root, "provider.toml");
      await Bun.write(at, (await Bun.file(at).text()).replace(/^docs = .*$/m, `docs = ${JSON.stringify(docs)}`));
    }
  }
  console.log(problems.length ? `${problems.join("\n")}\n${problems.length} rejected, nothing written for ${provider}.` : `${provider}: ${claims.length} claims, ${edited.size} models`);
  return problems.length;
}

const readable = (text: string) =>
  /<html|<!doctype/i.test(text.slice(0, 2000))
    ? strip(text
        .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<\/?(p|div|li|tr|h[1-6]|br|section|pre|table|ul|ol|dt|dd)\b[^>]*>/gi, "\n"))
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
    : text;

async function mirror(provider: string, urls: string[]) {
  const dir = path.join(CACHE, "docs", provider);
  const at = path.join(dir, "INDEX.tsv");
  const index = new Map((await Bun.file(at).text().catch(() => "")).split("\n").filter(Boolean).map((line) => line.split("\t") as [string, string]));
  const queue = [...new Set(urls)];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const text = await read(url).then(readable, (error: Error) => error);
      if (text instanceof Error) console.log(`skipped: ${text.message}`);
      else if (text.length < 500) console.log(`skipped: ${url}: almost no text`);
      else {
        const name = `${Bun.hash(url).toString(16)}.txt`;
        await Bun.write(path.join(dir, name), text);
        index.set(url, name);
      }
    }
  }));
  await Bun.write(at, [...index].map((entry) => entry.join("\t")).join("\n") + "\n");
  console.log(`${provider}: ${index.size} pages in ${dir}`);
}

async function gaps(only: string[]) {
  const { features, providers } = await loadCatalog();
  let total = 0;
  for (const provider of Object.values(providers).filter(({ id }) => only.length === 0 || only.includes(id))) {
    const lines = Object.values(provider.models).flatMap((model) => {
      const fields = [...Object.keys(FACTS), ...features.filter((feature) => feature.type === model.type).map((feature) => feature.id)];
      const missing = fields.filter((field) => (field !== "onDevice" || model.openWeights) && !answered(model, field) && !model.undocumented[field]);
      const aggregated = model.price && /artificialanalysis|openrouter/.test(model.price.source);
      total += missing.length + Number(!!aggregated);
      return missing.length || aggregated ? [`  ${model.type} ${model.id}: ${missing.join(" ")}${aggregated ? " [price needs the provider's page]" : ""}`] : [];
    });
    if (lines.length) console.log(`${provider.id} (${provider.docs})\n${only.length ? lines.join("\n") : `  ${lines.length} models`}`);
  }
  console.log(`${total} open answers`);
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "gaps") await gaps(rest);
  else if (command === "mirror" && rest.length > 1) await mirror(rest[0]!, rest.slice(1));
  else if ((command === "apply" || command === "check") && rest.length) {
    let failed = 0;
    for (const file of rest) failed += await apply(path.resolve(file), command === "check");
    if (failed) process.exitCode = 1;
  } else throw new Error("Usage: bun run claims gaps [provider...] | mirror <provider> <url...> | check <file...> | apply <file...>");
}
