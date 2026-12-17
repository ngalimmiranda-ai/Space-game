import { LunaConnectionState, LunaStatus } from './types';

type ToolHandler = (
  name: string,
  args: Record<string, unknown>
) => Record<string, unknown>;

type TelemetryProvider = () => Record<string, unknown>;

function downsampleFloat32(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    output[i] = input[i0] * (1 - frac) + input[i1] * frac;
  }
  return output;
}

function pcmFloatToBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export class LunaVoiceClient {
  private onStatus: (status: LunaStatus) => void;
  private onToolCall: ToolHandler;
  private getTelemetry: TelemetryProvider;

  private ws: WebSocket | null = null;
  private mediaStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;

  private state: LunaConnectionState = 'idle';
  private transcript = '';
  private lastReply = '';
  private error: string | null = null;
  private awaitingNewUserTurn = false;
  private awaitingNewReplyTurn = true;

  constructor(
    onStatus: (status: LunaStatus) => void,
    onToolCall: ToolHandler,
    getTelemetry: TelemetryProvider
  ) {
    this.onStatus = onStatus;
    this.onToolCall = onToolCall;
    this.getTelemetry = getTelemetry;
  }

  public isActive(): boolean {
    return (
      this.state === 'connecting' ||
      this.state === 'listening' ||
      this.state === 'speaking'
    );
  }

  public async toggle() {
    if (this.isActive()) {
      this.disconnect();
    } else {
      await this.connect();
    }
  }

  public async connect() {
    if (this.isActive()) return;

    this.error = null;
    this.transcript = '';
    this.lastReply = '';
    this.awaitingNewUserTurn = false;
    this.awaitingNewReplyTurn = true;
    this.setState('connecting');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.mediaStream = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      this.inputCtx = inputCtx;
      this.outputCtx = outputCtx;
      await inputCtx.resume();
      await outputCtx.resume();
      this.nextStartTime = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/api/luna-live`);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        ws.send(
          JSON.stringify({
            type: 'init',
            telemetry: this.getTelemetry(),
          })
        );
        this.startMicCapture();
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            id?: string;
            name?: string;
            args?: Record<string, unknown>;
            message?: string;
          };

          if (msg.type === 'ready') {
            if (this.state === 'connecting') {
              this.setState('listening');
            }
          } else if (msg.type === 'input_transcript' && msg.text) {
            if (this.awaitingNewUserTurn) {
              this.transcript = '';
              this.awaitingNewUserTurn = false;
            }
            this.transcript = `${this.transcript}${msg.text}`.trimStart();
            this.awaitingNewReplyTurn = true;
            this.emitStatus();
          } else if (msg.type === 'output_transcript' && msg.text) {
            if (this.awaitingNewReplyTurn) {
              this.lastReply = '';
              this.awaitingNewReplyTurn = false;
            }
            this.lastReply = `${this.lastReply}${msg.text}`.trimStart();
            this.awaitingNewUserTurn = true;
            this.emitStatus();
          } else if (msg.type === 'audio' && msg.data) {
            this.awaitingNewUserTurn = true;
            this.queueAudioChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            this.clearPlaybackQueue();
            if (this.isActive()) this.setState('listening');
          } else if (msg.type === 'turn_complete') {
            this.awaitingNewUserTurn = true;
            this.awaitingNewReplyTurn = true;
          } else if (
            msg.type === 'tool_call' &&
            typeof msg.id === 'string' &&
            typeof msg.name === 'string'
          ) {
            const response = this.onToolCall(msg.name, msg.args ?? {});
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'tool_result',
                  id: msg.id,
                  name: msg.name,
                  response,
                })
              );
            }
          } else if (msg.type === 'error') {
            this.error = msg.message || 'Luna voice connection failed.';
            this.cleanupResources();
            this.setState('error');
          }
        } catch {
          // Ignore malformed message frames
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.error = 'Unable to connect to Luna voice service.';
        this.cleanupResources();
        this.setState('error');
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.cleanupResources();
        if (this.state !== 'error') {
          this.setState('idle');
        }
      };
    } catch (err) {
      this.error =
        err instanceof Error
          ? err.message
          : 'Microphone permission denied or unavailable.';
      this.cleanupResources();
      this.setState('error');
    }
  }

  private startMicCapture() {
    if (!this.inputCtx || !this.mediaStream || !this.ws) return;

    const source = this.inputCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);

    this.sourceNode = source;
    this.processor = processor;

    processor.onaudioprocess = (event) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.inputCtx) return;
      const channelData = event.inputBuffer.getChannelData(0);
      const pcm16k = downsampleFloat32(channelData, this.inputCtx.sampleRate, 16000);
      const base64 = pcmFloatToBase64(pcm16k);
      this.ws.send(JSON.stringify({ type: 'audio', data: base64 }));
    };

    if (this.state === 'connecting') {
      this.setState('listening');
    }
  }

  private queueAudioChunk(base64: string) {
    if (!this.outputCtx) return;
    const samples = base64PcmToFloat32(base64);
    if (samples.length === 0) return;

    const buffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.02;
    }

    const startAt = this.nextStartTime;
    this.nextStartTime += buffer.duration;
    this.activeSources.add(source);
    if (this.state !== 'speaking') {
      this.setState('speaking');
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.state === 'speaking') {
        this.setState('listening');
      }
    };

    source.start(startAt);
  }

  private clearPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  private cleanupResources() {
    this.clearPlaybackQueue();

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }
  }

  public disconnect() {
    this.error = null;
    this.cleanupResources();
    this.setState('idle');
  }

  private setState(next: LunaConnectionState) {
    this.state = next;
    this.emitStatus();
  }

  private emitStatus() {
    this.onStatus({
      state: this.state,
      transcript: this.transcript,
      lastReply: this.lastReply,
      error: this.error,
    });
  }
}
