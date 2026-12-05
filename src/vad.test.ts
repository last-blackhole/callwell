import { expect, test } from "bun:test";
import { VadMachine, type VadEvent } from "./vad.ts";

const OPTIONS = { threshold: 0.02, startMs: 60, hangMs: 500 };

// Feeds one level per 20 ms, like the worklet does.
function feed(levels: number[]): VadEvent[] {
  const machine = new VadMachine(OPTIONS);
  return levels.flatMap((level, index) => machine.push(level, index * 20));
}

const loud = (frames: number) => Array<number>(frames).fill(0.1);
const quiet = (frames: number) => Array<number>(frames).fill(0);

test("speech starts at the first loud frame and ends at the last one", () => {
  // loud 100..480 ms, then quiet
  expect(feed([...quiet(5), ...loud(20), ...quiet(30)])).toEqual([
    { type: "start", at: 100 },
    { type: "end", at: 480 },
  ]);
});

test("a click shorter than startMs is not speech", () => {
  expect(feed([...quiet(5), ...loud(2), ...quiet(40)])).toEqual([]);
});

test("a pause shorter than hangMs does not end the utterance", () => {
  const events = feed([...loud(10), ...quiet(10), ...loud(10), ...quiet(30)]);

  expect(events.map((event) => event.type)).toEqual(["start", "end"]);
  expect(events[1]).toEqual({ type: "end", at: 580 });
});
