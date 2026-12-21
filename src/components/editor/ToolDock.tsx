import {
  ClipboardPaste,
  Copy,
  Eraser,
  FilePenLine,
  Hand,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  Lasso,
  LayoutTemplate,
  PenLine,
  PenTool,
  Redo2,
  ScanText,
  Shapes,
  Trash2,
  Type,
  Undo2,
  WandSparkles,
} from 'lucide-react';
import { useLongPress } from '../../lib/useLongPress';
import {
  useCanvasStore,
  type ActiveCanvasTool,
} from '../../store/useCanvasStore';

interface ToolDockProps {
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  hasSelectedStrokes: boolean;
  hasClipboard: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCopySelection: () => void;
  onPasteSelection: () => void;
  onDeleteSelection: () => void;
  onRequestClearPage: () => void;
  onAddQuickShape: () => void;
  onAddTextBlock: () => void;
  onOpenImportImages: () => void;
  onOpenTemplates: () => void;
  onOpenSignature: () => void;
  onConvertHandwriting: () => void;
  onToggleConvertedBox: () => void;
}

const TOOL_BUTTONS: Array<{
  id: ActiveCanvasTool;
  label: string;
  icon: typeof PenTool;
}> = [
  { id: 'pan', label: 'Pan / Hand (Space)', icon: Hand },
  { id: 'pen', label: 'Pen', icon: PenTool },
  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
  { id: 'lasso', label: 'Lasso Select', icon: Lasso },
  { id: 'shape', label: 'Shapes, Flowchart & Connectors', icon: Shapes },
  { id: 'image', label: 'Images & Objects', icon: ImageIcon },
  { id: 'pdf-annotate', label: 'PDF Annotate (Highlight / Underline / Strike / Comment)', icon: FilePenLine },
];

export function ToolDock({
  canUndo,
  canRedo,
  hasSelection,
  hasSelectedStrokes,
  hasClipboard,
  onUndo,
  onRedo,
  onCopySelection,
  onPasteSelection,
  onDeleteSelection,
  onRequestClearPage,
  onAddQuickShape: _onAddQuickShape,
  onAddTextBlock,
  onOpenImportImages,
  onOpenTemplates,
  onOpenSignature,
  onConvertHandwriting,
  onToggleConvertedBox,
}: ToolDockProps) {
  const { activeTool, liveTextMode, setTool, toggleLiveTextMode } =
    useCanvasStore();

  const liveTextLongPress = useLongPress({
    delayMs: 500,
    onShortPress: toggleLiveTextMode,
    onLongPress: onToggleConvertedBox,
  });

  return (
    <div className="safe-bottom-dock pointer-events-none fixed left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto px-2">
      <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-border bg-surface/95 p-1.5 shadow-xl backdrop-blur-md">
        {TOOL_BUTTONS.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={isActive}
              onClick={() => setTool(tool.id)}
              className={`inkflow-touch-target inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition focus:ring-2 focus:ring-ring focus:outline-none ${
                isActive
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
            </button>
          );
        })}

        <button
          type="button"
          data-live-text-trigger="true"
          {...liveTextLongPress.handlers}
          title="Tap: Live Text Mode · Hold (0.5s): Converted text box"
          aria-label="Toggle Live Text Mode (hold to open Converted box)"
          aria-pressed={liveTextMode}
          className={`inkflow-touch-target inline-flex h-9 w-9 cursor-pointer select-none items-center justify-center rounded-xl transition focus:ring-2 focus:ring-ring focus:outline-none ${
            liveTextLongPress.isPressing ? 'scale-90 ring-2 ring-amber-400' : ''
          } ${
            liveTextMode
              ? 'bg-amber-400 text-slate-950 shadow-xs'
              : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
          }`}
        >
          <WandSparkles className="h-4.5 w-4.5" />
        </button>

        <div className="mx-1 h-5 w-px bg-border" />

        {/* Import Images (Gallery / Camera / Drop / New Page) */}
        <button
          type="button"
          title="Import images (PNG, JPG, WEBP, GIF, SVG)"
          aria-label="Import images"
          onClick={onOpenImportImages}
          className="inkflow-touch-target inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <ImagePlus className="h-4 w-4" />
        </button>

        {/* Add Rich Text Block (TipTap + KaTeX) */}
        <button
          type="button"
          title="Add rich text box (TipTap + KaTeX)"
          aria-label="Add rich text box"
          onClick={onAddTextBlock}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <Type className="h-4 w-4" />
        </button>

        {/* Template Gallery (16 templates + page setup) */}
        <button
          type="button"
          title="Template Gallery & Page Setup (16 templates)"
          aria-label="Open Template Gallery"
          onClick={onOpenTemplates}
          className="inkflow-touch-target inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <LayoutTemplate className="h-4 w-4" />
        </button>

        {/* Signature Drawer */}
        <button
          type="button"
          title="Signature Drawer (draw, save & place)"
          aria-label="Open signature drawer"
          onClick={onOpenSignature}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <PenLine className="h-4 w-4" />
        </button>

        {hasSelectedStrokes && (
          <button
            type="button"
            title="Convert selected handwriting to text (English / Tamil)"
            onClick={onConvertHandwriting}
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl bg-accent-soft px-2.5 text-xs font-semibold text-accent transition hover:opacity-90"
          >
            <ScanText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">To Text</span>
          </button>
        )}

        <div className="mx-1 h-5 w-px bg-border" />

        <button
          type="button"
          disabled={!canUndo}
          title="Undo (Ctrl/Cmd+Z)"
          aria-label="Undo"
          onClick={onUndo}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          title="Redo (Ctrl/Cmd+Shift+Z)"
          aria-label="Redo"
          onClick={onRedo}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        {(hasSelection || hasClipboard) && (
          <>
            <div className="mx-1 h-5 w-px bg-border" />
            {hasSelection && (
              <button
                type="button"
                title="Copy selection (Ctrl/Cmd+C)"
                aria-label="Copy selection"
                onClick={onCopySelection}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-muted hover:text-fg"
              >
                <Copy className="h-4 w-4" />
              </button>
            )}
            {hasClipboard && (
              <button
                type="button"
                title="Paste (Ctrl/Cmd+V)"
                aria-label="Paste selection"
                onClick={onPasteSelection}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-accent transition hover:bg-accent-soft"
              >
                <ClipboardPaste className="h-4 w-4" />
              </button>
            )}
            {hasSelection && (
              <button
                type="button"
                title="Delete selection"
                aria-label="Delete selection"
                onClick={onDeleteSelection}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-rose-500 transition hover:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </>
        )}

        <div className="mx-1 h-5 w-px bg-border" />

        <button
          type="button"
          title="Clear entire page"
          aria-label="Clear entire page"
          onClick={onRequestClearPage}
          className="inline-flex h-9 items-center gap-1 cursor-pointer rounded-xl px-2.5 text-xs font-medium text-rose-500 transition hover:bg-rose-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Clear</span>
        </button>
      </div>
    </div>
  );
}
