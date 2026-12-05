// Opens the two audio sources. Which source a stream comes from is how we know
// who is speaking: the Meet tab is the other party, the microphone is the user.

export const NO_TAB_AUDIO = "Meet タブを音声付きで共有してください";

export interface Capture {
  other: MediaStream; // audio of the shared Meet tab
  self: MediaStream; // microphone
  // Called once both streams are being listened to. A recording starts here.
  begin(): void;
  stop(): void;
}

export async function openCapture(onEnded: () => void): Promise<Capture> {
  // Chrome only offers tab audio together with video, so video is requested
  // and then left unused. It is never sent anywhere.
  const tab = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
    // Not in the DOM types yet. Without it Chrome also offers whole-screen
    // audio, which would include the user's own voice.
    ...({ systemAudio: "exclude" } as object),
  });
  const stopTab = () => {
    for (const track of tab.getTracks()) track.stop();
  };
  const tabAudio = tab.getAudioTracks()[0];
  if (!tabAudio) {
    stopTab();
    throw new Error(NO_TAB_AUDIO);
  }

  let mic: MediaStream;
  try {
    mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (error) {
    stopTab();
    throw error;
  }

  // The user can end the share from Chrome's own bar.
  tabAudio.addEventListener("ended", onEnded);

  return {
    other: new MediaStream([tabAudio]),
    self: mic,
    begin() {},
    stop() {
      tabAudio.removeEventListener("ended", onEnded);
      stopTab();
      for (const track of mic.getTracks()) track.stop();
    },
  };
}

// Plays a recording as the other party, and silence as the user. This runs the
// whole pipeline without a Meet call, so that measurements can be repeated.
export async function openTestCapture(
  context: AudioContext,
  url: string,
  onEnded: () => void,
): Promise<Capture> {
  const audio = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const other = context.createMediaStreamDestination();
  const self = context.createMediaStreamDestination();
  const player = context.createBufferSource();
  player.buffer = audio;
  player.connect(other);
  player.connect(context.destination);
  player.addEventListener("ended", onEnded);
  let started = false;
  return {
    other: other.stream,
    self: self.stream,
    begin() {
      started = true;
      player.start();
    },
    stop() {
      player.removeEventListener("ended", onEnded);
      // Stopping a source that never started throws.
      if (started) player.stop();
      player.disconnect();
    },
  };
}
