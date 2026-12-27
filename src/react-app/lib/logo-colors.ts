export type ExtractedLogoPalette = {
  primaryColor: string;
  accentColor: string;
  swatches: string[];
};

export type DocPalette = {
  primary: string;
  accent: string;
  onPrimary: string;
  onAccent: string;
  primaryTint: string;
  primarySoft: string;
  primaryBorder: string;
  primaryDeep: string;
  accentTint: string;
  accentBorder: string;
  accentDeep: string;
};

type Rgb = { r: number; g: number; b: number };
type Hsl = { h: number; s: number; l: number };

const FALLBACK_PRIMARY = "#1b2a41";
const FALLBACK_ACCENT = "#c87a19";

export function normalizeHex(input: string | null | undefined, fallback: string): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (!match) return fallback;
  const raw = match[1];
  if (raw.length === 3) {
    return (
      "#" +
      raw
        .split("")
        .map((ch) => ch + ch)
        .join("")
        .toLowerCase()
    );
  }
  return "#" + raw.toLowerCase();
}

export function hexToRgb(hex: string): Rgb {
  const clean = normalizeHex(hex, FALLBACK_PRIMARY).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = ((h % 360) + 360) % 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const hn = hue / 360;
  return {
    r: Math.round(hue2rgb(hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(hn) * 255),
    b: Math.round(hue2rgb(hn - 1 / 3) * 255),
  };
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastText(bgHex: string): "#ffffff" | "#12151a" {
  return relativeLuminance(hexToRgb(bgHex)) > 0.36 ? "#12151a" : "#ffffff";
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex({
    r: a.r * (1 - w) + b.r * w,
    g: a.g * (1 - w) + b.g * w,
    b: a.b * (1 - w) + b.b * w,
  });
}

export function buildDocPalette(primaryInput: string, accentInput: string): DocPalette {
  const primary = normalizeHex(primaryInput, FALLBACK_PRIMARY);
  const accent = normalizeHex(accentInput, FALLBACK_ACCENT);
  const primaryHsl = rgbToHsl(hexToRgb(primary));
  const accentHsl = rgbToHsl(hexToRgb(accent));

  // Ensure a deep readable variant of accent for text on tinted badges
  const accentDeep =
    accentHsl.l > 0.42
      ? rgbToHex(hslToRgb({ h: accentHsl.h, s: Math.min(0.85, accentHsl.s + 0.08), l: 0.30 }))
      : accent;
  const primaryDeep =
    primaryHsl.l > 0.34
      ? rgbToHex(hslToRgb({ h: primaryHsl.h, s: Math.min(0.8, primaryHsl.s + 0.05), l: 0.22 }))
      : primary;

  return {
    primary,
    accent,
    onPrimary: contrastText(primary),
    onAccent: contrastText(accent),
    primaryTint: mixHex(primary, "#ffffff", 0.945),
    primarySoft: mixHex(primary, "#ffffff", 0.88),
    primaryBorder: mixHex(primary, "#ffffff", 0.72),
    primaryDeep,
    accentTint: mixHex(accent, "#ffffff", 0.90),
    accentBorder: mixHex(accent, "#ffffff", 0.62),
    accentDeep,
  };
}

function perceptualDistance(a: Rgb, b: Rgb): number {
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

function makeLegiblePrimary(rgb: Rgb): string {
  const lum = relativeLuminance(rgb);
  const hsl = rgbToHsl(rgb);
  if (lum <= 0.32) return rgbToHex(rgb);
  // Keep hue & richness, deepen lightness so white text & A4 headers are razor-sharp
  const nextL = Math.max(0.18, Math.min(0.32, hsl.l * 0.52));
  const nextS = hsl.s < 0.12 ? hsl.s : Math.min(0.78, Math.max(hsl.s, 0.38));
  return rgbToHex(hslToRgb({ h: hsl.h, s: nextS, l: nextL }));
}

function deriveComplementaryAccent(primaryHex: string): string {
  const hsl = rgbToHsl(hexToRgb(primaryHex));
  if (hsl.s < 0.12) return FALLBACK_ACCENT;
  // Choose a refined contrasting hue (warm gold/amber for cool blues/greens, slate-teal for warm reds/oranges)
  const isWarm = hsl.h < 55 || hsl.h > 315;
  const targetHue = isWarm ? (hsl.h + 175) % 360 : (hsl.h + 150) % 360;
  return rgbToHex(hslToRgb({ h: targetHue, s: 0.72, l: 0.45 }));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load logo image for colour extraction"));
    img.src = src;
  });
}

type Cluster = {
  rSum: number;
  gSum: number;
  bSum: number;
  count: number;
  rgb: Rgb;
  hsl: Hsl;
  hex: string;
  score: number;
};

export async function extractLogoColors(source: File | string): Promise<ExtractedLogoPalette> {
  let objectUrl: string | null = null;
  try {
    const src = typeof source === "string" ? source : (objectUrl = URL.createObjectURL(source));
    const img = await loadImage(src);

    const size = 96;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return { primaryColor: FALLBACK_PRIMARY, accentColor: FALLBACK_ACCENT, swatches: [FALLBACK_PRIMARY, FALLBACK_ACCENT] };
    }

    const scale = Math.min(size / Math.max(1, img.naturalWidth || img.width), size / Math.max(1, img.naturalHeight || img.height));
    const drawW = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const drawH = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const dx = Math.floor((size - drawW) / 2);
    const dy = Math.floor((size - drawH) / 2);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const { data } = ctx.getImageData(0, 0, size, size);

    const buckets = new Map<number, { rSum: number; gSum: number; bSum: number; count: number }>();
    let chromaticTotal = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      // Ignore near-white paper/background pixels
      if (lum > 0.92 || (r > 236 && g > 236 && b > 236)) continue;

      const hsl = rgbToHsl({ r, g, b });
      if (hsl.s >= 0.16 && hsl.l >= 0.07 && hsl.l <= 0.88) {
        chromaticTotal++;
      }

      // 5-bit RGB quantization (32 levels per channel)
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const entry = buckets.get(key);
      if (entry) {
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
        entry.count++;
      } else {
        buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
      }
    }

    if (buckets.size === 0) {
      return { primaryColor: FALLBACK_PRIMARY, accentColor: FALLBACK_ACCENT, swatches: [FALLBACK_PRIMARY, FALLBACK_ACCENT] };
    }

    const hasRichChromatic = chromaticTotal >= 18;

    // Convert buckets to initial clusters
    const rawClusters: Cluster[] = [];
    for (const b of buckets.values()) {
      const rgb = { r: b.rSum / b.count, g: b.gSum / b.count, b: b.bSum / b.count };
      const hsl = rgbToHsl(rgb);
      // Skip near-pure-black/grey noise if the logo has rich brand colours
      if (hasRichChromatic && hsl.s < 0.09 && (hsl.l < 0.07 || hsl.l > 0.78)) continue;
      const satBoost = 1 + hsl.s * 2.8;
      const midLightBoost = 1 - Math.abs(hsl.l - 0.42) * 0.55;
      const score = b.count * satBoost * Math.max(0.35, midLightBoost);
      rawClusters.push({
        rSum: b.rSum,
        gSum: b.gSum,
        bSum: b.bSum,
        count: b.count,
        rgb,
        hsl,
        hex: rgbToHex(rgb),
        score,
      });
    }

    rawClusters.sort((a, b) => b.score - a.score);

    // Merge nearby clusters so swatches are perceptually distinct
    const merged: Cluster[] = [];
    for (const c of rawClusters) {
      const existing = merged.find((m) => perceptualDistance(m.rgb, c.rgb) < 42);
      if (existing) {
        existing.rSum += c.rSum;
        existing.gSum += c.gSum;
        existing.bSum += c.bSum;
        existing.count += c.count;
        existing.rgb = {
          r: existing.rSum / existing.count,
          g: existing.gSum / existing.count,
          b: existing.bSum / existing.count,
        };
        existing.hsl = rgbToHsl(existing.rgb);
        existing.hex = rgbToHex(existing.rgb);
        existing.score += c.score;
      } else {
        merged.push({ ...c });
      }
    }

    merged.sort((a, b) => b.score - a.score);

    // Top 4-6 distinct swatches from the logo
    const swatches: string[] = [];
    for (const cluster of merged) {
      if (swatches.length >= 6) break;
      const tooClose = swatches.some((hex) => perceptualDistance(hexToRgb(hex), cluster.rgb) < 34);
      if (!tooClose) swatches.push(cluster.hex);
    }

    // Pick Primary: prefer a strong deep or dominant brand colour
    const primaryCandidate =
      merged.find((c) => c.hsl.l >= 0.10 && c.hsl.l <= 0.56 && (c.hsl.s >= 0.18 || !hasRichChromatic)) ??
      merged[0];
    const primaryColor = primaryCandidate ? makeLegiblePrimary(primaryCandidate.rgb) : FALLBACK_PRIMARY;
    const primaryRgb = hexToRgb(primaryColor);

    // Pick Accent: distinct vibrant secondary colour from the logo
    const accentCandidates = merged
      .filter((c) => perceptualDistance(primaryRgb, c.rgb) >= 68)
      .sort((a, b) => {
        const aVib = a.count * (0.6 + a.hsl.s * 3.8) * (a.hsl.l >= 0.22 && a.hsl.l <= 0.68 ? 1.4 : 0.7);
        const bVib = b.count * (0.6 + b.hsl.s * 3.8) * (b.hsl.l >= 0.22 && b.hsl.l <= 0.68 ? 1.4 : 0.7);
        return bVib - aVib;
      });

    let accentColor: string;
    if (accentCandidates.length > 0 && (accentCandidates[0].hsl.s >= 0.18 || !hasRichChromatic)) {
      const best = accentCandidates[0];
      if (best.hsl.l > 0.72) {
        accentColor = rgbToHex(hslToRgb({ h: best.hsl.h, s: Math.min(0.85, best.hsl.s + 0.1), l: 0.48 }));
      } else if (best.hsl.l < 0.16) {
        accentColor = rgbToHex(hslToRgb({ h: best.hsl.h, s: Math.min(0.8, best.hsl.s + 0.1), l: 0.36 }));
      } else {
        accentColor = best.hex;
      }
    } else {
      accentColor = deriveComplementaryAccent(primaryColor);
    }

    // Ensure primary & accent are in swatches list for quick toggling
    const finalSwatches = [
      primaryColor,
      accentColor,
      ...swatches.filter(
        (hex) =>
          perceptualDistance(hexToRgb(hex), hexToRgb(primaryColor)) >= 28 &&
          perceptualDistance(hexToRgb(hex), hexToRgb(accentColor)) >= 28
      ),
    ].slice(0, 6);

    return {
      primaryColor,
      accentColor,
      swatches: finalSwatches,
    };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
