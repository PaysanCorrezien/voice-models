import { afterEach, expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { allModels, DATA_DIR, loadCatalog } from "../src/load.ts";
import { mapRequest } from "../packages/sdk/src/mapping.ts";
import { comparablePrice, totalPrice } from "../src/price.ts";
import { exampleOptions } from "../src/site/render.tsx";

const catalog = await loadCatalog();
const model = (provider: string, id: string) => catalog.providers[provider]!.models[id]!;
const small = "voxtral-small-transcribe-3-1";

let copy: string | undefined;
afterEach(async () => {
  if (copy) await rm(copy, { recursive: true });
  copy = undefined;
});

async function loadWith(edit: (text: string) => string) {
  copy = await mkdtemp(path.join(tmpdir(), "voice-models-"));
  await cp(DATA_DIR, copy, { recursive: true });
  const file = path.join(copy, "providers/mistral/models", `${small}.toml`);
  await Bun.write(file, edit(await Bun.file(file).text()));
  return loadCatalog(copy);
}

test("rejects a feature that is not in the registry", async () => {
  await expect(loadWith((text) => text.replace("[features.diarize]", "[features.diarise]"))).rejects.toThrow("diarise");
});

test("rejects a language that has no name", async () => {
  await expect(loadWith((text) => text.replace(/codes = \[/, 'codes = ["tl", '))).rejects.toThrow('language "tl"');
});

test("counts the languages a model lists", () => {
  const { languages } = model("soniox", "stt-rt-v6");
  expect(languages!.count).toBe(languages!.codes!.length);
  expect(languages!.codes).toContain("fr");
});

test("rejects a claim without a listed source", async () => {
  await expect(loadWith((text) => text.replace('source = "pricing"', 'source = "blog"'))).rejects.toThrow('unknown source "blog"');
});

test("rejects a field that sits inside another feature's field", async () => {
  await expect(loadWith((text) => text.replace(/\[features\.diarize\][^[]*/, `[features.diarize]
source = "pricing"
field = { path = "context_bias.speakers" }

`))).rejects.toThrow('sits inside field "context_bias"');
});

test("key terms and prompt share Mistral's context_bias", () => {
  const { request } = mapRequest(model("mistral", small), { keyterms: ["Brassica"], prompt: "A botany lecture." });
  expect(request.context_bias).toEqual(["Brassica", "A botany lecture."]);
});

test("key terms and prompt share a text field", () => {
  expect(mapRequest(model("openai", "whisper-1"), { keyterms: ["Brassica", "Kew"], prompt: "A botany lecture." }).request.prompt).toBe("Brassica, Kew\nA botany lecture.");
});

test("a language and candidate languages share one list", () => {
  expect(mapRequest(model("soniox", "stt-rt-v6"), { language: "fr", languages: ["fr", "en"] }).request.language_hints).toEqual(["fr", "en"]);
});

test("reports a value the model does not accept", () => {
  const { request, unsupported } = mapRequest(model("mistral", small), { timestampGranularities: ["word"] });
  expect(unsupported).toEqual(["timestampGranularities"]);
  expect(request).toEqual({});
});

test("always sends a model's constant parameters", () => {
  expect(mapRequest(model("deepgram", "nova-3-multilingual"), {}).request.language).toBe("multi");
});

test("every model accepts its own example request", () => {
  for (const entry of allModels(catalog)) {
    expect({ id: entry.id, unsupported: mapRequest(entry, exampleOptions(catalog, entry)).unsupported }).toEqual({ id: entry.id, unsupported: [] });
  }
});

test("compares prices in one unit and adds feature costs", () => {
  expect(comparablePrice("stt", { amount: 0.004, unit: "minute" })).toBeCloseTo(0.24);
  expect(comparablePrice("tts", { amount: 0.6, unit: "hour" })).toBeCloseTo(10);
  expect(totalPrice(0.2, [{ perHour: 0.05 }, { percent: 20 }])).toBeCloseTo(0.29);
});
