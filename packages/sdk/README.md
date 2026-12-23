# @voice-models/sdk

Typed client for the voice-models catalogue. It has no dependencies, and it reads the catalogue only: it does not call speech providers.

Install it from the `.tgz` file in a release. The package is not on npm, and the catalogue has no public address, so the client needs a `baseUrl`. The [snapshot](#work-offline) needs none.

## Read the catalogue

```ts
import { VoiceModels } from "@voice-models/sdk";

const client = VoiceModels.make({ baseUrl: "http://localhost:4400" });

const providers = await client.providers();              // /api.json
const speechToText = await client.providers({ type: "stt" }); // /stt.json
const features = await client.features();                // /features.json
const languages = await client.languages();              // /languages.json
```

Each call makes one `GET` request and caches nothing. All methods accept `signal` and `headers`, and `make` accepts a custom `fetch`.

A failed call throws `VoiceModelsError`. Its `reason` is `Transport`, `UnexpectedStatus` or `MalformedResponse`, and `cause` holds the details.

## Work offline

```ts
import { providers, features, languages } from "@voice-models/sdk/snapshot";
```

The snapshot is the whole catalogue as it was when the package was built. Importing the client does not load it.

## Map a request

```ts
import { mapRequest } from "@voice-models/sdk";

const model = speechToText.mistral!.models["voxtral-small-transcribe-3-1"]!;

mapRequest(model, { keyterms: ["Brassica"], diarize: true });
// request:     { context_bias: ["Brassica"], diarize: true, timestamp_granularities: ["segment"] }
// unsupported: options this model does not accept
// unmapped:    options it supports, but whose request field is not recorded
// alwaysOn:    options it applies without being asked
// inText:      syntax to write inside the text
```

The request includes `timestamp_granularities` because Mistral requires it with `diarize`. The catalogue records such extra fields, and `mapRequest` adds them.

The options are typed by the model's type. Some features, such as `tools` or `turnDetection`, take the provider's own value.

## Develop

`bun run generate` writes `src/generated.ts` from the schemas and `data/features.toml`, and `src/snapshot.js` from the data. `bun run build` does the same and compiles `dist/`.
