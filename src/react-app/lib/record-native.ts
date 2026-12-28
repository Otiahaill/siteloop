import { registerPlugin } from "@capacitor/core";
import type { Recorder, Recording } from "./media";

const Record = registerPlugin<{
  start(): Promise<void | { needsPermission?: boolean }>;
  stop(): Promise<{ base64: string; mimeType: string; durationMs: number; bytes: number }>;
}>("Record");

function blobFromBase64(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

/** Android: native MediaRecorder via the Record plugin (the WebView mic path is unreliable). */
export async function createNativeRecorder(): Promise<Recorder> {
  let resolveResult!: (r: Recording) => void;
  const result = new Promise<Recording>((resolve) => {
    resolveResult = resolve;
  });
  let finished = false;
  return {
    start: async () => {
      const out = await Record.start();
      if (out && typeof out === "object" && out.needsPermission) throw new Error("MICROPHONE_PERMISSION");
    },
    stop: () =>
      Record.stop().then((r) => {
        finished = true;
        resolveResult({ blob: blobFromBase64(r.base64, r.mimeType), mimeType: r.mimeType, durationMs: r.durationMs });
      }),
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
