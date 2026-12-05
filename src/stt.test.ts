import { expect, test } from "bun:test";
import { buildSessionConfig, isSttModel } from "./stt.ts";

test("gpt-live-transcribe gets no turn detection and plural languages", () => {
  expect(buildSessionConfig("gpt-live-transcribe").audio.input).toEqual({
    transcription: { model: "gpt-live-transcribe", languages: ["ja"] },
    turn_detection: null,
  });
});

test("the gpt-4o models use server VAD", () => {
  expect(buildSessionConfig("gpt-4o-transcribe").audio.input).toEqual({
    transcription: { model: "gpt-4o-transcribe", language: "ja" },
    turn_detection: { type: "server_vad", silence_duration_ms: 400 },
  });
});

test("unknown models are rejected", () => {
  expect(isSttModel("gpt-4o-transcribe")).toBe(true);
  expect(isSttModel("whisper-9")).toBe(false);
  expect(isSttModel(undefined)).toBe(false);
});
