import { networkApi } from "../api";
import { apiUrl } from "./api-base";
import { beginUpload, endUpload } from "./pending-uploads";

export interface MediaRecord {
  id: string;
  organizationId: string;
  jobId: string;
  kind: "image" | "audio";
  mimeType: string;
  bytes: number;
  thumbBytes: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
  createdBy: string;
  url: string;
  thumbUrl: string | null;
}

export interface NoteRecord {
  id: string;
  organizationId: string;
  jobId: string;
  body: string;
  createdAt: string;
  createdBy: string;
}

export const mediaUrl = (id: string, variant?: "thumb") =>
  apiUrl(`/api/media/${id}${variant === "thumb" ? "?variant=thumb" : ""}`);

export async function fetchMedia(jobId: string): Promise<MediaRecord[]> {
  const rows = await networkApi<any[]>(`/api/jobs/${jobId}/media`);
  return rows.map(mapMediaRow);
}

export async function fetchNotes(jobId: string): Promise<NoteRecord[]> {
  const rows = await networkApi<any[]>(`/api/jobs/${jobId}/notes`);
  return rows.map(mapNoteRow);
}

export async function uploadMedia(
  jobId: string,
  file: Blob,
  kind: "image" | "audio",
  opts: { thumbBlob?: Blob; width?: number; height?: number; durationMs?: number } = {}
): Promise<MediaRecord> {
  const form = new FormData();
  form.append("file", file, kind === "image" ? "image" : "audio");
  form.append("kind", kind);
  if (opts.thumbBlob && opts.thumbBlob.size > 0) form.append("thumb", opts.thumbBlob, "thumb.webp");
  if (opts.width) form.append("width", String(opts.width));
  if (opts.height) form.append("height", String(opts.height));
  if (opts.durationMs != null) form.append("durationMs", String(opts.durationMs));
  beginUpload();
  try {
    const saved = await networkApi<any>(`/api/jobs/${jobId}/media`, { method: "POST", body: form });
    return mapMediaRow(saved);
  } finally {
    endUpload();
  }
}

export async function deleteMedia(id: string): Promise<void> {
  await networkApi<{ ok: boolean }>(`/api/media/${id}`, { method: "DELETE" });
}

export async function addNote(jobId: string, body: string): Promise<NoteRecord> {
  const saved = await networkApi<any>(`/api/jobs/${jobId}/notes`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return mapNoteRow(saved);
}

export async function deleteNote(id: string): Promise<void> {
  await networkApi<{ ok: boolean }>(`/api/notes/${id}`, { method: "DELETE" });
}

function mapMediaRow(row: any): MediaRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    jobId: row.jobId,
    kind: row.kind,
    mimeType: row.mimeType,
    bytes: row.bytes,
    thumbBytes: row.thumbBytes ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    durationMs: row.durationMs ?? null,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    url: row.url,
    thumbUrl: row.thumbUrl ?? null,
  };
}

function mapNoteRow(row: any): NoteRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    jobId: row.jobId,
    body: row.body,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  };
}

// ---------- image optimisation (client-side) ----------

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image."));
    };
    img.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the image."))),
      type,
      quality
    );
  });
}

export interface OptimizedImage {
  blob: Blob;
  type: string;
  width: number;
  height: number;
  thumbBlob: Blob;
  thumbType: string;
  thumbWidth: number;
  thumbHeight: number;
}

/** Resize to a 2560px max edge, encode WebP (JPEG fallback), plus a 320px thumbnail. */
export async function optimizeImage(file: File): Promise<OptimizedImage> {
  const img = await loadImage(file);
  const maxDim = 2560;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);

  let blob = await canvasBlob(canvas, "image/webp", 0.85);
  let type = "image/webp";
  if (blob.type !== "image/webp") {
    blob = await canvasBlob(canvas, "image/jpeg", 0.9);
    type = "image/jpeg";
  }

  const thumbScale = Math.min(1, 320 / Math.max(img.width, img.height));
  const thumbWidth = Math.max(1, Math.round(img.width * thumbScale));
  const thumbHeight = Math.max(1, Math.round(img.height * thumbScale));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = thumbWidth;
  thumbCanvas.height = thumbHeight;
  thumbCanvas.getContext("2d")!.drawImage(img, 0, 0, thumbWidth, thumbHeight);
  let thumbBlob = await canvasBlob(thumbCanvas, "image/webp", 0.7);
  let thumbType = "image/webp";
  if (thumbBlob.type !== "image/webp") {
    thumbBlob = await canvasBlob(thumbCanvas, "image/jpeg", 0.8);
    thumbType = "image/jpeg";
  }

  return { blob, type, width, height, thumbBlob, thumbType, thumbWidth, thumbHeight };
}

// ---------- audio recording (Web Audio / MediaRecorder, both platforms) ----------

import { Capacitor } from "@capacitor/core";
import { createNativeRecorder } from "./record-native";

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}

function probeDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      URL.revokeObjectURL(url);
      resolve(Math.round(duration * 1000));
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

export interface Recorder {
  start: () => void;
  stop: () => void;
  cancelled: boolean;
  cancel: () => void;
  result: Promise<Recording>;
}

export async function createRecorder(): Promise<Recorder> {
  if (Capacitor.isNativePlatform()) return createNativeRecorder();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const candidates = [
    "audio/opus;codecs=opus",
    "audio/webm;codecs=opus",
    "audio/mp4",
    "audio/webm",
    "audio/aac",
  ];
  const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 32000 } : undefined);
  const chunks: BlobPart[] = [];
  let cancelled = false;
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const result = new Promise<Recording>((resolve, reject) => {
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
      if (cancelled) {
        resolve({ blob, mimeType: blob.type, durationMs: 0 });
        return;
      }
      const durationMs = await probeDuration(blob);
      resolve({ blob, mimeType: blob.type, durationMs });
    };
    recorder.onerror = () => reject(new Error("Recording failed."));
  });
  return {
    start: () => recorder.start(),
    stop: () => recorder.stop(),
    get cancelled() {
      return cancelled;
    },
    result,
    cancel: () => {
      cancelled = true;
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}
