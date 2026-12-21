import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BookmarkPlus,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Crop,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Highlighter,
  ImagePlus,
  MessageSquare,
  PenLine,
  PenTool,
  RotateCw,
  Ruler,
  ScanText,
  Shapes,
  SlidersHorizontal,
  Strikethrough,
  Trash2,
  Underline,
  WandSparkles,
  X,
} from 'lucide-react';
import { ALL_EDITOR_FONTS } from '../../lib/fonts';
import { COLOR_SWATCHES, PEN_STYLE_META } from '../../lib/inkEngine';
import { useLongPress } from '../../lib/useLongPress';
import { useCanvasStore } from '../../store/useCanvasStore';
import type {
  EraserMode,
  HandwritingFontFamily,
  ImageObject,
  ShapeType,
} from '../../types/canvas';
import type { PdfAnnotationKind } from '../../types/pdf';

interface PropertyBarProps {
  hasSelection: boolean;
  hasSelectedStrokes: boolean;
  selectionCount: number;
  hasClipboard: boolean;
  selectedImage: ImageObject | null;
  onCopySelection: () => void;
  onPasteSelection: () => void;
  onDeleteSelection: () => void;
  onConvertHandwriting: () => void;
  onRequestClearPage: () => void;
  onTriggerImageUpload: () => void;
  onOpenCamera: () => void;
  onOpenImageOcr: () => void;
  onOpenCropImage: () => void;
  onOpenMarkupImage: () => void;
  onOpenExportImages: (scope?: 'selected-image' | 'all-images' | 'current-page' | 'notebook') => void;
  onOpenSignature: () => void;
  onToggleConvertedBox: () => void;
  onUpdateSelectedImage: (patch: Partial<ImageObject>) => void;
  onDuplicateSelectedImage: () => void;
  onDeleteSelectedImage: () => void;
  onReorderSelectedImage: (
    direction: 'front' | 'forward' | 'backward' | 'back',
  ) => void;
}

const ERASER_MODES: Array<{ id: EraserMode; label: string; desc: string }> = [
  { id: 'pixel', label: 'Partial / Pixel', desc: 'Erase only where touched' },
  { id: 'stroke', label: 'Whole Stroke', desc: 'Remove full strokes' },
  { id: 'object', label: 'Object', desc: 'Remove shapes & objects' },
];

