import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  BookPlus,
  Camera,
  FilePlus2,
  ImagePlus,
  Loader2,
  Upload,
} from 'lucide-react';
import {
  validateImageFile,
} from '../../services/exportService';
import { Modal } from '../ui';

export type ImageImportTarget = 'current-page' | 'new-page' | 'new-notebook';

interface ImageImportModalProps {
  open: boolean;
  onClose: () => void;
  allowCurrentPage?: boolean;
  allowNewPage?: boolean;
  defaultTarget?: ImageImportTarget;
  onImportFiles: (
    files: File[],
    target: ImageImportTarget,
    notebookTitle?: string,
  ) => Promise<void>;
  onOpenCamera?: () => void;
}

export function ImageImportModal({
  open,
  onClose,
  allowCurrentPage = true,
  allowNewPage = true,
  defaultTarget = 'current-page',
  onImportFiles,
  onOpenCamera,
}: ImageImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<ImageImportTarget>(defaultTarget);
  const [notebookTitle, setNotebookTitle] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const processFiles = async (rawFiles: File[]) => {
    setErrors([]);
    const valid: File[] = [];
    const nextErrors: string[] = [];

    for (const file of rawFiles) {
      const err = validateImageFile(file);
      if (err) nextErrors.push(err);
      else valid.push(file);
    }

    if (nextErrors.length > 0) {
      setErrors(nextErrors);
    }
    if (valid.length === 0) return;

    setIsProcessing(true);
    try {
      await onImportFiles(valid, target, notebookTitle.trim() || undefined);
      onClose();
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'Failed to import image(s).',
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    const files = Array.from(event.dataTransfer.files);
    void processFiles(files);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isProcessing) onClose();
      }}
      title="Import Images"
      description="Supports PNG, JPG, JPEG, WEBP, GIF, and SVG (up to 15 MB per file)."
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="inkflow-touch-target cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
          >
            Cancel
          </button>
          {onOpenCamera && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => {
                onClose();
                onOpenCamera();
              }}
              className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
            >
              <Camera className="h-4 w-4 text-accent" />
              Camera
            </button>
          )}
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => inputRef.current?.click()}
            className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4" />
            Choose Files
          </button>
        </>
      }
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif,.svg"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) void processFiles(files);
        }}
      />

      <div className="space-y-4">
        {/* Destination selector */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
            Import Destination
          </span>
          <div className="grid gap-2 sm:grid-cols-3">
            {allowCurrentPage && (
              <button
                type="button"
                onClick={() => setTarget('current-page')}
                className={`inkflow-touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  target === 'current-page'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted hover:text-fg'
                }`}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Current Page
              </button>
            )}
            {allowNewPage && (
              <button
                type="button"
                onClick={() => setTarget('new-page')}
                className={`inkflow-touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  target === 'new-page'
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted hover:text-fg'
                }`}
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                New Page
              </button>
            )}
            <button
              type="button"
              onClick={() => setTarget('new-notebook')}
              className={`inkflow-touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                target === 'new-notebook'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-fg-muted hover:text-fg'
              }`}
            >
              <BookPlus className="h-3.5 w-3.5" />
              New Notebook
            </button>
          </div>
        </div>

        {target === 'new-notebook' && (
          <div>
            <label
              htmlFor="img-nb-title"
              className="mb-1 block text-xs font-semibold text-fg-muted"
            >
              Notebook Title (Optional)
            </label>
            <input
              id="img-nb-title"
              type="text"
              value={notebookTitle}
              onChange={(e) => setNotebookTitle(e.target.value)}
              placeholder="Defaults to image filename"
              className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
            />
          </div>
        )}

        {/* Drag & Drop Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => !isProcessing && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
            isDragOver
              ? 'border-accent bg-accent-soft/60 text-accent'
              : 'border-border-strong bg-surface-muted/40 text-fg-muted hover:border-accent'
          }`}
        >
          {isProcessing ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-accent" />
              <p className="mt-3 text-sm font-medium text-fg">
                Importing images into IndexedDB…
              </p>
            </>
          ) : (
            <>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-fg">
                Drop image(s) here or tap to browse
              </p>
              <p className="mt-1 text-xs text-fg-subtle">
                Tip: You can also press <strong>Ctrl/Cmd + V</strong> directly on
                the editor canvas to paste copied images.
              </p>
            </>
          )}
        </div>

        {errors.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-fg">
            {errors.map((err, i) => (
              <div key={i} className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
