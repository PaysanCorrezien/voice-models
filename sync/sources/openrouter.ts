import { type Listing, round, type SyncSource } from "../types.ts";

const URL = "https://openrouter.ai/api/v1/models?output_modalities=all";
const PRICED_PER_HOUR = new Set(["microsoft"]);
const PRICED_BY_A_HOST = /^(nvidia|canopylabs|sesame|hexgrad)\/|^qwen\/qwen3-/;

interface Entry {
  id: string;
  name: string;
  hugging_face_id?: string | null;
  architecture: { output_modalities: string[] };
  pricing: { prompt: string; completion?: string };
}

export const openrouter: SyncSource = {
  id: "openrouter",
  urls: [URL],
  translate([page]) {
    const entries: Entry[] = JSON.parse(page!).data;
    return entries.flatMap((entry): Listing[] => {
      const [provider, id] = entry.id.split("/") as [string, string];
      const [output] = entry.architecture.output_modalities;
      if (id.includes(":") || entry.hugging_face_id || (output !== "transcription" && output !== "speech")) return [];
      const stt = output === "transcription";
      const rate = Number(entry.pricing.prompt);
      const flat = !PRICED_BY_A_HOST.test(entry.id) && rate > 0 && !Number(entry.pricing.completion);
      const amount = stt ? rate * (PRICED_PER_HOUR.has(provider) ? 1 : 3600) : rate * 1_000_000;
      return [{
        provider,
        name: entry.name.replace(/^[^:]+: /, ""),
        id,
        type: stt ? "stt" : "tts",
        modes: ["batch"],
        source: `https://openrouter.ai/${entry.id}`,
        ...(flat && {
          price: { amount: round(Number(amount.toFixed(4))), unit: stt ? "hour" : "million_characters", source: `https://openrouter.ai/${entry.id}` },
        }),
      }];
    });
  },
};
