import { Glob, TOML } from "bun";
import path from "node:path";
import { DATA_DIR, loadCatalog } from "../src/load.ts";
import type { CatalogProvider } from "../src/schema.ts";

const LOGO_DIR = path.join(DATA_DIR, "logos");
const LOBEHUB = "https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.107.0/icons/";
const SIMPLE_ICONS = "https://cdn.jsdelivr.net/npm/simple-icons@16.2.0/icons/";
const MAX_BYTES = 60_000;
const EXTENSIONS: Record<string, string> = { "image/svg+xml": "svg", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico" };

interface Logo { url: string; extension: string; bytes: Uint8Array }

const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0" } }).catch(() => undefined);

async function image(url: string): Promise<Logo | undefined> {
  const response = await get(url);
  if (!response?.ok) return undefined;
  const bytes = new Uint8Array(await response.arrayBuffer());
  const extension = EXTENSIONS[response.headers.get("content-type")?.split(";")[0] ?? ""];
  if (!extension || bytes.length < 100 || bytes.length > MAX_BYTES) return undefined;
  return { url, extension, bytes };
}

async function icon(library: string, name: string): Promise<Logo | undefined> {
  const found = await image(`${library}${name}.svg`);
  if (!found) return undefined;
  const svg = new TextDecoder().decode(found.bytes);
  const themed = svg.includes("currentColor") ? svg : svg.replace("<svg", '<svg fill="currentColor"');
  return { ...found, bytes: new TextEncoder().encode(themed) };
}

async function huggingFace(owner: string): Promise<Logo | undefined> {
  for (const kind of ["organizations", "users"]) {
    const response = await get(`https://huggingface.co/api/${kind}/${owner}/overview`);
    if (!response?.ok) continue;
    const { avatarUrl } = (await response.json()) as { avatarUrl?: string };
    return avatarUrl ? image(avatarUrl) : undefined;
  }
}

async function siteIcon(website: string): Promise<Logo | undefined> {
  const response = await get(website);
  if (!response?.ok) return undefined;
  const links: { href: string; rank: number }[] = [];
  await new HTMLRewriter().on("link[rel~=icon], link[rel=apple-touch-icon]", {
    element(link) {
      const href = link.getAttribute("href");
      if (!href || link.getAttribute("media")?.includes("dark")) return;
      const size = Number.parseInt(link.getAttribute("sizes") ?? "") || (link.getAttribute("rel") === "apple-touch-icon" ? 180 : 16);
      links.push({ href: new URL(href, response.url).href, rank: /\.svg|svg\+xml/.test(href + link.getAttribute("type")) ? 1000 : size });
    },
  }).transform(response).text();
  links.push({ href: new URL("/favicon.svg", response.url).href, rank: 1 }, { href: new URL("/favicon.ico", response.url).href, rank: 0 });
  for (const { href } of links.sort((a, b) => b.rank - a.rank)) {
    const found = await image(href);
    if (found) return found;
  }
}

async function find(provider: CatalogProvider, rule = ""): Promise<Logo | undefined> {
  if (rule.startsWith("simple-icons/")) return icon(SIMPLE_ICONS, rule.slice("simple-icons/".length));
  const library = rule.startsWith("https://") ? undefined : await icon(LOBEHUB, rule || provider.id.replaceAll("-", ""));
  if (library) return library;
  const page = new URL(rule || provider.website);
  const owner = page.pathname.split("/")[1]!;
  if (page.hostname === "huggingface.co") return huggingFace(owner);
  if (page.hostname === "github.com") return image(`https://github.com/${owner}.png?size=128`);
  return await image(page.href) ?? siteIcon(page.href);
}

const { providers } = await loadCatalog();
const rules = TOML.parse(await Bun.file(path.join(import.meta.dir, "logos.toml")).text()) as Record<string, string | false>;
const existing = new Set([...new Glob("*").scanSync(LOGO_DIR)].map((file) => path.parse(file).name));
const missing: string[] = [];
await Promise.all(Object.values(providers).filter(({ id }) => !existing.has(id) && rules[id] !== false).map(async (provider) => {
  const logo = await find(provider, rules[provider.id] || undefined);
  if (!logo) return missing.push(provider.id);
  await Bun.write(path.join(LOGO_DIR, `${provider.id}.${logo.extension}`), logo.bytes);
  console.log(`${provider.id}: ${logo.url}`);
}));
if (missing.length) console.log(`No logo found: ${missing.sort().join(", ")}`);
