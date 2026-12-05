// What the browser and the Worker both need to know about the speech-to-text models.

export const STT_MODELS = [
  "gpt-live-transcribe",
  "gpt-4o-transcribe",
  "gpt-4o-mini-transcribe",
] as const;

export type SttModel = (typeof STT_MODELS)[number];

export const isSttModel = (value: unknown): value is SttModel =>
  STT_MODELS.some((model) => model === value);

// gpt-live-transcribe has no server-side turn detection: the browser finds the
// end of speech and commits the audio buffer itself.
export const usesClientVad = (model: SttModel): boolean => model === "gpt-live-transcribe";

export const SERVER_VAD_SILENCE_MS = 400;

// The session that the ephemeral token is bound to.
export function buildSessionConfig(model: SttModel) {
  if (usesClientVad(model)) {
    return {
      type: "transcription",
      audio: {
        input: {
          // This model takes `languages`, and rejects the singular `language`.
          transcription: { model, languages: ["ja"] },
          turn_detection: null,
        },
      },
    };
  }
  return {
    type: "transcription",
    audio: {
      input: {
        transcription: { model, language: "ja" },
        turn_detection: { type: "server_vad", silence_duration_ms: SERVER_VAD_SILENCE_MS },
      },
    },
  };
}
