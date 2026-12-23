# Voice models

An open-source database of voice models: speech to text, text to speech, and speech to speech. It records prices, languages, features, and the request field each provider uses for each feature.

**Site:** https://paysancorrezien.github.io/voice-models/ · **Data:** https://paysancorrezien.github.io/voice-models/api.json

## Use it in a project

Read the JSON straight from the site, and keep a copy instead of fetching it on every request:

```sh
curl https://paysancorrezien.github.io/voice-models/api.json
```

Or install a release, which needs no network.

Each [release](../../releases) has two files:

- `voice-models-sdk-<version>.tgz`: the TypeScript package, with the whole catalogue inside. It works offline.
- `voice-models-json-<version>.tar.gz`: the JSON files below and the logos, for any other language.

```sh
gh release download v1.0.1 --repo PaysanCorrezien/voice-models --pattern "*.tgz" --dir vendor
npm install ./vendor/voice-models-sdk-1.0.1.tgz
```

```ts
import { mapRequest } from "@voice-models/sdk";
import { providers } from "@voice-models/sdk/snapshot";

const model = providers.mistral!.models["voxtral-small-transcribe-3-1"]!;
mapRequest(model, { keyterms: ["Brassica"], diarize: true }).request;
```

## Run the site

```sh
bun install
bun run dev
```

This serves the site at http://localhost:4400 and rebuilds it when a file in `data/` changes.

The same data is available as JSON, here and on the public site:

| File | Content |
| --- | --- |
| `/api.json` | Every provider and its models |
| `/stt.json`, `/tts.json`, `/s2s.json` | The same, for one type of model |
| `/features.json` | The shared feature names |
| `/languages.json` | The name of each language code |
| `/logos/<file>` | Provider logos |

[`packages/sdk`](packages/sdk) is a typed TypeScript client for these files. It is generated from the schemas and the data.

## Shared feature names

Providers name the same thing differently. Key terms are `keyterm` at Deepgram, `keyterms_prompt` at AssemblyAI and `context_bias` at Mistral. Here the feature is always `keyterms`, and each model records where the value goes:

```json
"keyterms": {
  "supported": true,
  "field": { "path": "context_bias", "as": "list" },
  "source": "https://docs.mistral.ai/..."
}
```

`mapRequest` in the SDK turns shared names into a provider's request fields. It makes no network calls.

To add a feature, add it to `data/features.toml`. The site's filters and the SDK's types follow from that file.

## Data

```
data/features.toml                        shared feature names, groups and filters
data/languages.toml                       the name of each language code
data/providers/<provider>/provider.toml   links, sources and default field names
data/providers/<provider>/models/*.toml   one file per model and price
data/logos/                               one logo per provider
```

- Every price and feature names its source. If the docs don’t mention something, `[undocumented]` links the page that was read, and the site shows "–". A field that is in neither place has not been researched, and the site says so. See [RESEARCH.md](RESEARCH.md).
- A model is listed only if it has a price or open weights, at least one documented feature, and fewer than 10 unresearched fields. `sync/rules.toml` keeps the others out.
- Use `supported = false` only when the provider says the feature is missing.
- A model with two prices has two files. `modelId` is the name to send to the provider, and it is only there when confirmed. The file name (`id`) is our own key: don't send it. Each confirmed name has its quote in `sync/claims/<provider>-ids.toml`. For open weights without one, it is the Hugging Face repository.
- A `modelId` with `<voice>` or `<language>` in it is a pattern to fill in. For Amazon Polly it is the `Engine` value.
- A feature only one provider offers goes in the model's `[other]` section, with its own name and description. The model page lists it under the shared features, so nothing is left out to fit the shared list.
- `languages.codes` lists every language a model supports. A model has a bare `count` only when its maker gives a number without a list, and the language filter leaves those models out.
- Dialects, accents and scripts count as one language, so a count can be lower than the maker’s. Cantonese (`yue`) is kept apart from Chinese (`zh`).
- `addOn` is the extra cost of switching a feature on, per hour or as a percentage.
- For models found on Hugging Face, `released` is the date the repository was created.

### Prices

The site shows one unit per type, and marks converted prices with `≈`:

- Speech to text: dollars per hour of audio.
- Text to speech: dollars per million characters. Prices per minute are converted at 1,000 characters a minute.
- Speech to speech: dollars per hour of conversation, with the user and the model each speaking half the time.

Every price is the provider's standard rate: pay as you go or, where there are only plans, the cheapest paid plan. Promotions, volume discounts and negotiated rates are left out.

## Sync

```sh
bun run sync
```

This finds new models on Artificial Analysis, OpenRouter and Hugging Face, fills in missing dates, prices, languages and weights, and downloads missing logos. It never replaces a value written by hand: `synced` in a model file lists the fields it may update. `sync/rules.toml` maps each source's names to ours and lists the Hugging Face repositories to follow.

Features are not synced, because no source publishes them. They come from each provider's documentation.

Every push to `main` runs `bun run check` and publishes the site to GitHub Pages. `BASE_PATH` is the folder the site is served from.

`bun run check` regenerates the SDK, validates the data, checks types, runs the tests, and builds the site and the SDK.

## Credits

The design is adapted from [models.dev](https://models.dev). See [NOTICE](NOTICE).
