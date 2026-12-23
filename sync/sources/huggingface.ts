import type { ModelType } from "../../src/schema.ts";
import { isDate, type Listing, type SyncSource } from "../types.ts";

interface Repo {
  id: string;
  createdAt: string;
  cardData?: { language?: string | string[] };
}

const BASE: Record<string, string> = { tl: "fil", nb: "no", nn: "no", cmn: "zh", ckb: "ku", kmr: "ku", mhr: "chm", jw: "jv", iw: "he" };
function baseLanguage(code: string): string {
  const base = code.split("-")[0]!;
  return BASE[base] ?? base;
}

export function huggingface(repos: Record<ModelType, string[]>, live: string[]): SyncSource {
  const wanted = Object.entries(repos).flatMap(([type, ids]) => ids.map((id) => ({ id, type: type as ModelType })));
  return {
    id: "huggingface",
    urls: wanted.map(({ id }) => `https://huggingface.co/api/models/${id}`),
    translate(pages) {
      return pages.map((page, index): Listing => {
        const repo: Repo = JSON.parse(page);
        const { id, type } = wanted[index]!;
        const [provider, name] = id.split("/") as [string, string];
        const source = `https://huggingface.co/${id}`;
        const codes = [repo.cardData?.language ?? []].flat().filter((code) => /^[a-z]{2,3}(-[A-Za-z]+)?$/.test(code)).map(baseLanguage);
        return {
          provider,
          name,
          id: name.toLowerCase(),
          type,
          modes: type === "s2s" || live.includes(id) ? ["realtime"] : ["batch"],
          released: isDate(repo.createdAt),
          openWeights: true,
          weights: source,
          source,
          ...(codes.length > 0 && { languages: { codes: [...new Set(codes)].sort(), source } }),
        };
      });
    },
  };
}
