// The boundary between a transcription service and the rest of the app. The
// screen and the suggestion step only ever see TranscriptEvent.

export type Speaker = "self" | "other";

export type TranscriptEvent =
  | { type: "interim"; utteranceId: string; speaker: Speaker; text: string; at: number }
  | { type: "final"; utteranceId: string; speaker: Speaker; text: string; at: number }
  | { type: "error"; speaker: Speaker; message: string };

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;

const text = (value: unknown, key: string): string => {
  const found = field(value, key);
  return typeof found === "string" ? found : "";
};

// Turns the OpenAI Realtime server events of one audio stream into
// TranscriptEvents. Deltas are pieces, so this keeps the text so far per item.
export class TranscriptAssembler {
  readonly #speaker: Speaker;
  readonly #partial = new Map<string, string>();

  constructor(speaker: Speaker) {
    this.#speaker = speaker;
  }

  handle(raw: unknown, at: number): TranscriptEvent[] {
    const speaker = this.#speaker;
    const itemId = text(raw, "item_id");
    const utteranceId = `${speaker}:${itemId}`;

    switch (field(raw, "type")) {
      case "conversation.item.input_audio_transcription.delta": {
        const soFar = (this.#partial.get(itemId) ?? "") + text(raw, "delta");
        this.#partial.set(itemId, soFar);
        return soFar ? [{ type: "interim", utteranceId, speaker, text: soFar, at }] : [];
      }
      case "conversation.item.input_audio_transcription.completed": {
        this.#partial.delete(itemId);
        const transcript = text(raw, "transcript").trim();
        // Silence that was committed comes back as an empty transcript.
        return transcript ? [{ type: "final", utteranceId, speaker, text: transcript, at }] : [];
      }
      case "conversation.item.input_audio_transcription.failed":
      case "error": {
        const message = text(field(raw, "error"), "message") || JSON.stringify(raw);
        return [{ type: "error", speaker, message }];
      }
      default:
        return [];
    }
  }
}
