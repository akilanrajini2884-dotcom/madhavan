import { useState } from 'react';
import {
  Archive,
  Download,
  FileImage,
  Images,
  Layers,
  Loader2,
} from 'lucide-react';
import {
  downloadImageBytes,
  encodeImageObject,
  exportImagesBatch,
  exportNotebookAsZip,
  renderPageToImageBytes,
  sanitizeFileName,
  type ExportImageFormat,
  type ImageExportOptions,
} from '../../services/exportService';
import type { ImageObject } from '../../types/canvas';
import type { Notebook, Page } from '../../types/notebook';
import { Modal } from '../ui';

export type ExportScope = 'selected-image' | 'all-images' | 'current-page' | 'notebook';

interface ImageExportModalProps {
  open: boolean;
  onClose: () => void;
  defaultScope?: ExportScope;
  notebook: Notebook;
  pages: Page[];
  activePage: Page;
  pageImages: ImageObject[];
  selectedImage: ImageObject | null;
  onExportDone?: (message: string) => void;
}

export function ImageExportModal({
  open,
  onClose,
  defaultScope,
  notebook,
  pages,
  activePage,
  pageImages,
  selectedImage,
  onExportDone,
}: ImageExportModalProps) {
  const initialScope: ExportScope =
    defaultScope ??
    (selectedImage ? 'selected-image' : 'current-page');

  const [scope, setScope] = useState<ExportScope>(initialScope);
  const [format, setFormat] = useState<ExportImageFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [transparentBg, setTransparentBg] = useState(false);
  const [includeMarkup, setIncludeMarkup] = useState(true);
  const [includePaperBg, setIncludePaperBg] = useState(true);
  const [batchMode, setBatchMode] = useState<'zip' | 'separate'>('zip');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasMarkupOnSelected = Boolean(
    selectedImage?.baseSrc &&
      (selectedImage.markupStrokes?.length ?? 0) > 0,
  );

  const handleExport = async () => {
    setError(null);
    setExporting(true);
    setProgress(null);

    const options: ImageExportOptions = {
      format,
      quality,
      transparentBg: format !== 'jpg' && transparentBg,
      includeMarkup,
      includePaperBg,
    };

    try {
      if (scope === 'selected-image' && selectedImage) {
        const bytes = await encodeImageObject(selectedImage, options);
        const name = sanitizeFileName(
          (selectedImage.alt || 'image').replace(/\.[^.]+$/, ''),
        );
        const suffix = hasMarkupOnSelected
          ? includeMarkup
            ? '-marked'
            : '-original'
          : '';
        downloadImageBytes(bytes, `${name}${suffix}.${format}`, format);
        onExportDone?.(`Exported “${name}${suffix}.${format}”.`);
      } else if (scope === 'all-images') {
        await exportImagesBatch(
          pageImages,
          options,
          batchMode,
          notebook.title,
          (current, total) => setProgress({ current, total }),
        );
        onExportDone?.(
          batchMode === 'zip'
            ? `Exported ${pageImages.length} images as ZIP.`
            : `Downloaded ${pageImages.length} images.`,
        );
      } else if (scope === 'current-page') {
        const bytes = await renderPageToImageBytes(activePage, options);
        const filename = `${sanitizeFileName(notebook.title)}-${sanitizeFileName(activePage.title)}.${format}`;
        downloadImageBytes(bytes, filename, format);
        onExportDone?.(`Exported “${filename}”.`);
      } else {
        await exportNotebookAsZip(notebook, pages, options, (current, total) =>
          setProgress({ current, total }),
        );
        onExportDone?.(`Exported all ${pages.length} pages as ZIP.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
      setProgress(null);
    }
  };

  const scopeOptions: Array<{
    id: ExportScope;
    label: string;
    icon: typeof FileImage;
    disabled: boolean;
  }> = [
    {
      id: 'selected-image',
      label: 'Selected Image',
      icon: FileImage,
      disabled: !selectedImage,
    },
    {
      id: 'all-images',
      label: `All Images (${pageImages.length})`,
      icon: Images,
      disabled: pageImages.length === 0,
    },
    {
      id: 'current-page',
      label: 'Current Page',
      icon: Layers,
      disabled: false,
    },
    {
      id: 'notebook',
      label: `Full Notebook (${pages.length})`,
      icon: Archive,
      disabled: pages.length === 0,
    },
  ];

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!exporting) onClose();
      }}
      title="Export Images & Pages"
      description="Export single images (with or without markup), batch ZIP, or full annotated pages."
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="inkflow-touch-target cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              exporting ||
              (scope === 'selected-image' && !selectedImage) ||
              (scope === 'all-images' && pageImages.length === 0)
            }
            onClick={() => void handleExport()}
            className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Exporting…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Export
              </>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {/* Scope */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
            What to Export
          </span>
          <div className="grid grid-cols-2 gap-2">
            {scopeOptions.map(({ id, label, icon: Icon, disabled }) => (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => setScope(id)}
                className={`inkflow-touch-target flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  scope === id
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-fg-muted hover:text-fg'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Format */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
            Image Format
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(['png', 'jpg', 'webp'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormat(fmt)}
                className={`inkflow-touch-target cursor-pointer rounded-xl border py-2 text-xs font-bold uppercase transition ${
                  format === fmt
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-border bg-surface text-fg-muted hover:text-fg'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>

        {/* Quality slider for JPG / WEBP */}
        {format !== 'png' && (
          <label className="flex items-center gap-3 text-xs text-fg-muted">
            <span className="w-16 font-semibold">Quality</span>
            <input
              type="range"
              min={0.3}
              max={1}
              step={0.02}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-10 text-right font-mono text-fg">
              {Math.round(quality * 100)}%
            </span>
          </label>
        )}

        {/* Options toggles */}
        <div className="space-y-2 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs">
          {(scope === 'selected-image' || scope === 'all-images') && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-fg">Markup Strokes</p>
                <p className="text-[11px] text-fg-subtle">
                  Toggle between flattened markup and clean original image.
                </p>
              </div>
              <div className="flex rounded-lg border border-border bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setIncludeMarkup(true)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold ${
                    includeMarkup
                      ? 'bg-accent text-accent-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  With Markup
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeMarkup(false)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold ${
                    !includeMarkup
                      ? 'bg-accent text-accent-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  Clean Original
                </button>
              </div>
            </div>
          )}

          {format !== 'jpg' && (
            <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
              <span className="font-medium text-fg">
                Transparent background
              </span>
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-accent"
              />
            </label>
          )}

          {(scope === 'current-page' || scope === 'notebook') &&
            !transparentBg && (
              <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                <span className="font-medium text-fg">
                  Include paper template (grid / ruled / dots)
                </span>
                <input
                  type="checkbox"
                  checked={includePaperBg}
                  onChange={(e) => setIncludePaperBg(e.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-accent"
                />
              </label>
            )}

          {scope === 'all-images' && pageImages.length > 1 && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="font-medium text-fg">Download as</span>
              <div className="flex rounded-lg border border-border bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setBatchMode('zip')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    batchMode === 'zip'
                      ? 'bg-accent text-accent-fg'
                      : 'text-fg-muted'
                  }`}
                >
                  ZIP Bundle
                </button>
                <button
                  type="button"
                  onClick={() => setBatchMode('separate')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    batchMode === 'separate'
                      ? 'bg-accent text-accent-fg'
                      : 'text-fg-muted'
                  }`}
                >
                  Separate Files
                </button>
              </div>
            </div>
          )}
        </div>

        {progress && (
          <div className="space-y-1.5 text-center text-xs text-fg-muted">
            <p>
              Processing {progress.current} of {progress.total}…
            </p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full bg-accent transition-all"
                style={{
                  width: `${Math.round(
                    (progress.current / Math.max(1, progress.total)) * 100,
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
