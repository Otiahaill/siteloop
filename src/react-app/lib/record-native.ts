import { registerPlugin } from "@capacitor/core";
import type { Recorder, Recording } from "./media";

const Record = registerPlugin<{
  start(): Promise<void>;
  stop(): Promise<{ base64: string; mimeType: string; durationMs: number; bytes: number }>;
}>("Record");

function blobFromBase64(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

/**
 * Android: native MediaRecorder via the Record plugin (the WebView mic path is unreliable).
 * `start()` resolves once recording has actually begun — the plugin asks for the
 * microphone permission through Capacitor's permission callback and only then
 * starts the recorder, so a first-run tap is enough.
 */
export async function createNativeRecorder(): Promise<Recorder> {
  let settle: { resolve: (r: Recording) => void; reject: (e: Error) => void } | null = null;
  const result = new Promise<Recording>((resolve, reject) => {
    settle = { resolve, reject };
  });
  result.catch(() => {}); // always awaited after stop(); avoid unhandled-rejection noise
  let finished = false;

  return {
    start: async () => {
      await Record.start();
    },
    stop: async () => {
      try {
        const r = await Record.stop();
        finished = true;
        settle?.resolve({
          blob: blobFromBase64(r.base64, r.mimeType),
          mimeType: r.mimeType,
          durationMs: r.durationMs,
        });
      } catch (error) {
        // Very short recordings make MediaRecorder.stop() throw — surface the
        // failure to the awaiting caller instead of leaving `result` pending.
        settle?.reject(error instanceof Error ? error : new Error("Recording failed."));
      }
    },
    get cancelled() {
      return finished;
    },
    cancel: async () => {
      try {
        await Record.stop();
      } catch {
        /* ignore */
      }
    },
    result,
  };
}
