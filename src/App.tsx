import { useEffect, useReducer, useRef, useState } from "react";
import { type Capture, openCapture, openTestCapture } from "./capture.ts";
import {
  emptySession,
  finalLatency,
  interimLatency,
  median,
  reduceSession,
  type Utterance,
} from "./session.ts";
import { STT_MODELS, type SttModel, usesClientVad } from "./stt.ts";
import { createOpenAiTranscriber, type Transcriber } from "./transcriber.ts";
import type { Speaker } from "./transcript.ts";
import { DEFAULT_VAD, watchVoice } from "./vad.ts";

const SPEAKERS: Speaker[] = ["other", "self"];
const LABEL: Record<Speaker, string> = { other: "相手", self: "自分" };
const INTERIM_TARGET_MS = 1000;
const TEST_AUDIO = "/test-audio/questions.wav";
// How long to keep listening for results after the test recording ends.
const TEST_TAIL_MS = 5000;

type Status = "idle" | "starting" | "running";

const ms = (value: number | undefined) => (value === undefined ? "—" : `${Math.round(value)} ms`);

const defined = (values: (number | undefined)[]): number[] =>
  values.filter((value) => value !== undefined);

export function App() {
  const [session, dispatch] = useReducer(reduceSession, undefined, emptySession);
  const [status, setStatus] = useState<Status>("idle");
  const [model, setModel] = useState<SttModel>("gpt-live-transcribe");
  const [hangMs, setHangMs] = useState(DEFAULT_VAD.hangMs);
  const [threshold, setThreshold] = useState(DEFAULT_VAD.threshold);
  // Levels arrive about 50 times a second per stream; the screen samples them.
  const liveLevels = useRef<Record<Speaker, number>>({ other: 0, self: 0 });
  const [levels, setLevels] = useState<Record<Speaker, number>>({ other: 0, self: 0 });
  const [rawTypes, setRawTypes] = useState<Record<string, number>>({});
  const teardown = useRef<(() => void) | null>(null);

  const stop = () => {
    teardown.current?.();
    teardown.current = null;
    setStatus("idle");
  };

  useEffect(() => () => teardown.current?.(), []);

  useEffect(() => {
    if (status !== "running") return;
    const timer = setInterval(() => setLevels({ ...liveLevels.current }), 100);
    return () => clearInterval(timer);
  }, [status]);

  const start = async (source: "meet" | "test") => {
    dispatch({ type: "reset" });
    setRawTypes({});
    setStatus("starting");

    let capture: Capture | null = null;
    const context = new AudioContext();
    const transcribers: Transcriber[] = [];
    const unwatch: (() => void)[] = [];
    const cleanup = () => {
      for (const off of unwatch) off();
      for (const transcriber of transcribers) transcriber.stop();
      capture?.stop();
      void context.close();
    };

    try {
      capture =
        source === "meet"
          ? await openCapture(stop)
          : await openTestCapture(context, TEST_AUDIO, () => setTimeout(stop, TEST_TAIL_MS));
      const streams = capture;
      await Promise.all(
        SPEAKERS.map(async (speaker) => {
          const transcriber = createOpenAiTranscriber(
            model,
            speaker,
            (event) => dispatch({ type: "transcript", event }),
            (type) => setRawTypes((counts) => ({ ...counts, [type]: (counts[type] ?? 0) + 1 })),
          );
          transcribers.push(transcriber);
          await transcriber.start(streams[speaker]);
          unwatch.push(
            await watchVoice(
              context,
              streams[speaker],
              { ...DEFAULT_VAD, hangMs, threshold },
              (event) => {
                dispatch({ type: "voice", speaker, event });
                if (event.type === "end" && usesClientVad(model)) transcriber.commit();
              },
              (rms) => {
                liveLevels.current[speaker] = rms;
              },
            ),
          );
        }),
      );
      streams.begin();
      teardown.current = cleanup;
      setStatus("running");
    } catch (error) {
      cleanup();
      dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
      setStatus("idle");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 p-4 text-sm">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">通話コパイロット / 文字起こしの検証</h1>
        <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs">
          {status === "running"
            ? "取得中 / Meet 音声・マイク"
            : status === "starting"
              ? "接続中"
              : "停止中"}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <select
            aria-label="モデル"
            className="rounded border px-2 py-1"
            value={model}
            disabled={status !== "idle"}
            onChange={(event) => {
              const picked = STT_MODELS.find((candidate) => candidate === event.target.value);
              if (picked) setModel(picked);
            }}
          >
            {STT_MODELS.map((candidate) => (
              <option key={candidate}>{candidate}</option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            しきい値
            <input
              type="number"
              className="w-20 rounded border px-2 py-1"
              min={0.005}
              max={0.2}
              step={0.005}
              value={threshold}
              disabled={status !== "idle"}
              onChange={(event) => setThreshold(Number(event.target.value))}
            />
          </label>
          <label className="flex items-center gap-1">
            無音の待ち
            <input
              type="number"
              className="w-20 rounded border px-2 py-1"
              min={200}
              max={2000}
              step={100}
              value={hangMs}
              disabled={status !== "idle"}
              onChange={(event) => setHangMs(Number(event.target.value))}
            />
            ms
          </label>
          {status === "idle" && (
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => void start("test")}
            >
              テスト音声で開始
            </button>
          )}
          {status === "idle" ? (
            <button
              type="button"
              className="rounded bg-black px-3 py-1 text-white"
              onClick={() => void start("meet")}
            >
              開始
            </button>
          ) : (
            <button type="button" className="rounded border px-3 py-1" onClick={stop}>
              停止
            </button>
          )}
        </div>
      </header>

      <p className="text-neutral-600">
        開始を押し、Meet のタブを「タブの音声も共有する」を入れて選ぶ。イヤホンを使う。
        参加者に、文字起こしと外部の AI での処理を説明し、同意を得てから始める。
      </p>

      {session.errors.length > 0 && (
        <ul role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-red-800">
          {session.errors.map((message, index) => (
            <li key={`${index}:${message}`}>{message}</li>
          ))}
        </ul>
      )}

      {status === "running" && (
        <div className="grid grid-cols-2 gap-3">
          {SPEAKERS.map((speaker) => (
            <LevelMeter
              key={speaker}
              label={LABEL[speaker]}
              level={levels[speaker]}
              threshold={threshold}
              speaking={session.voice[speaker].speaking}
            />
          ))}
        </div>
      )}

      <Summary utterances={session.utterances} />

      <ol className="flex flex-col gap-2">
        {session.utterances.map((utterance) => (
          <li key={utterance.id} className="rounded border p-2">
            <div className="flex gap-3 text-xs text-neutral-500">
              <span className="font-semibold text-neutral-800">{LABEL[utterance.speaker]}</span>
              {!utterance.final && <span>文字起こし中</span>}
              <span>開始→暫定 {ms(interimLatency(utterance))}</span>
              <span>終了→確定 {ms(finalLatency(utterance))}</span>
            </div>
            <p className={utterance.final ? "" : "text-neutral-500"}>{utterance.text}</p>
          </li>
        ))}
      </ol>

      <details className="text-xs text-neutral-600">
        <summary>受け取ったイベントの数</summary>
        <ul>
          {Object.entries(rawTypes).map(([type, count]) => (
            <li key={type}>
              {type}: {count}
            </li>
          ))}
        </ul>
      </details>
    </main>
  );
}

function Summary({ utterances }: { utterances: Utterance[] }) {
  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b text-xs text-neutral-500">
          <th className="py-1">話者</th>
          <th>確定した発話</th>
          <th>開始→暫定(中央値)</th>
          <th>{INTERIM_TARGET_MS} ms 以内</th>
          <th>終了→確定(中央値)</th>
        </tr>
      </thead>
      <tbody>
        {SPEAKERS.map((speaker) => {
          const done = utterances.filter((u) => u.speaker === speaker && u.final);
          const interim = defined(done.map(interimLatency));
          const within = interim.filter((value) => value <= INTERIM_TARGET_MS).length;
          return (
            <tr key={speaker} className="border-b">
              <td className="py-1">{LABEL[speaker]}</td>
              <td>{done.length}</td>
              <td>{ms(median(interim))}</td>
              <td>
                {within} / {interim.length}
              </td>
              <td>{ms(median(defined(done.map(finalLatency))))}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Full scale of the meter. Speech into a headset is usually well below this.
const METER_MAX = 0.2;
const percent = (level: number) => `${Math.min(100, (level / METER_MAX) * 100)}%`;

// Shows what each source hears. If the user's own voice moves the 相手 meter,
// the tab audio contains it, and the speaker labels cannot be trusted.
function LevelMeter(props: { label: string; level: number; threshold: number; speaking: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 font-semibold">{props.label}</span>
      <div className="relative h-3 flex-1 rounded bg-neutral-100">
        <div className="h-3 rounded bg-neutral-500" style={{ width: percent(props.level) }} />
        <div
          className="absolute top-0 h-3 w-px bg-red-500"
          style={{ left: percent(props.threshold) }}
        />
      </div>
      <span className="w-12 text-xs text-neutral-500">{props.speaking ? "発話中" : ""}</span>
    </div>
  );
}
