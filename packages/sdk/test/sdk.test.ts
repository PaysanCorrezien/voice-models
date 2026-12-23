import { expect, test } from "bun:test";
import path from "node:path";
import { allModels, loadCatalog } from "../../../src/load.ts";
import { render, SRC } from "../script/generate.ts";
import { mapRequest, VoiceModels, VoiceModelsError } from "../src/index.ts";

const catalog = await loadCatalog();

function clientReturning(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond(String(url), init);
  }) as unknown as typeof globalThis.fetch;
  return { calls, client: VoiceModels.make({ baseUrl: "https://catalogue.test/voice", fetch, headers: { "x-a": "1", "x-b": "1" } }) };
}

test("requests one file per call and keeps a base path", async () => {
  const { calls, client } = clientReturning(() => Response.json({}));
  await client.providers();
  await client.providers({ type: "stt", headers: { "x-b": "2" } });
  await client.features();
  expect(calls.map((call) => call.url)).toEqual(["api.json", "stt.json", "features.json"].map((file) => `https://catalogue.test/voice/${file}`));
  expect(Object.fromEntries(new Headers(calls[1]!.init.headers))).toEqual({ "x-a": "1", "x-b": "2" });
});

test("reports each failure with one error type", async () => {
  const reason = (respond: () => Response) => clientReturning(respond).client.providers().then(() => undefined, (error) => {
    expect(error).toBeInstanceOf(VoiceModelsError);
    return [error.reason, error.cause?.status];
  });
  expect(await reason(() => { throw new Error("offline"); })).toEqual(["Transport", undefined]);
  expect(await reason(() => new Response("", { status: 503 }))).toEqual(["UnexpectedStatus", 503]);
  expect(await reason(() => new Response("<html>"))).toEqual(["MalformedResponse", undefined]);
});

test("the committed types match the schemas and the feature registry", async () => {
  expect(await Bun.file(path.join(SRC, "generated.ts")).text()).toBe((await render())["generated.ts"]);
});

test("the client bundles without packages or the snapshot", async () => {
  const result = await Bun.build({ entrypoints: [path.join(SRC, "index.ts")], packages: "external" });
  const output = await result.outputs[0]!.text();
  expect(output).not.toMatch(/^import /m);
  expect(output.length).toBeLessThan(20_000);
});

test("writes lists and pairs in each provider's shape", () => {
  const support = (field: object) => ({ supported: true, always: false, evidence: "documented" as const, source: "", field: { as: "value" as const, path: "terms", ...field } });
  const send = (field: object, options: object) => mapRequest({ type: "stt", features: { keyterms: support(field), contextFacts: support(field) } }, options).request.terms;
  expect(send({ item: "value" }, { keyterms: ["a", "b"] })).toEqual([{ value: "a" }, { value: "b" }]);
  expect(send({ separator: "," }, { keyterms: ["a", "b"] })).toBe("a,b");
  expect(send({ json: true }, { keyterms: ["a"] })).toBe('["a"]');
  expect(send({ pair: { key: "key", value: "value" } }, { contextFacts: { domain: "law" } })).toEqual([{ key: "domain", value: "law" }]);
});

test("the snapshot holds the whole catalogue and maps requests offline", async () => {
  const { providers, features } = await import("../src/snapshot.js");
  expect<unknown>(features).toEqual(catalog.features);
  expect(Object.values(providers).flatMap((provider) => Object.keys(provider.models))).toHaveLength(allModels(catalog).length);
  const model = providers.mistral!.models["voxtral-small-transcribe-3-1"]!;
  if (model.type !== "stt") throw new Error("expected a speech to text model");
  expect(mapRequest(model, { keyterms: ["Brassica"], diarize: undefined }).request).toEqual({ context_bias: ["Brassica"] });
});
