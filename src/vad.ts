// Voice activity detection in the browser. It has two jobs: it gives the
// latency measurements a clock that does not depend on the transcription
// service, and it tells us when to commit audio for models without their own
// turn detection.

export type VadEvent = { type: "start"; at: number } | { type: "end"; at: number };

export interface VadOptions {
  threshold: number; // RMS level above which a frame counts as speech
  startMs: number; // how long it must stay loud before speech begins
  hangMs: number; // how long it must stay quiet before speech ends
}

export const DEFAULT_VAD: VadOptions = { threshold: 0.015, startMs: 60, hangMs: 500 };

// The decision itself, kept free of Web Audio so that it can be tested.
// `start.at` is the first loud frame and `end.at` is the last loud frame, so
// neither includes the time spent waiting to be sure.
export class VadMachine {
  readonly #options: VadOptions;
  #speaking = false;
  #loudSince: number | null = null;
  #lastLoud = 0;

  constructor(options: VadOptions) {
    this.#options = options;
  }

  push(rms: number, at: number): VadEvent[] {
    const loud = rms >= this.#options.threshold;
    if (loud) {
      this.#loudSince ??= at;
      this.#lastLoud = at;
      if (!this.#speaking && at - this.#loudSince >= this.#options.startMs) {
        this.#speaking = true;
        return [{ type: "start", at: this.#loudSince }];
      }
      return [];
    }
    if (!this.#speaking) {
      this.#loudSince = null;
      return [];
    }
    if (at - this.#lastLoud >= this.#options.hangMs) {
      this.#speaking = false;
      this.#loudSince = null;
      return [{ type: "end", at: this.#lastLoud }];
    }
    return [];
  }
}

// Runs a VadMachine on a live stream. The level is measured in an
// AudioWorklet, because timers on the main thread slow down while the user
// is looking at the Meet window.
export async function watchVoice(
  context: AudioContext,
  stream: MediaStream,
  options: VadOptions,
  onEvent: (event: VadEvent) => void,
  onLevel: (rms: number) => void,
): Promise<() => void> {
  await context.audioWorklet.addModule("/vad-worklet.js");
  const source = context.createMediaStreamSource(stream);
  const meter = new AudioWorkletNode(context, "rms-meter", { numberOfOutputs: 0 });
  const machine = new VadMachine(options);
  meter.port.onmessage = (message: MessageEvent<number>) => {
    onLevel(message.data);
    for (const event of machine.push(message.data, performance.now())) onEvent(event);
  };
  source.connect(meter);
  return () => {
    meter.port.onmessage = null;
    source.disconnect();
  };
}
