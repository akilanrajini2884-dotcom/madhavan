import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Loader2,
  ScanText,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../ui';
import { generateId } from '../../lib/format';
import {
  containsTamilCharacters,
  HANDWRITING_FONTS,
} from '../../lib/fonts';
import { computeAlignedConvertedBox } from '../../lib/templates';
import {
  isOCRConfigured,
  recognizeHandwriting,
  renderStrokesToPngDataUrl,
} from '../../services/ocrService';
import type {
  ConvertedTextBlock,
  HandwritingFontFamily,
  Stroke,
} from '../../types/canvas';
import type { PageTemplateConfig, PaperTemplate } from '../../types/notebook';

interface HandwritingConvertModalProps {
  open: boolean;
  onClose: () => void;
  pageId: string;
  selectedStrokes: Stroke[];
  template?: PaperTemplate;
  pageHeight?: number;
  templateConfig?: PageTemplateConfig;
  onApplyConvertedBlock: (block: ConvertedTextBlock) => void;
}

const FONT_COLOR_PRESETS = [
  '#0f172a',
  '#1e3a8a',
  '#4f46e5',
  '#059669',
  '#e11d48',
  '#d97706',
  '#7c3aed',
];

const WEIGHT_OPTIONS: Array<300 | 400 | 500 | 600 | 700> = [
  300, 400, 500, 600, 700,
];

