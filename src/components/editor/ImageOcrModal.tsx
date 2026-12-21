import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FilePlus2,
  Loader2,
  ScanText,
  Upload,
} from 'lucide-react';
import { generateId } from '../../lib/format';
import {
  isOCRConfigured,
  recognizeHandwriting,
} from '../../services/ocrService';
import type { ImageObject } from '../../types/canvas';
import { Modal } from '../ui';

interface ImageOcrModalProps {
  open: boolean;
  onClose: () => void;
  pageId: string;
  initialImage: ImageObject | null;
  onInsertText: (text: string, language: 'en' | 'ta') => void;
}

export function ImageOcrModal({
  open,
  onClose,
  pageId,
  initialImage,
  onInsertText,
}: ImageOcrModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageSrc, setImageSrc] = useState<string>(initialImage?.src ?? '');
  const [mimeType, setMimeType] = useState<
    'image/png' | 'image/jpeg' | 'image/webp'
  >(() => {
    const mt = initialImage?.mimeType;
    if (mt === 'image/jpeg' || mt === 'image/webp') return mt;
    return 'image/png';
  });
  const [language, setLanguage] = useState<'en' | 'ta'>('en');
  const [extractedText, setExtractedText] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const ocrConfigured = isOCRConfigured();

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setMimeType(
          file.type === 'image/jpeg' || file.type === 'image/webp'
            ? file.type
            : 'image/png',
        );
        setError(null);
        setStatus(null);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleExtract = async () => {
    if (!imageSrc) return;
    setIsRunning(true);
    setError(null);
    setStatus(null);

    const base64 = imageSrc.includes(',') ? imageSrc.split(',')[1] : imageSrc;
    const result = await recognizeHandwriting({
      requestId: generateId(),
      pageId,
      imageBase64: base64,
      mimeType,
      language,
      mode: 'mixed',
      preserveLayout: true,
    });

    setIsRunning(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (!result.fullText) {
      setError(
        'No readable text was detected in this image. You can type or paste text manually below.',
      );
      return;
    }

    setExtractedText(result.fullText);
    setStatus(
      `Extracted via ${result.model} in ${result.processingTimeMs} ms. Edit or copy below.`,
    );
  };

  const handleCopy = async () => {
    if (!extractedText.trim()) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback if clipboard blocked
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Image-to-Text (AI OCR)"
      description="Extract printed or handwritten text from an uploaded or selected canvas image."
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!extractedText.trim()}
            onClick={() => void handleCopy()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-500" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copied ? 'Copied' : 'Copy Text'}
          </button>
          <button
            type="button"
            disabled={!extractedText.trim()}
            onClick={() => {
              onInsertText(extractedText.trim(), language);
              onClose();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            Insert into Current Notebook
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-fg-muted">
              <span>Source Image</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1 text-accent hover:underline"
              >
                <Upload className="h-3 w-3" />
                Upload Different
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-bg p-2">
              {imageSrc ? (
                <img
                  src={imageSrc}
                  alt="OCR source"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center gap-2 text-xs text-fg-subtle hover:text-fg"
                >
                  <Upload className="h-6 w-6" />
                  <span>Click to upload an image</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
                OCR Language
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
              disabled={!imageSrc || isRunning}
              onClick={() => void handleExtract()}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting text…
                </>
              ) : (
                <>
                  <ScanText className="h-4 w-4" />
                  {ocrConfigured
                    ? 'Extract Text with Gemini AI'
                    : 'Extract Text (API Key Required)'}
                </>
              )}
            </button>

            {!ocrConfigured && !error && (
              <p className="text-[11px] leading-snug text-fg-subtle">
                `VITE_GEMINI_API_KEY` is not configured. Add it to `.env` for
                live OCR — this modal never returns fake text.
              </p>
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>{error}</span>
          </div>
        )}
        {status && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-fg">
            {status}
          </div>
        )}

        <div>
          <label
            htmlFor="image-ocr-output"
            className="mb-1.5 block text-xs font-semibold text-fg-muted"
          >
            Extracted Text (Editable)
          </label>
          <textarea
            id="image-ocr-output"
            rows={5}
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'தமிழ் உரை இங்கே தோன்றும் — அல்லது நீங்களே உள்ளிடலாம்…'
                : 'Extracted text appears here (line breaks preserved) — or type/edit manually…'
            }
            className="w-full rounded-xl border border-border bg-bg p-3 text-sm whitespace-pre-line text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}
