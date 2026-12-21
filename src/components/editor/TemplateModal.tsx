import { useRef, useState } from 'react';
import { Check, ImagePlus, Trash2 } from 'lucide-react';
import {
  ALL_TEMPLATES,
  buildTemplateDataUrl,
  getPageDimensions,
  LINE_COLOR_PRESETS,
  PAPER_COLOR_PRESETS,
} from '../../lib/templates';
import { readFileAsDataUrl, validateImageFile } from '../../services/exportService';
import type {
  Page,
  PageOrientation,
  PageSize,
  PageTemplateConfig,
  PaperTemplate,
} from '../../types/notebook';
import { Modal } from '../ui';

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  activePage: Page;
  onApplyToCurrentPage: (payload: {
    template: PaperTemplate;
    backgroundColor: string;
    size: PageSize;
    orientation: PageOrientation;
    width: number;
    height: number;
    templateConfig: PageTemplateConfig;
  }) => void;
  onSetAsNotebookDefault: (payload: {
    template: PaperTemplate;
    size: PageSize;
    orientation: PageOrientation;
    templateConfig: PageTemplateConfig;
  }) => void;
}

const CATEGORIES = ['All', 'Basic', 'Structured', 'Planners', 'Study', 'Creative'] as const;

export function TemplateModal({
  open,
  onClose,
  activePage,
  onApplyToCurrentPage,
  onSetAsNotebookDefault,
}: TemplateModalProps) {
  const bgInputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [template, setTemplate] = useState<PaperTemplate>(activePage.template);
  const [backgroundColor, setBackgroundColor] = useState(
    activePage.backgroundColor || '#ffffff',
  );
  const [lineColor, setLineColor] = useState(
    activePage.templateConfig?.lineColor ?? '#cbd5e1',
  );
  const [lineSpacing, setLineSpacing] = useState(
    activePage.templateConfig?.lineSpacing ?? 26,
  );
  const [margin, setMargin] = useState(activePage.templateConfig?.margin ?? 36);
  const [size, setSize] = useState<PageSize>(activePage.size || 'a4');
  const [orientation, setOrientation] = useState<PageOrientation>(
    activePage.orientation || 'portrait',
  );
  const [bgImage, setBgImage] = useState<string | null>(
    activePage.templateConfig?.backgroundImage ?? null,
  );
  const [bgOpacity, setBgOpacity] = useState(
    activePage.templateConfig?.backgroundImageOpacity ?? 0.9,
  );
  const [bgError, setBgError] = useState<string | null>(null);

  const filtered =
    category === 'All'
      ? ALL_TEMPLATES
      : ALL_TEMPLATES.filter((t) => t.category === category);

  const currentConfig: PageTemplateConfig = {
    lineColor,
    lineSpacing,
    margin,
    backgroundImage: bgImage,
    backgroundImageOpacity: bgOpacity,
  };

  const handleUploadBg = async (file: File) => {
    const err = validateImageFile(file);
    if (err) {
      setBgError(err);
      return;
    }
    setBgError(null);
    const dataUrl = await readFileAsDataUrl(file);
    setBgImage(dataUrl);
    setTemplate('custom');
  };

  const handleApplyPage = () => {
    const dims = getPageDimensions(size, orientation);
    onApplyToCurrentPage({
      template,
      backgroundColor,
      size,
      orientation,
      width: dims.width,
      height: dims.height,
      templateConfig: currentConfig,
    });
    onClose();
  };

  const handleSetDefault = () => {
    onSetAsNotebookDefault({
      template,
      size,
      orientation,
      templateConfig: currentConfig,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Template Gallery & Page Setup"
      description="Choose from 16 vector templates and customize paper colors, lines, margins, size, and backgrounds."
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={handleSetDefault}
            className="inkflow-touch-target mr-auto cursor-pointer rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent-soft"
          >
            Set as Default for New Pages
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inkflow-touch-target cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyPage}
            className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
          >
            <Check className="h-4 w-4" />
            Apply to Page
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-accent text-accent-fg'
                  : 'bg-surface-muted text-fg-muted hover:text-fg'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* 16-Template Gallery Grid */}
        <div className="grid max-h-64 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
          {filtered.map((item) => {
            const isSelected = template === item.id;
            const previewUrl = buildTemplateDataUrl(
              item.id,
              180,
              240,
              backgroundColor,
              {
                lineColor,
                lineSpacing: Math.max(14, Math.round(item.defaultLineSpacing * 0.65)),
                margin: Math.max(10, Math.round(item.defaultMargin * 0.35)),
              },
            );

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTemplate(item.id);
                  setLineSpacing(item.defaultLineSpacing);
                  setMargin(item.defaultMargin);
                }}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition ${
                  isSelected
                    ? 'border-accent ring-2 ring-accent/40'
                    : 'border-border hover:border-border-strong'
                }`}
              >
                <div className="relative h-28 w-full overflow-hidden border-b border-border bg-white">
                  {item.id === 'custom' && bgImage ? (
                    <img
                      src={bgImage}
                      alt="Custom background"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt={item.label}
                      className="h-full w-full object-cover"
                    />
                  )}
                  {isSelected && (
                    <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div className="bg-surface px-2.5 py-2">
                  <div className="truncate text-xs font-semibold text-fg">
                    {item.label}
                  </div>
                  <div className="truncate text-[10px] text-fg-subtle">
                    {item.category}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Customization Controls */}
        <div className="grid gap-4 rounded-2xl border border-border bg-surface-muted/35 p-4 text-xs sm:grid-cols-2">
          {/* Paper Color */}
          <div>
            <span className="mb-1.5 block font-semibold text-fg-muted">
              Paper Color
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PAPER_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  onClick={() => setBackgroundColor(preset.value)}
                  style={{ backgroundColor: preset.value }}
                  className={`h-6 w-6 cursor-pointer rounded-full border border-border-strong ${
                    backgroundColor.toLowerCase() === preset.value.toLowerCase()
                      ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                      : ''
                  }`}
                />
              ))}
              <input
                type="color"
                value={backgroundColor}
                onChange={(e) => setBackgroundColor(e.target.value)}
                aria-label="Custom paper color"
                className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
              />
            </div>
          </div>

          {/* Line Color */}
          <div>
            <span className="mb-1.5 block font-semibold text-fg-muted">
              Line / Grid Color
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {LINE_COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Line color ${c}`}
                  onClick={() => setLineColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-6 w-6 cursor-pointer rounded-full border border-black/15 ${
                    lineColor.toLowerCase() === c.toLowerCase()
                      ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                      : ''
                  }`}
                />
              ))}
              <input
                type="color"
                value={lineColor}
                onChange={(e) => setLineColor(e.target.value)}
                aria-label="Custom line color"
                className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
              />
            </div>
          </div>

          {/* Line Spacing */}
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-24 font-semibold">Line Spacing</span>
            <input
              type="range"
              min={16}
              max={48}
              step={2}
              value={lineSpacing}
              onChange={(e) => setLineSpacing(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-10 text-right font-mono text-fg">
              {lineSpacing}px
            </span>
          </label>

          {/* Margins */}
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-24 font-semibold">Margins</span>
            <input
              type="range"
              min={12}
              max={72}
              step={4}
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-10 text-right font-mono text-fg">{margin}px</span>
          </label>

          {/* Page Size */}
          <div>
            <span className="mb-1.5 block font-semibold text-fg-muted">
              Page Size
            </span>
            <div className="flex gap-1.5">
              {(['a4', 'letter', 'infinite'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSize(s)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1.5 font-semibold uppercase transition ${
                    size === s
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border bg-surface text-fg-muted hover:text-fg'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Orientation */}
          <div>
            <span className="mb-1.5 block font-semibold text-fg-muted">
              Orientation
            </span>
            <div className="flex gap-1.5">
              {(['portrait', 'landscape'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOrientation(o)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 font-semibold capitalize transition ${
                    orientation === o
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border bg-surface text-fg-muted hover:text-fg'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Background Image */}
          <div className="sm:col-span-2">
            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleUploadBg(file);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-fg hover:bg-surface-muted"
              >
                <ImagePlus className="h-3.5 w-3.5 text-accent" />
                {bgImage ? 'Change Background Image' : 'Upload Custom Background'}
              </button>
              {bgImage && (
                <>
                  <label className="flex items-center gap-2 text-fg-muted">
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={bgOpacity}
                      onChange={(e) => setBgOpacity(Number(e.target.value))}
                      className="h-1.5 w-20 cursor-pointer accent-accent"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setBgImage(null)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </>
              )}
              {bgError && (
                <span className="text-rose-500">{bgError}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
