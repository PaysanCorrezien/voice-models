# Voice models

An open-source database of speech-to-text and text-to-speech models: prices, languages, features, and the request field each provider uses for each feature.

## Use it

```sh
bun install
bun run dev
```

This serves the site at http://localhost:4400 and rebuilds it when a file in `data/` changes.

The same data is available as JSON:

| File | Content |
| --- | --- |
| `/api.json` | Every provider and its models |
| `/stt.json` | Speech-to-text models only |
| `/tts.json` | Text-to-speech models only |
| `/features.json` | The shared feature names |

## Shared feature names

Providers name the same thing differently. Key terms are `keyterm` at Deepgram, `keyterms_prompt` at AssemblyAI and `context_bias` at Mistral. Here the feature is always `keyterms`, and each model records where the value goes:

```json
"keyterms": {
  "supported": true,
  "field": { "path": "context_bias", "as": "list" },
  "source": "https://docs.mistral.ai/..."
}
```

`src/mapping.ts` turns shared names into a provider's request fields. It makes no network calls.

## Data

```
data/features.toml                        shared feature names
data/providers/<provider>/provider.toml   links, sources and default field names
data/providers/<provider>/models/*.toml   one file per model and price
```

- Every price and feature names its source. If the provider doesn't document something, leave it out. The site shows it as `?`.
- Use `supported = false` only when the provider says the feature is missing.
- A model with two prices has two files. `modelId` holds the name to send when it differs from the file name.
- `addOn` is the extra cost of switching a feature on, per hour or as a percentage.

`bun run check` validates the data, checks types and runs the tests.

## Credits

The design is adapted from [models.dev](https://models.dev). See [NOTICE](NOTICE).
