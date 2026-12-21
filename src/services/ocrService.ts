import {
  getFreehandOutline,
  getSvgPathFromStroke,
  isPenHighlighter,
} from '../lib/inkEngine';
import type { OCRRequest, OCRResponse } from '../types/ai';
import type { Stroke } from '../types/canvas';

export interface RenderedStrokesImage {
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
}

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY?.trim() ?? '';
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';

/**
 * Normalizes a Gemini model identifier so REST URLs never contain
 * duplicate `models/` prefixes or stray whitespace/slashes.
 */
function normalizeGeminiModel(rawModel?: string): string {
  const cleaned = (rawModel ?? '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/^(?:models\/)+/i, '')
    .replace(/\/+$/, '');
  return cleaned || GEMINI_DEFAULT_MODEL;
}

export const GEMINI_OCR_MODEL = normalizeGeminiModel(
  import.meta.env.VITE_GEMINI_MODEL,
);

export function getActiveOCRModel(): string {
  return GEMINI_OCR_MODEL;
}

function formatGeminiHttpError(
  status: number,
  model: string,
  rawBody: string,
): string {
  let detail = '';
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string };
    };
    detail = parsed.error?.message?.trim() ?? '';
  } catch {
    detail = rawBody.trim().slice(0, 200);
  }

  const suffix = detail ? ` (${detail})` : '';

  if (status === 404) {
    return `Gemini model “${model}” was not found (404). Check VITE_GEMINI_MODEL in your .env file and ensure the model name is supported by the v1beta API.${suffix}`;
  }
  if (status === 403) {
    return `Access denied by Gemini API (403). Verify that VITE_GEMINI_API_KEY is valid, unrestricted for this origin, and has access to “${model}”.${suffix}`;
  }
  if (status === 429) {
    return `Gemini API rate limit or quota exceeded (429) for “${model}”. Please wait a moment and try again, or check your API quota.${suffix}`;
  }
  return `Gemini OCR request failed (${status})${detail ? `: ${detail}` : '.'}`;
}

export function isOCRConfigured(): boolean {
  return GEMINI_API_KEY.length > 0;
}

/**
 * Renders selected strokes onto an offscreen high-contrast white PNG canvas
 * optimized for OCR legibility (deep dark ink on crisp white background).
 */
