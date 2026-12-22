import { TOML } from "bun";
import path from "node:path";
import { z } from "zod";
import { DATA_DIR, FACTS, loadCatalog, parse } from "../src/load.ts";
import { Model, type ModelInput, Support } from "../src/schema.ts";
import { modelToml } from "../src/toml.ts";

const CACHE = path.join(import.meta.dir, "..", ".cache", "pages");

const Claim = z.strictObject({
  models: z.array(z.string()).min(1),
  field: z.string(),
  source: z.url({ protocol: /^https$/ }),
  quote: z.string().min(8).optional(),
  documented: z.boolean().default(true),
  value: z.unknown().optional(),
});
const Claims = z.strictObject({ provider: z.string(), docs: z.url().optional(), claims: z.array(Claim) });

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}$%.]+/gu, "");
const plain = (html: string) => letters(html
  .replace(/<[^>]{0,2000}>/g, " ")
  .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, name: string) => ENTITIES[name]!)
  .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code))));

const factKey = (field: string) => (field in FACTS ? FACTS[field as keyof typeof FACTS] : undefined);
const answered = (model: Pick<ModelInput, "features" | "price" | "languages" | "released">, field: string) => {
  const fact = factKey(field);
  return !!(fact ? model[fact] : model.features?.[field]);
};

const pages = new Map<string, Promise<string>>();
async function read(url: string): Promise<string> {
  const file = Bun.file(path.join(CACHE, Bun.hash(url).toString(16)));
  if (await file.exists()) return file.text();
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const text = await response.text();
  await Bun.write(file, text);
  return text;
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
  const { [claim.field]: _, ...undocumented } = model.undocumented ?? {};
  const { features = {}, undocumented: __, ...head } = model;
  const rest = { ...undocumented, ...(!claim.documented && { [claim.field]: claim.source }) };
  const fact = factKey(claim.field);
  const synced = head.synced?.filter((field) => field !== fact);
  const value = claim.field === "released" ? claim.value : { ...(claim.value as object), source: claim.source };
  return {
    ...head,
    ...(claim.documented && fact && { [fact]: value }),
    ...(synced && { synced }),
    ...(Object.keys(rest).length > 0 && { undocumented: rest }),
    features: claim.documented && !fact ? { ...features, [claim.field]: value as z.input<typeof Support> } : features,
  };
}

async function apply(file: string): Promise<number> {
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
      if (!claim.documented && answered(model, claim.field)) {
        problems.push(`${provider} claim ${index + 1}: ${id} already documents ${claim.field}`);
        continue;
      }
      const next = write(model, claim);
      const checked = Model.safeParse(next);
      if (checked.success) edited.set(at, next);
      else problems.push(`${provider} claim ${index + 1}: ${z.prettifyError(checked.error)}`);
    }
  }
  if (problems.length === 0) {
    const today = new Date().toISOString().slice(0, 10);
    for (const [at, model] of edited) await Bun.write(at, modelToml({ ...model, checked: today }));
    if (docs) {
      const at = path.join(root, "provider.toml");
      await Bun.write(at, (await Bun.file(at).text()).replace(/^docs = .*$/m, `docs = ${JSON.stringify(docs)}`));
    }
  }
  console.log(problems.length ? `${problems.join("\n")}\nNothing written for ${provider}.` : `${provider}: ${claims.length} claims, ${edited.size} models`);
  return problems.length;
}

async function gaps(only: string[]) {
  const { features, providers } = await loadCatalog();
  let total = 0;
  for (const provider of Object.values(providers).filter(({ id }) => only.length === 0 || only.includes(id))) {
    const lines = Object.values(provider.models).flatMap((model) => {
      const fields = [...Object.keys(FACTS), ...features.filter((feature) => feature.type === model.type).map((feature) => feature.id)];
      const missing = fields.filter((field) => !answered(model, field) && !model.undocumented[field]);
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
  else if (command === "apply" && rest.length) {
    let failed = 0;
    for (const file of rest) failed += await apply(path.resolve(file));
    if (failed) process.exitCode = 1;
  } else throw new Error("Usage: bun run claims gaps [provider...] | apply <file...>");
}
