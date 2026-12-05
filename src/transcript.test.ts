import { expect, test } from "bun:test";
import { TranscriptAssembler } from "./transcript.ts";

const DELTA = "conversation.item.input_audio_transcription.delta";
const COMPLETED = "conversation.item.input_audio_transcription.completed";

test("deltas accumulate into interim text, and completion replaces it", () => {
  const assembler = new TranscriptAssembler("other");

  expect(assembler.handle({ type: DELTA, item_id: "i1", delta: "導入に" }, 10)).toEqual([
    { type: "interim", utteranceId: "other:i1", speaker: "other", text: "導入に", at: 10 },
  ]);
  expect(assembler.handle({ type: DELTA, item_id: "i1", delta: "どれくらい" }, 20)).toEqual([
    { type: "interim", utteranceId: "other:i1", speaker: "other", text: "導入にどれくらい", at: 20 },
  ]);
  expect(
    assembler.handle({ type: COMPLETED, item_id: "i1", transcript: " 導入にどれくらいかかりますか？ " }, 30),
  ).toEqual([
    {
      type: "final",
      utteranceId: "other:i1",
      speaker: "other",
      text: "導入にどれくらいかかりますか？",
      at: 30,
    },
  ]);
});

test("interleaved items keep their own text", () => {
  const assembler = new TranscriptAssembler("self");
  assembler.handle({ type: DELTA, item_id: "a", delta: "はい" }, 1);
  assembler.handle({ type: DELTA, item_id: "b", delta: "標準" }, 2);

  expect(assembler.handle({ type: DELTA, item_id: "a", delta: "、" }, 3)[0]).toMatchObject({
    utteranceId: "self:a",
    text: "はい、",
  });
});

test("committed silence produces nothing", () => {
  const assembler = new TranscriptAssembler("self");

  expect(assembler.handle({ type: COMPLETED, item_id: "a", transcript: "  " }, 1)).toEqual([]);
});

test("errors carry the service's message", () => {
  const assembler = new TranscriptAssembler("other");

  expect(assembler.handle({ type: "error", error: { message: "invalid model" } }, 1)).toEqual([
    { type: "error", speaker: "other", message: "invalid model" },
  ]);
});

test("events that are not about transcription are ignored", () => {
  const assembler = new TranscriptAssembler("other");

  expect(assembler.handle({ type: "input_audio_buffer.committed", item_id: "a" }, 1)).toEqual([]);
  expect(assembler.handle("garbage", 1)).toEqual([]);
});
