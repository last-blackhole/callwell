// Posts the RMS level of the input about every 20 ms. See src/vad.ts.
class RmsMeter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sum = 0;
    this.count = 0;
    this.window = Math.round(sampleRate * 0.02);
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) this.sum += sample * sample;
    this.count += channel.length;
    if (this.count >= this.window) {
      this.port.postMessage(Math.sqrt(this.sum / this.count));
      this.sum = 0;
      this.count = 0;
    }
    return true;
  }
}

registerProcessor("rms-meter", RmsMeter);
