import { expect, test } from "bun:test";
import {
  emptySession,
  finalLatency,
  interimLatency,
  median,
  reduceSession,
  type SessionAction,
} from "./session.ts";

const run = (actions: SessionAction[]) => actions.reduce(reduceSession, emptySession());

test("an utterance is measured from the speaker's own voice clock", () => {
  const { utterances } = run([
    { type: "voice", speaker: "other", event: { type: "start", at: 1000 } },
    { type: "voice", speaker: "self", event: { type: "start", at: 1100 } },
    {
      type: "transcript",
      event: { type: "interim", utteranceId: "other:a", speaker: "other", text: "導入に", at: 1700 },
    },
    {
      type: "transcript",
      event: { type: "interim", utteranceId: "other:a", speaker: "other", text: "導入にどれ", at: 2000 },
    },
    { type: "voice", speaker: "other", event: { type: "end", at: 3000 } },
    {
      type: "transcript",
      event: { type: "final", utteranceId: "other:a", speaker: "other", text: "導入にどれくらい", at: 3800 },
    },
  ]);

  expect(utterances).toHaveLength(1);
  expect(utterances[0]).toMatchObject({ text: "導入にどれくらい", final: true, speaker: "other" });
  expect(interimLatency(utterances[0]!)).toBe(700);
  expect(finalLatency(utterances[0]!)).toBe(800);
});

test("a final result with no interim still counts its first text", () => {
  const { utterances } = run([
    { type: "voice", speaker: "self", event: { type: "start", at: 0 } },
    { type: "voice", speaker: "self", event: { type: "end", at: 2000 } },
    {
      type: "transcript",
      event: { type: "final", utteranceId: "self:a", speaker: "self", text: "はい", at: 2600 },
    },
  ]);

  expect(interimLatency(utterances[0]!)).toBe(2600);
  expect(finalLatency(utterances[0]!)).toBe(600);
});

test("the end is unknown while the speaker is still talking", () => {
  const { utterances } = run([
    { type: "voice", speaker: "self", event: { type: "start", at: 0 } },
    {
      type: "transcript",
      event: { type: "final", utteranceId: "self:a", speaker: "self", text: "はい", at: 900 },
    },
  ]);

  expect(finalLatency(utterances[0]!)).toBeUndefined();
});

test("a transcription error names the speaker", () => {
  const { errors } = run([
    { type: "transcript", event: { type: "error", speaker: "other", message: "切れました" } },
  ]);

  expect(errors).toEqual(["相手: 切れました"]);
});

test("median", () => {
  expect(median([])).toBeUndefined();
  expect(median([300, 100, 200])).toBe(200);
  expect(median([100, 200, 300, 400])).toBe(250);
});