export function PropertyBar({
  hasSelection,
  hasSelectedStrokes,
  selectionCount,
  hasClipboard,
  selectedImage,
  onCopySelection,
  onPasteSelection,
  onDeleteSelection,
  onConvertHandwriting,
  onRequestClearPage,
  onTriggerImageUpload,
  onOpenCamera,
  onOpenImageOcr,
  onOpenCropImage,
  onOpenMarkupImage,
  onOpenExportImages,
  onOpenSignature,
  onToggleConvertedBox,
  onUpdateSelectedImage,
  onDuplicateSelectedImage,
  onDeleteSelectedImage,
  onReorderSelectedImage,
}: PropertyBarProps) {
  const {
    activeTool,
    penConfig,
    eraserMode,
    eraserSize,
    pdfAnnotationKind,
    pdfAnnotationColor,
    pdfAnnotationOpacity,
    liveTextMode,
    liveTextLanguage,
    liveTextFont,
    activeShapeType,
    shapeStrokeColor,
    shapeFillColor,
    shapeStrokeWidth,
    shapeStrokeStyle,
    snapToGrid,
    showRulers,
    shapeRecognition,
    favoritePresets,
    selectPenStyle,
    updatePenConfig,
    setEraserMode,
    setEraserSize,
    setPdfAnnotationKind,
    setPdfAnnotationColor,
    setPdfAnnotationOpacity,
    toggleLiveTextMode,
    setLiveTextLanguage,
    setLiveTextFont,
    setActiveShapeType,
    setShapeStrokeColor,
    setShapeFillColor,
    setShapeStrokeWidth,
    setShapeStrokeStyle,
    toggleSnapToGrid,
    toggleShowRulers,
    toggleShapeRecognition,
    saveFavoritePreset,
    removeFavoritePreset,
    applyPreset,
  } = useCanvasStore();

  const [showCustomSliders, setShowCustomSliders] = useState(false);

  const liveTextLongPress = useLongPress({
    delayMs: 500,
    onShortPress: toggleLiveTextMode,
    onLongPress: onToggleConvertedBox,
  });

  if (activeTool === 'pen' || activeTool === 'highlighter') {
    const isCustom = penConfig.style === 'custom';

    return (
      <div className="border-b border-border bg-surface/95 px-3 py-2 text-xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-1">
            {PEN_STYLE_META.map((pen) => {
              const isActive = penConfig.style === pen.id;
              return (
                <button
                  key={pen.id}
                  type="button"
                  title={pen.description}
                  onClick={() => {
                    selectPenStyle(pen.id);
                    if (pen.id === 'custom') setShowCustomSliders(true);
                  }}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    isActive
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'bg-surface-muted/70 text-fg-muted hover:text-fg'
                  }`}
                >
                  {pen.label}
                </button>
              );
            })}
          </div>

          <div className="hidden h-5 w-px bg-border lg:block" />

          <div className="flex items-center gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {COLOR_SWATCHES.slice(0, 10).map((swatch) => {
                const isSelected =
                  penConfig.color.toLowerCase() === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    title={swatch}
                    aria-label={`Select color ${swatch}`}
                    onClick={() => updatePenConfig({ color: swatch })}
                    style={{ backgroundColor: swatch }}
                    className={`h-5 w-5 cursor-pointer rounded-full border border-black/15 transition hover:scale-110 ${
                      isSelected
                        ? 'scale-110 ring-2 ring-accent ring-offset-1 ring-offset-surface'
                        : ''
                    }`}
                  />
                );
              })}
            </div>

            <label
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-fg-muted"
              title="Custom HEX color picker"
            >
              <input
                type="color"
                value={penConfig.color}
                onChange={(e) => updatePenConfig({ color: e.target.value })}
                className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
              />
              <span className="uppercase">{penConfig.color}</span>
            </label>
          </div>

          <div className="hidden h-5 w-px bg-border lg:block" />

          <label className="flex items-center gap-2 text-fg-muted">
            <span>Size</span>
            <input
              type="range"
              min={1}
              max={activeTool === 'highlighter' ? 48 : 32}
              step={0.5}
              value={penConfig.size}
              onChange={(e) =>
                updatePenConfig({ size: Number(e.target.value) })
              }
              className="h-1.5 w-20 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-[11px] text-fg">
              {penConfig.size}px
            </span>
          </label>

          <label className="flex items-center gap-2 text-fg-muted">
            <span>Opacity</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={penConfig.opacity}
              onChange={(e) =>
                updatePenConfig({ opacity: Number(e.target.value) })
              }
              className="h-1.5 w-16 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-[11px] text-fg">
              {Math.round(penConfig.opacity * 100)}%
            </span>
          </label>

          <button
            type="button"
            onClick={() =>
              updatePenConfig({
                pressureSensitive: !penConfig.pressureSensitive,
              })
            }
            className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              penConfig.pressureSensitive
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-fg-subtle'
            }`}
          >
            Pressure {penConfig.pressureSensitive ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowCustomSliders((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              showCustomSliders || isCustom
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-fg-muted hover:text-fg'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Tune
          </button>

          <button
            type="button"
            onClick={() => saveFavoritePreset()}
            title="Save current pen as favorite preset"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-fg-muted transition hover:bg-surface-muted hover:text-fg"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-accent" />
            Save
          </button>

          <button
            type="button"
            data-live-text-trigger="true"
            {...liveTextLongPress.handlers}
            title="Tap to toggle Live Text Mode · Hold (0.5s) to open Converted toolbar"
            className={`inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              liveTextLongPress.isPressing ? 'scale-95 ring-2 ring-accent/60' : ''
            } ${
              liveTextMode
                ? 'border-accent bg-accent text-accent-fg shadow-xs'
                : 'border-border bg-accent-soft text-accent hover:opacity-90'
            }`}
          >
            <WandSparkles className="h-3.5 w-3.5" />
            Live Text {liveTextMode ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={toggleShapeRecognition}
            title="Auto-convert rough drawn circles, rectangles, triangles, and lines into crisp vector shapes"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              shapeRecognition
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-fg-subtle hover:text-fg'
            }`}
          >
            <Shapes className="h-3.5 w-3.5" />
            Snap Shapes
          </button>
        </div>

        {liveTextMode && (
          <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-border/60 pt-2 text-[11px]">
            <span className="font-semibold text-accent">
              Live Write-to-Text (Scribble):
            </span>
            <select
              value={liveTextLanguage}
              onChange={(e) =>
                setLiveTextLanguage(e.target.value as 'en' | 'ta')
              }
              aria-label="Live text language"
              className="h-7 cursor-pointer rounded-lg border border-border bg-bg px-2 text-xs text-fg"
            >
              <option value="en">English</option>
              <option value="ta">Tamil (தமிழ்)</option>
            </select>
            <select
              value={liveTextFont}
              onChange={(e) =>
                setLiveTextFont(e.target.value as HandwritingFontFamily)
              }
              aria-label="Live text target font"
              className="h-7 cursor-pointer rounded-lg border border-border bg-bg px-2 text-xs text-fg"
            >
              {ALL_EDITOR_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  Font: {f.label}
                </option>
              ))}
            </select>
            <span className="text-fg-subtle">
              Pause ~1.2s or move to next line to auto-convert inline.
            </span>
          </div>
        )}

        {favoritePresets.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
            <span className="text-[11px] font-medium text-fg-subtle">
              Presets:
            </span>
            {favoritePresets.map((preset) => (
              <div
                key={preset.id}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2 py-0.5"
              >
                <button
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-fg hover:text-accent"
                >
                  <span
                    style={{ backgroundColor: preset.config.color }}
                    className="h-2.5 w-2.5 rounded-full border border-black/15"
                  />
                  <span>{preset.name}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove preset ${preset.name}`}
                  onClick={() => removeFavoritePreset(preset.id)}
                  className="cursor-pointer rounded-full p-0.5 text-fg-subtle hover:text-rose-500"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {showCustomSliders && (
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/60 pt-2">
            <label className="flex items-center gap-2 text-fg-muted">
              <span>Thinning</span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={penConfig.thinning}
                onChange={(e) =>
                  updatePenConfig({
                    style: 'custom',
                    thinning: Number(e.target.value),
                  })
                }
                className="h-1.5 w-20 cursor-pointer accent-accent"
              />
              <span className="w-8 font-mono text-[11px] text-fg">
                {penConfig.thinning.toFixed(2)}
              </span>
            </label>
            <label className="flex items-center gap-2 text-fg-muted">
              <span>Smoothing</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={penConfig.smoothing}
                onChange={(e) =>
                  updatePenConfig({
                    style: 'custom',
                    smoothing: Number(e.target.value),
                  })
                }
                className="h-1.5 w-20 cursor-pointer accent-accent"
              />
              <span className="w-8 font-mono text-[11px] text-fg">
                {penConfig.smoothing.toFixed(2)}
              </span>
            </label>
            <label className="flex items-center gap-2 text-fg-muted">
              <span>Streamline</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={penConfig.streamline}
                onChange={(e) =>
                  updatePenConfig({
                    style: 'custom',
                    streamline: Number(e.target.value),
                  })
                }
                className="h-1.5 w-20 cursor-pointer accent-accent"
              />
              <span className="w-8 font-mono text-[11px] text-fg">
                {penConfig.streamline.toFixed(2)}
              </span>
            </label>
            <label className="flex items-center gap-2 text-fg-muted">
              <span>Taper In/Out</span>
              <input
                type="range"
                min={0}
                max={40}
                step={2}
                value={penConfig.taperStart}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  updatePenConfig({
                    style: 'custom',
                    taperStart: val,
                    taperEnd: Math.round(val * 1.2),
                  });
                }}
                className="h-1.5 w-20 cursor-pointer accent-accent"
              />
              <span className="w-8 font-mono text-[11px] text-fg">
                {penConfig.taperStart}
              </span>
            </label>
          </div>
        )}
      </div>
    );
  }

  if (activeTool === 'eraser') {
    return (
      <div className="flex flex-wrap items-center gap-4 border-b border-border bg-surface/95 px-4 py-2 text-xs backdrop-blur-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
          <Eraser className="h-3.5 w-3.5 text-accent" />
          Eraser Mode:
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {ERASER_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              title={mode.desc}
              onClick={() => setEraserMode(mode.id)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                eraserMode === mode.id
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'bg-surface-muted/70 text-fg-muted hover:text-fg'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-fg-muted">
          <span>Eraser Size</span>
          <input
            type="range"
            min={6}
            max={54}
            step={2}
            value={eraserSize}
            onChange={(e) => setEraserSize(Number(e.target.value))}
            className="h-1.5 w-24 cursor-pointer accent-accent"
          />
          <span
            aria-hidden="true"
            style={{
              width: `${Math.max(8, Math.min(24, eraserSize * 0.6))}px`,
              height: `${Math.max(8, Math.min(24, eraserSize * 0.6))}px`,
            }}
            className="inline-block shrink-0 rounded-full border border-sky-500 bg-sky-500/20"
          />
          <span className="w-8 font-mono text-[11px] text-fg">
            {eraserSize}px
          </span>
        </label>

        <button
          type="button"
          onClick={onRequestClearPage}
          className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Entire Page
        </button>
      </div>
    );
  }

  if (activeTool === 'lasso') {
    return (
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface/95 px-4 py-2 text-xs backdrop-blur-xs">
        <span className="font-semibold text-fg">Lasso Selection:</span>
        <span className="text-fg-muted">
          {hasSelection
            ? `${selectionCount} ${selectionCount === 1 ? 'item' : 'items'} selected · drag inside to move, corners resize, top dot rotates`
            : 'Draw a freehand loop around strokes or shapes to select them.'}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          {hasSelectedStrokes && (
            <button
              type="button"
              onClick={onConvertHandwriting}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-fg hover:bg-accent-hover"
            >
              <ScanText className="h-3.5 w-3.5" />
              Convert to Text
            </button>
          )}
          {hasSelection && (
            <button
              type="button"
              onClick={onCopySelection}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 font-medium text-fg hover:bg-surface-muted"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </button>
          )}
          {hasClipboard && (
            <button
              type="button"
              onClick={onPasteSelection}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 font-medium text-accent hover:bg-accent-soft"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>
          )}
          {hasSelection && (
            <button
              type="button"
              onClick={onDeleteSelection}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 font-medium text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>
    );
  }

  if (activeTool === 'image') {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface/95 px-3 py-2 text-xs backdrop-blur-xs">
        <button
          type="button"
          onClick={onTriggerImageUpload}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 font-semibold text-accent-fg shadow-xs hover:bg-accent-hover"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          Upload Images
        </button>
        <button
          type="button"
          onClick={onOpenCamera}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-fg hover:bg-surface-muted"
        >
          <Camera className="h-3.5 w-3.5" />
          Camera
        </button>
        <button
          type="button"
          onClick={onOpenImageOcr}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-accent-soft px-2.5 py-1.5 font-semibold text-accent hover:opacity-90"
        >
          <ScanText className="h-3.5 w-3.5" />
          Image OCR
        </button>
        <button
          type="button"
          onClick={() =>
            onOpenExportImages(
              selectedImage ? 'selected-image' : 'all-images',
            )
          }
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-fg hover:bg-surface-muted"
        >
          <Download className="h-3.5 w-3.5 text-accent" />
          Export
        </button>

        {selectedImage ? (
          <>
            <div className="mx-1 h-5 w-px bg-border" />

            <button
              type="button"
              title="Mark Up image (Apple Notes style)"
              onClick={onOpenMarkupImage}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 font-semibold text-slate-950 shadow-xs hover:bg-amber-300"
            >
              <PenTool className="h-3.5 w-3.5" />
              Mark Up
            </button>
            <button
              type="button"
              title="Crop image"
              onClick={onOpenCropImage}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-fg hover:bg-surface-muted"
            >
              <Crop className="h-3.5 w-3.5" />
              Crop
            </button>
            <button
              type="button"
              title="Rotate 90° clockwise"
              onClick={() =>
                onUpdateSelectedImage({
                  rotation: (selectedImage.rotation + 90) % 360,
                })
              }
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg hover:bg-surface-muted"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Flip horizontal"
              onClick={() =>
                onUpdateSelectedImage({ flipX: !selectedImage.flipX })
              }
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition ${
                selectedImage.flipX
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-fg hover:bg-surface-muted'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Flip vertical"
              onClick={() =>
                onUpdateSelectedImage({ flipY: !selectedImage.flipY })
              }
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition ${
                selectedImage.flipY
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-fg hover:bg-surface-muted'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
            </button>

            <label className="ml-1 flex items-center gap-1.5 text-fg-muted">
              <span>Opacity</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedImage.opacity}
                onChange={(e) =>
                  onUpdateSelectedImage({ opacity: Number(e.target.value) })
                }
                className="h-1.5 w-16 cursor-pointer accent-accent"
              />
            </label>

            <label className="flex items-center gap-1.5 text-fg-muted">
              <span>Border</span>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={selectedImage.borderWidth ?? 0}
                onChange={(e) =>
                  onUpdateSelectedImage({ borderWidth: Number(e.target.value) })
                }
                className="h-1.5 w-14 cursor-pointer accent-accent"
              />
              <input
                type="color"
                value={selectedImage.borderColor ?? '#0f172a'}
                onChange={(e) =>
                  onUpdateSelectedImage({ borderColor: e.target.value })
                }
                aria-label="Border color"
                className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>

            <div className="flex items-center gap-0.5 rounded-lg border border-border bg-bg p-0.5">
              <button
                type="button"
                title="Bring to front"
                onClick={() => onReorderSelectedImage('front')}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
              >
                <ArrowUpToLine className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Bring forward"
                onClick={() => onReorderSelectedImage('forward')}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Send backward"
                onClick={() => onReorderSelectedImage('backward')}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Send to back"
                onClick={() => onReorderSelectedImage('back')}
                className="cursor-pointer rounded p-1 text-fg-muted hover:bg-surface-muted hover:text-fg"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              title="Duplicate image"
              onClick={onDuplicateSelectedImage}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg hover:bg-surface-muted"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Delete image"
              onClick={onDeleteSelectedImage}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <span className="ml-2 text-fg-subtle">
            Drag &amp; drop images onto canvas, or click any image to crop,
            rotate, flip &amp; reorder.
          </span>
        )}
      </div>
    );
  }

  if (activeTool === 'shape') {
    const shapeOptions: Array<{ id: ShapeType; label: string }> = [
      { id: 'rectangle', label: 'Rect' },
      { id: 'rounded-rect', label: 'Rounded' },
      { id: 'ellipse', label: 'Circle' },
      { id: 'triangle', label: 'Triangle' },
      { id: 'diamond', label: 'Diamond' },
      { id: 'polygon', label: 'Hexagon' },
      { id: 'star', label: 'Star' },
      { id: 'line', label: 'Line' },
      { id: 'curved-line', label: 'Curve' },
      { id: 'arrow', label: 'Arrow' },
      { id: 'connector', label: 'Connector' },
      { id: 'process', label: 'Process' },
      { id: 'decision', label: 'Decision' },
      { id: 'terminator', label: 'Start/End' },
      { id: 'database', label: 'Database' },
    ];

    return (
      <div className="border-b border-border bg-surface/95 px-3 py-2 text-xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {shapeOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setActiveShapeType(opt.id)}
              className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                activeShapeType === opt.id
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'bg-surface-muted/70 text-fg-muted hover:text-fg'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 pt-2">
          <label className="flex items-center gap-1.5 text-fg-muted">
            <span>Stroke</span>
            <input
              type="color"
              value={shapeStrokeColor}
              onChange={(e) => setShapeStrokeColor(e.target.value)}
              className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>
          <label className="flex items-center gap-1.5 text-fg-muted">
            <span>Fill</span>
            <input
              type="color"
              value={
                shapeFillColor === 'transparent' ? '#eef2ff' : shapeFillColor
              }
              onChange={(e) => setShapeFillColor(e.target.value)}
              className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
            />
            <button
              type="button"
              onClick={() =>
                setShapeFillColor(
                  shapeFillColor === 'transparent' ? '#eef2ff' : 'transparent',
                )
              }
              className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                shapeFillColor === 'transparent'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-fg-subtle'
              }`}
            >
              {shapeFillColor === 'transparent' ? 'No Fill' : 'Filled'}
            </button>
          </label>

          <label className="flex items-center gap-1.5 text-fg-muted">
            <span>Width</span>
            <input
              type="range"
              min={1}
              max={12}
              step={0.5}
              value={shapeStrokeWidth}
              onChange={(e) => setShapeStrokeWidth(Number(e.target.value))}
              className="h-1.5 w-16 cursor-pointer accent-accent"
            />
            <span className="w-7 font-mono text-fg">{shapeStrokeWidth}px</span>
          </label>

          <select
            value={shapeStrokeStyle}
            onChange={(e) =>
              setShapeStrokeStyle(
                e.target.value as 'solid' | 'dashed' | 'dotted',
              )
            }
            aria-label="Line style"
            className="h-7 cursor-pointer rounded-lg border border-border bg-bg px-2 text-xs text-fg"
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
          </select>

          <button
            type="button"
            onClick={toggleSnapToGrid}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              snapToGrid
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-fg-muted hover:text-fg'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            Snap Grid
          </button>

          <button
            type="button"
            onClick={toggleShowRulers}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              showRulers
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-fg-muted hover:text-fg'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            Rulers
          </button>
        </div>
      </div>
    );
  }

  if (activeTool === 'pdf-annotate') {
    const annModes: Array<{
      id: PdfAnnotationKind;
      label: string;
      icon: typeof Highlighter;
    }> = [
      { id: 'highlight', label: 'Highlight', icon: Highlighter },
      { id: 'underline', label: 'Underline', icon: Underline },
      { id: 'strikethrough', label: 'Strikethrough', icon: Strikethrough },
      { id: 'comment', label: 'Comment Pin', icon: MessageSquare },
    ];
    const annColors = [
      '#facc15',
      '#4ade80',
      '#38bdf8',
      '#f472b6',
      '#e11d48',
      '#2563eb',
      '#f59e0b',
    ];

    return (
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface/95 px-3 py-2 text-xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1">
          {annModes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPdfAnnotationKind(id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                pdfAnnotationKind === id
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'bg-surface-muted/70 text-fg-muted hover:text-fg'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {annColors.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Annotation color ${color}`}
              onClick={() => setPdfAnnotationColor(color)}
              style={{ backgroundColor: color }}
              className={`h-5 w-5 cursor-pointer rounded-full border border-black/15 ${
                pdfAnnotationColor.toLowerCase() === color.toLowerCase()
                  ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                  : ''
              }`}
            />
          ))}
        </div>

        {pdfAnnotationKind !== 'comment' && (
          <label className="flex items-center gap-1.5 text-fg-muted">
            <span>Opacity</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={pdfAnnotationOpacity}
              onChange={(e) => setPdfAnnotationOpacity(Number(e.target.value))}
              className="h-1.5 w-16 cursor-pointer accent-accent"
            />
          </label>
        )}

        <button
          type="button"
          onClick={onOpenSignature}
          className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-accent-soft px-2.5 py-1 font-semibold text-accent hover:opacity-90"
        >
          <PenLine className="h-3.5 w-3.5" />
          Place Signature
        </button>

        <span className="hidden text-[11px] text-fg-subtle lg:inline">
          {pdfAnnotationKind === 'comment'
            ? 'Click page to drop a comment pin'
            : 'Drag over text to annotate · click mark to remove'}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between border-b border-border bg-surface/95 px-4 py-2 text-xs text-fg-muted backdrop-blur-xs">
      <span>
        Drag to pan · Ctrl/Cmd + Scroll to zoom · Hold Space anytime to pan
      </span>
      <span className="text-fg-subtle">
        Palm rejection active when stylus pen is detected
      </span>
    </div>
  );
}