export function HandwritingConvertModal({
  open,
  onClose,
  pageId,
  selectedStrokes,
  template = 'blank',
  pageHeight = 1123,
  templateConfig,
  onApplyConvertedBlock,
}: HandwritingConvertModalProps) {
  const [language, setLanguage] = useState<'en' | 'ta'>('en');
  const [transcription, setTranscription] = useState('');
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);

  const [selectedFont, setSelectedFont] =
    useState<Exclude<HandwritingFontFamily, 'noto-sans-tamil' | 'system-sans'>>(
      'caveat',
    );
  const [fontSize, setFontSize] = useState(28);
  const [fontColor, setFontColor] = useState('#0f172a');
  const [fontWeight, setFontWeight] = useState<300 | 400 | 500 | 600 | 700>(400);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('left');

  const ocrConfigured = isOCRConfigured();

  // Render high-contrast PNG preview of selected strokes
  const renderedImage = useMemo(() => {
    if (!open || selectedStrokes.length === 0) return null;
    return renderStrokesToPngDataUrl(selectedStrokes, {
      padding: 24,
      scale: 2,
      highContrast: true,
    });
  }, [open, selectedStrokes]);

  const handleRunOCR = async () => {
    if (!renderedImage) return;
    setIsRecognizing(true);
    setOcrError(null);
    setOcrStatus(null);

    const result = await recognizeHandwriting({
      requestId: generateId(),
      pageId,
      imageBase64: renderedImage.base64,
      mimeType: 'image/png',
      language,
      mode: 'handwriting',
      strokeIds: selectedStrokes.map((s) => s.id),
    });

    setIsRecognizing(false);

    if (result.error) {
      setOcrError(result.error);
      return;
    }

    if (!result.fullText) {
      setOcrError(
        'No readable text was detected in the selected strokes. You can type the transcription manually below.',
      );
      return;
    }

    setTranscription(result.fullText);
    setOcrStatus(
      `Recognized via ${result.model} in ${result.processingTimeMs} ms. Review or edit below before applying.`,
    );
  };

  const handleApply = () => {
    const cleanText = transcription.trim();
    if (!cleanText || selectedStrokes.length === 0) return;

    const now = new Date().toISOString();
    const linkedIds = selectedStrokes.map((s) => s.id);
    const hasTamil = containsTamilCharacters(cleanText);
    const hasLatin = /[A-Za-z]/.test(cleanText);
    const detectedLang: 'en' | 'ta' | 'mixed' = hasTamil
      ? hasLatin
        ? 'mixed'
        : 'ta'
      : 'en';

    const aligned = computeAlignedConvertedBox({
      strokes: selectedStrokes,
      text: cleanText,
      language: detectedLang,
      template,
      pageHeight,
      templateConfig,
    });

    const fontObj = HANDWRITING_FONTS.find((f) => f.id === selectedFont);
    const safeHtml = cleanText
      .split('\n')
      .map(
        (line) =>
          `<p style="text-align: ${align};">${line
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;') || '<br/>'}</p>`,
      )
      .join('');

    const block: ConvertedTextBlock = {
      id: generateId(),
      pageId,
      text: cleanText,
      htmlContent: `<div style="font-family: ${fontObj?.cssFamily ?? 'var(--font-sans)'}; color: ${fontColor}; font-weight: ${fontWeight};">${safeHtml}</div>`,
      language: detectedLang,
      x: aligned.x,
      y: aligned.y,
      width: Math.max(160, aligned.width),
      height: aligned.height,
      fontSize: fontSize || aligned.fontSize,
      fontFamily: selectedFont,
      fontWeight,
      color: fontColor,
      backgroundColor: 'transparent',
      lineHeight: aligned.lineHeight,
      rotation: 0,
      align,
      sourceStrokeIds: linkedIds,
      linkedStrokeIds: linkedIds,
      displayMode: 'converted',
      confidence: ocrStatus ? 0.9 : 1,
      isEdited: true,
      zIndex: Date.now(),
      createdAt: now,
      updatedAt: now,
    };

    onApplyConvertedBlock(block);
    onClose();
  };

  const previewText =
    transcription.trim() ||
    (language === 'ta'
      ? 'வணக்கம்! இன்க்ஃப்ளோ கையெழுத்து'
      : 'Your converted handwriting appears here');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Convert Handwriting to Styled Text"
      description="Original ink strokes stay linked and preserved so you can switch back anytime."
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!transcription.trim()}
            onClick={handleApply}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Apply Converted Text
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Stroke PNG Snapshot + Language + Run OCR */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-fg-muted">
              <span>Selected Strokes ({selectedStrokes.length})</span>
              <span className="text-[11px] font-normal text-fg-subtle">
                High-contrast PNG
              </span>
            </div>
            <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-2">
              {renderedImage ? (
                <img
                  src={renderedImage.dataUrl}
                  alt="Selected handwriting strokes preview"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">
                  No strokes selected
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
                Recognition Language
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'en', label: 'English' },
                    { id: 'ta', label: 'Tamil (தமிழ்)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguage(opt.id)}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      language === opt.id
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-surface text-fg-muted hover:text-fg'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={isRecognizing || !renderedImage}
              onClick={() => void handleRunOCR()}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isRecognizing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Recognizing…
                </>
              ) : (
                <>
                  <ScanText className="h-4 w-4" />
                  {ocrConfigured
                    ? 'Recognize Handwriting (Gemini)'
                    : 'Run OCR Check (API Key Required)'}
                </>
              )}
            </button>

            {!ocrConfigured && !ocrError && (
              <p className="text-[11px] leading-snug text-fg-subtle">
                No `VITE_GEMINI_API_KEY` set. OCR will never fake results — you
                can configure `.env` or type/correct the text manually below.
              </p>
            )}
          </div>
        </div>

        {/* Honest Error / Success Status */}
        {ocrError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>{ocrError}</span>
          </div>
        )}
        {ocrStatus && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-fg">
            {ocrStatus}
          </div>
        )}

        {/* Editable Transcription Box */}
        <div>
          <label
            htmlFor="ocr-transcription"
            className="mb-1.5 block text-xs font-semibold text-fg-muted"
          >
            Transcription (Editable)
          </label>
          <textarea
            id="ocr-transcription"
            rows={3}
            value={transcription}
            onChange={(e) => setTranscription(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'அடையாளம் காணப்பட்ட அல்லது கைமுறையாகத் தட்டச்சு செய்யப்பட்ட தமிழ் உரை…'
                : 'Recognized text appears here — or type/correct your transcription manually…'
            }
            className="w-full rounded-xl border border-border bg-bg p-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
          />
        </div>

        {/* 5 Handwriting Font Style Live Preview Cards */}
        <div>
          <span className="mb-2 block text-xs font-semibold text-fg-muted">
            Handwriting Font Style (5 Styles · Noto Sans Tamil fallback)
          </span>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {HANDWRITING_FONTS.map((font) => {
              const isSelected = selectedFont === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => setSelectedFont(font.id)}
                  className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-accent bg-accent-soft/60 ring-1 ring-accent'
                      : 'border-border bg-paper hover:border-border-strong'
                  }`}
                >
                  <span className="text-[10px] font-semibold tracking-wide text-fg-subtle uppercase">
                    {font.label}
                  </span>
                  <span
                    style={{
                      fontFamily: font.cssFamily,
                      color: fontColor,
                      fontWeight,
                    }}
                    className="mt-1 line-clamp-2 text-lg leading-snug"
                  >
                    {previewText}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Style Controls: Size, Color, Weight, Alignment */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs">
          <label className="flex items-center gap-2 text-fg-muted">
            <span>Size</span>
            <input
              type="range"
              min={14}
              max={64}
              step={2}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="h-1.5 w-20 cursor-pointer accent-accent"
            />
            <span className="w-8 font-mono text-fg">{fontSize}px</span>
          </label>

          <div className="flex items-center gap-1.5">
            {FONT_COLOR_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Set text color ${color}`}
                onClick={() => setFontColor(color)}
                style={{ backgroundColor: color }}
                className={`h-5 w-5 cursor-pointer rounded-full border border-black/15 ${
                  fontColor === color
                    ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                    : ''
                }`}
              />
            ))}
            <input
              type="color"
              value={fontColor}
              onChange={(e) => setFontColor(e.target.value)}
              aria-label="Custom text color"
              className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
            />
          </div>

          <label className="flex items-center gap-1.5 text-fg-muted">
            <span>Weight</span>
            <select
              value={fontWeight}
              onChange={(e) =>
                setFontWeight(
                  Number(e.target.value) as 300 | 400 | 500 | 600 | 700,
                )
              }
              className="h-7 cursor-pointer rounded-lg border border-border bg-surface px-1.5 text-xs text-fg"
            >
              {WEIGHT_OPTIONS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>

          <div className="ml-auto flex items-center rounded-lg border border-border bg-surface p-0.5">
            {(
              [
                { id: 'left', icon: AlignLeft },
                { id: 'center', icon: AlignCenter },
                { id: 'right', icon: AlignRight },
              ] as const
            ).map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-label={`Align ${id}`}
                onClick={() => setAlign(id)}
                className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md ${
                  align === id
                    ? 'bg-accent-soft text-accent'
                    : 'text-fg-subtle hover:text-fg'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
