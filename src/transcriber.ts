import type { SttModel } from "./stt.ts";
import { type Speaker, TranscriptAssembler, type TranscriptEvent } from "./transcript.ts";

export interface Transcriber {
  start(stream: MediaStream): Promise<void>;
  // Ends the current utterance. Only models without turn detection need it.
  commit(): void;
  stop(): void;
}

async function fetchToken(model: SttModel): Promise<string> {
  const response = await fetch("/api/copilot/stt-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
  const body: unknown = await response.json().catch(() => null);
  const read = (key: string) =>
    typeof body === "object" && body !== null && key in body
      ? (body as Record<string, unknown>)[key]
      : undefined;
  const token = read("token");
  if (!response.ok || typeof token !== "string") {
    throw new Error(String(read("error") ?? `トークンを取得できません (${response.status})`));
  }
  return token;
}

// Sends one audio stream straight from the browser to an OpenAI Realtime
// transcription session over WebRTC. Events come back on a data channel.
export function createOpenAiTranscriber(
  model: SttModel,
  speaker: Speaker,
  onEvent: (event: TranscriptEvent) => void,
  onRawType: (type: string) => void,
): Transcriber {
  const assembler = new TranscriptAssembler(speaker);
  let peer: RTCPeerConnection | null = null;
  let channel: RTCDataChannel | null = null;

  return {
    async start(stream) {
      const token = await fetchToken(model);
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error("音声のトラックがありません");

      peer = new RTCPeerConnection();
      peer.addTrack(track, stream);
      channel = peer.createDataChannel("oai-events");
      channel.onmessage = (message: MessageEvent<string>) => {
        const raw: unknown = JSON.parse(message.data);
        if (typeof raw === "object" && raw !== null && "type" in raw) onRawType(String(raw.type));
        for (const event of assembler.handle(raw, performance.now())) onEvent(event);
      };
      peer.onconnectionstatechange = () => {
        if (peer?.connectionState === "failed" || peer?.connectionState === "disconnected") {
          onEvent({ type: "error", speaker, message: `接続が切れました (${peer.connectionState})` });
        }
      };

      await peer.setLocalDescription(await peer.createOffer());
      const answer = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/sdp" },
        body: peer.localDescription?.sdp ?? "",
      });
      if (!answer.ok) {
        throw new Error(`OpenAI に接続できません (${answer.status}): ${await answer.text()}`);
      }
      await peer.setRemoteDescription({ type: "answer", sdp: await answer.text() });
    },
    commit() {
      if (channel?.readyState === "open") {
        channel.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
      }
    },
    stop() {
      channel?.close();
      peer?.close();
      channel = null;
      peer = null;
    },
  };
}
