// The state of one capture session: the utterances on screen, and the times
// needed to judge the latency targets.

import type { Speaker, TranscriptEvent } from "./transcript.ts";
import type { VadEvent } from "./vad.ts";

export interface Utterance {
  id: string;
  speaker: Speaker;
  text: string;
  final: boolean;
  speechStartAt?: number; // local VAD: first loud frame
  speechEndAt?: number; // local VAD: last loud frame
  firstInterimAt?: number;
  finalAt?: number;
}

interface VoiceClock {
  speaking: boolean;
  startAt?: number;
  endAt?: number;
}

export interface Session {
  utterances: Utterance[];
  voice: Record<Speaker, VoiceClock>;
  errors: string[];
}

export const emptySession = (): Session => ({
  utterances: [],
  voice: { self: { speaking: false }, other: { speaking: false } },
  errors: [],
});

export type SessionAction =
  | { type: "transcript"; event: TranscriptEvent }
  | { type: "voice"; speaker: Speaker; event: VadEvent }
  | { type: "error"; message: string }
  | { type: "reset" };

const label = (speaker: Speaker) => (speaker === "self" ? "自分" : "相手");

export function reduceSession(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case "reset":
      return emptySession();
    case "error":
      return { ...session, errors: [...session.errors, action.message] };
    case "voice": {
      const clock: VoiceClock =
        action.event.type === "start"
          ? { speaking: true, startAt: action.event.at }
          : { ...session.voice[action.speaker], speaking: false, endAt: action.event.at };
      return { ...session, voice: { ...session.voice, [action.speaker]: clock } };
    }
    case "transcript": {
      const { event } = action;
      if (event.type === "error") {
        return {
          ...session,
          errors: [...session.errors, `${label(event.speaker)}: ${event.message}`],
        };
      }
      const clock = session.voice[event.speaker];
      const known = session.utterances.find((utterance) => utterance.id === event.utteranceId);
      const base: Utterance = known ?? {
        id: event.utteranceId,
        speaker: event.speaker,
        text: "",
        final: false,
        firstInterimAt: event.at,
        ...(clock.startAt === undefined ? {} : { speechStartAt: clock.startAt }),
      };
      const next: Utterance =
        event.type === "interim"
          ? { ...base, text: event.text }
          : {
              ...base,
              text: event.text,
              final: true,
              finalAt: event.at,
              // While the speaker is still talking, the end is not known yet.
              ...(clock.speaking || clock.endAt === undefined ? {} : { speechEndAt: clock.endAt }),
            };
      return {
        ...session,
        utterances: known
          ? session.utterances.map((utterance) => (utterance === known ? next : utterance))
          : [...session.utterances, next],
      };
    }
  }
}

// Speech start to the first text on screen. Target: 1000 ms.
export const interimLatency = (utterance: Utterance): number | undefined =>
  utterance.speechStartAt === undefined || utterance.firstInterimAt === undefined
    ? undefined
    : utterance.firstInterimAt - utterance.speechStartAt;

// Speech end to the final text. This is the part of the 2000 ms suggestion
// budget that transcription uses up.
export const finalLatency = (utterance: Utterance): number | undefined =>
  utterance.speechEndAt === undefined || utterance.finalAt === undefined
    ? undefined
    : utterance.finalAt - utterance.speechEndAt;

export function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted[middle - 1];
  if (upper === undefined) return undefined;
  return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}
