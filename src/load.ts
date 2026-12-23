import { Glob, TOML } from "bun";
import path from "node:path";
import { z } from "zod";
import { type Catalog, type CatalogModel, Feature, Model, Provider, type Support } from "./schema.ts";

export const DATA_DIR = path.join(import.meta.dir, "..", "data");

const HUGGING_FACE = "https://huggingface.co/";
export const FACTS = { modelId: "modelId", price: "price", languageCount: "languages", released: "released", onDevice: "onDevice" } as const;

export async function parse<T extends z.ZodType>(file: string, schema: T): Promise<z.output<T>> {
  try {
    return schema.parse(TOML.parse(await Bun.file(file).text()));
  } catch (error) {
    const reason = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
    throw new Error(`${file}\n${reason}`);
  }
}

export async function loadCatalog(dataDir = DATA_DIR): Promise<Catalog> {
  const { features } = await parse(
    path.join(dataDir, "features.toml"),
    z.strictObject({ features: z.array(Feature) }),
  );
  const shared = await parse(path.join(dataDir, "sources.toml"), z.record(z.string(), z.url()));
  const languages = await parse(path.join(dataDir, "languages.toml"), z.record(z.string(), z.string()));
  const catalog: Catalog = { features, languages, providers: {} };
  const files = [...new Glob("*/provider.toml").scanSync(path.join(dataDir, "providers"))].sort();
  for (const file of files) {
    const id = path.dirname(file);
    const root = path.join(dataDir, "providers", id);
    const { fields, sources, tokensPerMinute, ...provider } = await parse(path.join(root, "provider.toml"), Provider);
    const models: Record<string, CatalogModel> = {};
    for (const entry of [...new Glob("models/**/*.toml").scanSync(root)].sort()) {
      const modelId = entry.slice("models/".length, -".toml".length);
      const where = `${id}/${modelId}`;
      const data = await parse(path.join(root, entry), Model);
      const url = (key: string) => {
        const found = key.startsWith("https://") ? key : sources[key] ?? shared[key];
        if (!found) throw new Error(`${where}: unknown source "${key}"`);
        return found;
      };
      const known = new Map(features.filter((f) => f.type === data.type).map((f) => [f.id, f]));
      const resolved: Record<string, Support> = {};
      for (const [featureId, support] of Object.entries(data.features)) {
        const feature = known.get(featureId);
        if (!feature) throw new Error(`${where}: unknown ${data.type} feature "${featureId}"`);
        const field = support.supported && !support.always
          ? (support.field ?? fields[data.type][featureId])
          : support.field;
        resolved[featureId] = { ...support, source: url(support.source), ...(field && { field }) };
      }
      for (const field of Object.keys(data.undocumented)) {
        if (!known.has(field) && !(field in FACTS)) throw new Error(`${where}: unknown undocumented field "${field}"`);
        if (resolved[field]) throw new Error(`${where}: "${field}" is both documented and undocumented`);
      }
      for (const name of Object.keys(data.other)) {
        if (known.has(name)) throw new Error(`${where}: "${name}" is a shared feature, so it can't be listed under other`);
      }
      const paths = Object.values(resolved).flatMap(({ field }) => (field && "path" in field ? [field.path] : []));
      for (const parent of paths) {
        const child = paths.find((other) => other.startsWith(`${parent}.`));
        if (child) throw new Error(`${where}: field "${child}" sits inside field "${parent}"`);
      }
      for (const conflict of data.conflicts) {
        for (const featureId of conflict.features) {
          if (!resolved[featureId]?.supported) {
            throw new Error(`${where}: conflict names unsupported feature "${featureId}"`);
          }
        }
      }
      if (data.price?.unit === "million_characters" && data.type !== "tts") {
        throw new Error(`${where}: only text to speech can be priced per character`);
      }
      const spoken: CatalogModel["languages"] = data.languages && ("codes" in data.languages ? { count: data.languages.codes.length, ...data.languages } : data.languages);
      for (const [index, code] of (spoken?.codes ?? []).entries()) {
        if (!languages[code]) throw new Error(`${where}: language "${code}" is not in data/languages.toml`);
        if (spoken!.codes!.indexOf(code) !== index) throw new Error(`${where}: language "${code}" is listed twice`);
      }
      models[modelId] = {
        ...data,
        ...(!data.modelId && data.weights?.startsWith(HUGGING_FACE) && { modelId: data.weights.slice(HUGGING_FACE.length) }),
        id: modelId,
        provider: id,
        source: url(data.source),
        ...(data.price && { price: { ...(data.price.unit === "million_tokens" && tokensPerMinute && { tokensPerMinute }), ...data.price, source: url(data.price.source) } }),
        languages: spoken && { ...spoken, source: url(spoken.source) },
        ...(data.onDevice && { onDevice: { ...data.onDevice, source: url(data.onDevice.source) } }),
        undocumented: Object.fromEntries(Object.entries(data.undocumented).map(([field, source]) => [field, url(source)])),
        conflicts: data.conflicts.map((c) => ({ ...c, source: url(c.source) })),
        features: resolved,
        other: Object.fromEntries(Object.entries(data.other).map(([name, other]) => [name, { ...other, source: url(other.source) }])),
      };
    }
    catalog.providers[id] = { id, ...provider, models };
  }
  return catalog;
}

export function allModels(catalog: Catalog): CatalogModel[] {
  return Object.values(catalog.providers).flatMap((p) => Object.values(p.models));
}
