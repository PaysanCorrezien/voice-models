import { isDate, type Listing, round, type SyncSource } from "../types.ts";

const SITE = "https://artificialanalysis.ai";

interface Named { name: string; shortName?: string; slug?: string }
interface Entry {
  name: string;
  displayName?: string;
  shortName?: string;
  hostsUrl?: string;
  host: Named;
  pricePer1kMinutes?: number | null;
  pricePer1mCharacters?: number | null;
  pricePerHourInput?: number | null;
  pricePerHourOutput?: number | null;
  isRepresentative?: boolean;
  model: Named & { releaseDate?: string | null; openWeights?: boolean | null; openSource?: boolean | null; isOpenWeights?: boolean | null };
}

function streamedText(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)]
    .map((match) => JSON.parse(match[1]!)[1])
    .filter((part) => typeof part === "string")
    .join("");
}

function objectAt(text: string, start: number): string {
  let depth = 0;
  let quoted = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === "\\") index++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return text.slice(start, index + 1);
  }
  throw new Error("Artificial Analysis: unfinished object");
}

export function hostModels(html: string): Entry[] {
  const text = streamedText(html);
  const entries = new Map<string, Entry>();
  for (const match of text.matchAll(/\{"id":"[0-9a-f-]{36}","name":/g)) {
    const raw = objectAt(text, match.index);
    if (!/"price(Per1kMinutes|Per1mCharacters|PerHourInput)"/.test(raw)) continue;
    const entry = JSON.parse(raw);
    if (entry.host?.name && entry.model?.name) entries.set(entry.id, entry);
  }
  if (entries.size === 0) throw new Error("Artificial Analysis: the page format changed, no models found");
  return [...entries.values()];
}

const slug = (entry: Entry) => entry.host.slug ?? entry.host.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const artificialAnalysis: SyncSource = {
  id: "artificial-analysis",
  urls: ["/speech-to-text/non-streaming", "/speech-to-text/streaming", "/text-to-speech/models", "/speech-to-speech"].map((path) => SITE + path),
  translate([batch, streaming, speech, conversation]) {
    const stt = (html: string, mode: "batch" | "realtime") => hostModels(html).map((entry): Listing => ({
      provider: slug(entry),
      name: entry.displayName ?? entry.name,
      type: "stt",
      modes: [mode],
      released: isDate(entry.model.releaseDate),
      openWeights: entry.model.openWeights ?? undefined,
      source: entry.hostsUrl ? SITE + entry.hostsUrl : SITE,
      ...(entry.pricePer1kMinutes && {
        price: { amount: Number(((entry.pricePer1kMinutes * 60) / 1000).toPrecision(3)), unit: "hour", source: entry.hostsUrl ? SITE + entry.hostsUrl : SITE },
      }),
    }));
    const tts = hostModels(speech!).map((entry): Listing => ({
      provider: slug(entry),
      name: entry.model.name,
      type: "tts",
      modes: ["batch"],
      released: isDate(entry.model.releaseDate),
      openWeights: entry.model.isOpenWeights ?? entry.model.openWeights ?? undefined,
      source: "artificial-analysis-tts",
      ...(entry.pricePer1mCharacters && {
        price: { amount: round(entry.pricePer1mCharacters), unit: "million_characters", source: "artificial-analysis-tts" },
      }),
    }));
    const s2s = hostModels(conversation!).map((entry): Listing => ({
      provider: slug(entry),
      name: entry.model.name,
      type: "s2s",
      modes: ["realtime"],
      openWeights: entry.model.openSource ?? undefined,
      source: "artificial-analysis-s2s",
      ...(entry.pricePerHourInput && entry.pricePerHourOutput && {
        price: { amount: round(entry.pricePerHourInput), outputAmount: round(entry.pricePerHourOutput), unit: "hour", source: "artificial-analysis-s2s" },
      }),
    }));
    return [...stt(batch!, "batch"), ...stt(streaming!, "realtime"), ...tts, ...s2s];
  },
};
