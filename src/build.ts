import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { allModels, DATA_DIR, loadCatalog } from "./load.ts";
import type { Catalog, ModelType } from "./schema.ts";
import { CatalogPage, FeaturesPage, ModelPage, modelHref, ProviderPage, ProvidersPage, providerHref, searchEntries, typeHref, TYPES } from "./site/render.tsx";

export const DIST_DIR = path.join(import.meta.dir, "..", "dist");
const SITE_DIR = path.join(import.meta.dir, "site");
const BASE_PATH = process.env.BASE_PATH ?? "";

const rebase = (html: string) => html.replace(/ (href|src)="\//g, ` $1="${BASE_PATH}/`);

function onlyType(catalog: Catalog, type: ModelType) {
  return Object.fromEntries(Object.entries(catalog.providers).flatMap(([id, provider]) => {
    const models = Object.fromEntries(Object.entries(provider.models).filter(([, model]) => model.type === type));
    return Object.keys(models).length ? [[id, { ...provider, models }]] : [];
  }));
}

export async function build() {
  const catalog = await loadCatalog();
  const models = allModels(catalog);
  const pages: [string, unknown][] = [
    ...TYPES.map((type): [string, unknown] => [typeHref[type], CatalogPage({ catalog, models, type })]),
    ["/features/", FeaturesPage({ catalog })],
    ["/providers/", ProvidersPage({ catalog })],
    ...Object.values(catalog.providers).map((provider): [string, unknown] => [providerHref(provider.id), ProviderPage({ catalog, provider })]),
    ...models.map((model): [string, unknown] => [modelHref(model), ModelPage({ catalog, model })]),
  ];
  const json: Record<string, unknown> = {
    "api.json": catalog.providers,
    ...Object.fromEntries(TYPES.map((type) => [`${type}.json`, onlyType(catalog, type)])),
    "features.json": catalog.features,
    "languages.json": catalog.languages,
    "search.json": searchEntries(catalog).map((entry) => ({ ...entry, href: BASE_PATH + entry.href })),
  };
  const client = await Bun.build({ entrypoints: [path.join(SITE_DIR, "client.ts")], target: "browser", minify: true });

  await rm(DIST_DIR, { recursive: true, force: true });
  await mkdir(DIST_DIR);
  await Promise.all([
    ...pages.map(([url, page]) => Bun.write(path.join(DIST_DIR, url, "index.html"), rebase(`<!doctype html>${page}`))),
    ...Object.entries(json).map(([file, value]) => Bun.write(path.join(DIST_DIR, file), JSON.stringify(value))),
    cp(path.join(DATA_DIR, "logos"), path.join(DIST_DIR, "logos"), { recursive: true }),
    Bun.write(path.join(DIST_DIR, "client.js"), client.outputs[0]!),
    ...["style.css", "favicon.svg"].map((file) => cp(path.join(SITE_DIR, file), path.join(DIST_DIR, file))),
  ]);
  return { pages: pages.length, models: models.length };
}

if (import.meta.main) {
  const result = await build();
  console.log(`Built ${result.pages} pages for ${result.models} models in dist/`);
}
