import { VoiceModelsError } from "./error.ts";
import type { Feature, ModelType, ProviderMap } from "./generated.ts";

export type HeadersInput = Headers | Record<string, string> | [string, string][];

export interface ClientOptions {
  readonly baseUrl: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly headers?: HeadersInput;
}

export interface CallOptions {
  readonly signal?: AbortSignal;
  readonly headers?: HeadersInput;
}

export function make(options: ClientOptions) {
  const base = options.baseUrl.endsWith("/") ? options.baseUrl : `${options.baseUrl}/`;

  async function get<T>(file: string, call: CallOptions = {}): Promise<T> {
    const headers = new Headers(options.headers);
    new Headers(call.headers).forEach((value, key) => headers.set(key, value));
    let response: Response;
    let text: string;
    try {
      response = await (options.fetch ?? globalThis.fetch)(new URL(file, base), { headers, signal: call.signal ?? null });
      text = await response.text();
    } catch (cause) {
      throw new VoiceModelsError("Transport", { cause });
    }
    if (!response.ok) throw new VoiceModelsError("UnexpectedStatus", { cause: { status: response.status } });
    try {
      return JSON.parse(text) as T;
    } catch (cause) {
      throw new VoiceModelsError("MalformedResponse", { cause });
    }
  }

  return {
    providers: <T extends ModelType = ModelType>({ type, ...call }: CallOptions & { readonly type?: T } = {}) =>
      get<ProviderMap<T>>(type ? `${type}.json` : "api.json", call),
    languages: (call?: CallOptions) => get<Record<string, string>>("languages.json", call),
    features: (call?: CallOptions) => get<Feature[]>("features.json", call),
  };
}

export type VoiceModelsClient = ReturnType<typeof make>;