export function renderStrokesToPngDataUrl(
  strokes: Stroke[],
  options?: { padding?: number; scale?: number; highContrast?: boolean },
): RenderedStrokesImage | null {
  if (strokes.length === 0 || typeof document === 'undefined') {
    return null;
  }

  const padding = options?.padding ?? 28;
  const scale = options?.scale ?? 2;
  const highContrast = options?.highContrast ?? true;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    minX = Math.min(minX, s.bbox.minX);
    minY = Math.min(minY, s.bbox.minY);
    maxX = Math.max(maxX, s.bbox.maxX);
    maxY = Math.max(maxY, s.bbox.maxY);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }

  const contentWidth = Math.max(60, maxX - minX);
  const contentHeight = Math.max(40, maxY - minY);
  const width = Math.ceil((contentWidth + padding * 2) * scale);
  const height = Math.ceil((contentHeight + padding * 2) * scale);

  const canvas = document.createElement('canvas');
  canvas.width = Math.min(width, 2400);
  canvas.height = Math.min(height, 2400);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const actualScaleX = canvas.width / (contentWidth + padding * 2);
  const actualScaleY = canvas.height / (contentHeight + padding * 2);
  const fitScale = Math.min(actualScaleX, actualScaleY);

  // Crisp pure white background for maximum OCR contrast
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(fitScale, fitScale);
  ctx.translate(padding - minX, padding - minY);

  // Render non-highlighter strokes first if high contrast, or keep highlighter subtle
  const sorted = [...strokes].sort((a, b) => a.zIndex - b.zIndex);
  for (const stroke of sorted) {
    const isHL = isPenHighlighter(stroke.pen.style);
    if (highContrast && isHL) continue; // Ignore yellow highlighter washes during OCR

    const outline = getFreehandOutline(stroke.points, {
      ...stroke.pen,
      size: Math.max(2.5, stroke.pen.size),
    });
    const pathStr = getSvgPathFromStroke(outline);
    if (!pathStr) continue;

    const path2d = new Path2D(pathStr);
    ctx.fillStyle = highContrast ? '#0a0a0a' : stroke.pen.color;
    ctx.globalAlpha = highContrast ? 1 : Math.max(0.2, stroke.pen.opacity);
    ctx.fill(path2d);
  }

  // Fallback if selection contained ONLY highlighter strokes
  if (highContrast && sorted.every((s) => isPenHighlighter(s.pen.style))) {
    for (const stroke of sorted) {
      const outline = getFreehandOutline(stroke.points, stroke.pen);
      const pathStr = getSvgPathFromStroke(outline);
      if (!pathStr) continue;
      ctx.fillStyle = '#0a0a0a';
      ctx.globalAlpha = 0.85;
      ctx.fill(new Path2D(pathStr));
    }
  }

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] ?? '';

  return {
    dataUrl,
    base64,
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Calls the Gemini Vision OCR REST endpoint for English or Tamil handwriting.
 * Safely returns an honest error response when VITE_GEMINI_API_KEY is not
 * configured — never fabricates or fakes recognition output.
 */
export async function recognizeHandwriting(
  request: OCRRequest,
): Promise<OCRResponse> {
  const startedAt = performance.now();
  const createdAt = new Date().toISOString();

  if (!isOCRConfigured()) {
    return {
      requestId: request.requestId,
      pageId: request.pageId,
      fullText: '',
      blocks: [],
      detectedLanguages: [],
      provider: 'local',
      model: 'unconfigured',
      processingTimeMs: Math.round(performance.now() - startedAt),
      error:
        'Gemini OCR is not configured yet. Add VITE_GEMINI_API_KEY to your .env file (or connect a Supabase Edge Function in Phase 6+) — meanwhile you can manually type or edit the transcription below.',
      createdAt,
    };
  }

  const languageInstruction =
    request.language === 'ta'
      ? 'The handwriting is in Tamil (தமிழ்). Transcribe accurately in Unicode Tamil script.'
      : request.language === 'en'
        ? 'The handwriting is in English. Transcribe accurately in plain English text.'
        : 'The handwriting may contain English and/or Tamil (தமிழ்). Preserve each script accurately.';

  const prompt = [
    'You are an exact handwriting OCR engine.',
    languageInstruction,
    'Return ONLY the transcribed text preserving line breaks and punctuation.',
    'Do not add explanations, markdown fences, or commentary.',
    'If the image is blank or completely illegible, return an empty string.',
  ].join(' ');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_OCR_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: request.mimeType,
                  data: request.imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        requestId: request.requestId,
        pageId: request.pageId,
        fullText: '',
        blocks: [],
        detectedLanguages: [],
        provider: 'gemini',
        model: GEMINI_OCR_MODEL,
        processingTimeMs: Math.round(performance.now() - startedAt),
        error: formatGeminiHttpError(
          response.status,
          GEMINI_OCR_MODEL,
          errText,
        ),
        createdAt,
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const fullText = (
      payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('') ?? ''
    ).trim();

    const detectedLang: 'en' | 'ta' | 'mixed' = /[\u0B80-\u0BFF]/.test(fullText)
      ? /[A-Za-z]/.test(fullText)
        ? 'mixed'
        : 'ta'
      : 'en';

    return {
      requestId: request.requestId,
      pageId: request.pageId,
      fullText,
      blocks: fullText
        ? [
            {
              text: fullText,
              language: detectedLang,
              confidence: 0.9,
              type: 'text',
            },
          ]
        : [],
      detectedLanguages:
        detectedLang === 'mixed' ? ['en', 'ta'] : [detectedLang],
      provider: 'gemini',
      model: GEMINI_OCR_MODEL,
      processingTimeMs: Math.round(performance.now() - startedAt),
      createdAt,
    };
  } catch (err) {
    return {
      requestId: request.requestId,
      pageId: request.pageId,
      fullText: '',
      blocks: [],
      detectedLanguages: [],
      provider: 'gemini',
      model: GEMINI_OCR_MODEL,
      processingTimeMs: Math.round(performance.now() - startedAt),
      error:
        err instanceof Error
          ? `Network error contacting OCR service: ${err.message}`
          : 'Unexpected OCR error occurred.',
      createdAt,
    };
  }
}
