export type VoiceModelsErrorReason = "Transport" | "UnexpectedStatus" | "MalformedResponse";

export class VoiceModelsError extends Error {
  override readonly name = "VoiceModelsError";
  readonly reason: VoiceModelsErrorReason;

  constructor(reason: VoiceModelsErrorReason, options?: ErrorOptions) {
    super(reason, options);
    this.reason = reason;
  }
}
