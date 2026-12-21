import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Check,
  Eraser,
  Highlighter,
  MoveUpRight,
  Pencil,
  PenTool,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import getStroke from 'perfect-freehand';
import { generateId } from '../../lib/format';
import { getSvgPathFromStroke } from '../../lib/inkEngine';
import type { ImageMarkupStroke, ImageObject } from '../../types/canvas';

interface ImageMarkupModalProps {
  open: boolean;
  image: ImageObject | null;
  onClose: () => void;
  onSave: (payload: {
    flattenedSrc: string;
    baseSrc: string;
    markupStrokes: ImageMarkupStroke[];
  }) => void;
}

type MarkupTool = 'pen' | 'highlighter' | 'pencil' | 'arrow' | 'eraser';

const MARKUP_COLORS = [
  '#dc2626',
  '#2563eb',
  '#0f172a',
  '#16a34a',
  '#facc15',
  '#7c3aed',
  '#ea580c',
  '#ffffff',
];

function drawMarkupStrokeOnCtx(
  ctx: CanvasRenderingContext2D,
  stroke: ImageMarkupStroke,
  canvasW: number,
  canvasH: number,
) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.globalAlpha = stroke.opacity;

  if (stroke.tool === 'arrow') {
    const start = stroke.points[0];
    const end = stroke.points[stroke.points.length - 1];
    const x1 = start.x * canvasW;
    const y1 = start.y * canvasH;
    const x2 = end.x * canvasW;
    const y2 = end.y * canvasH;
    const lineWidth = Math.max(2, stroke.size * (canvasW / 800));

    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, lineWidth * 4);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6),
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6),
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  const scaledPoints = stroke.points.map((p) => [
    p.x * canvasW,
    p.y * canvasH,
    p.pressure || 0.5,
  ]);
  if (scaledPoints.length === 1) {
    scaledPoints.push([
      scaledPoints[0][0] + 0.2,
      scaledPoints[0][1] + 0.2,
      scaledPoints[0][2],
    ]);
  }

  const isHighlighter = stroke.tool === 'highlighter';
  const isPencil = stroke.tool === 'pencil';
  const size = stroke.size * (canvasW / 800);

  const outline = getStroke(scaledPoints, {
    size: isHighlighter ? size * 2.6 : size,
    thinning: isHighlighter ? 0 : isPencil ? 0.35 : 0.5,
    smoothing: isPencil ? 0.3 : 0.6,
    streamline: isPencil ? 0.25 : 0.55,
    simulatePressure: stroke.points.every((p) => p.pressure === 0.5),
    start: { cap: !isHighlighter, taper: isHighlighter ? 0 : 4 },
    end: { cap: !isHighlighter, taper: isHighlighter ? 0 : 6 },
    last: true,
  });

  const pathStr = getSvgPathFromStroke(outline);
  if (pathStr) {
    ctx.fillStyle = stroke.color;
    if (isHighlighter) {
      ctx.globalCompositeOperation = 'multiply';
    }
    ctx.fill(new Path2D(pathStr));
  }

  ctx.restore();
}

function hitTestMarkupStroke(
  stroke: ImageMarkupStroke,
  nx: number,
  ny: number,
  tolerance = 0.03,
): boolean {
  for (const pt of stroke.points) {
    if (Math.hypot(pt.x - nx, pt.y - ny) <= tolerance) {
      return true;
    }
  }
  if (stroke.tool === 'arrow' && stroke.points.length >= 2) {
    const a = stroke.points[0];
    const b = stroke.points[stroke.points.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq > 0) {
      const t = Math.max(0, Math.min(1, ((nx - a.x) * dx + (ny - a.y) * dy) / lenSq));
      return Math.hypot(nx - (a.x + t * dx), ny - (a.y + t * dy)) <= tolerance;
    }
  }
  return false;
}

export function ImageMarkupModal({
  open,
  image,
  onClose,
  onSave,
}: ImageMarkupModalProps) {
  const baseSrc = image ? (image.baseSrc ?? image.src) : '';

  const [tool, setTool] = useState<MarkupTool>('pen');
  const [color, setColor] = useState('#dc2626');
  const [size, setSize] = useState(5);
  const [strokes, setStrokes] = useState<ImageMarkupStroke[]>(
    () => image?.markupStrokes ?? [],
  );
  const [past, setPast] = useState<ImageMarkupStroke[][]>([]);
  const [future, setFuture] = useState<ImageMarkupStroke[][]>([]);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({
    w: image?.naturalWidth || 800,
    h: image?.naturalHeight || 600,
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<ImageMarkupStroke | null>(null);
  const lastPenTimeRef = useRef(0);
  const isDrawingRef = useRef(false);

  // Redraw overlay canvas whenever strokes or image dimensions update
  const redraw = useCallback(
    (extra?: ImageMarkupStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const stroke of strokes) {
        drawMarkupStrokeOnCtx(ctx, stroke, canvas.width, canvas.height);
      }
      if (extra) {
        drawMarkupStrokeOnCtx(ctx, extra, canvas.width, canvas.height);
      }
    },
    [strokes],
  );

  useEffect(() => {
    if (open) redraw();
  }, [open, strokes, imgSize, redraw]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !image) return null;

  const rejectPalm = (pointerType: string): boolean => {
    if (pointerType === 'pen') {
      lastPenTimeRef.current = performance.now();
      return false;
    }
    if (pointerType === 'touch') {
      return performance.now() - lastPenTimeRef.current < 850;
    }
    return false;
  };

  const toNormalized = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const pushHistory = (snapshot: ImageMarkupStroke[]) => {
    setPast((prev) => [...prev.slice(-40), snapshot]);
    setFuture([]);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [strokes, ...f]);
    setStrokes(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const [next, ...rest] = future;
    setPast((p) => [...p, strokes]);
    setFuture(rest);
    setStrokes(next);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (rejectPalm(e.pointerType) || e.button !== 0) return;
    const pt = toNormalized(e);

    if (tool === 'eraser') {
      const remaining = strokes.filter((s) => !hitTestMarkupStroke(s, pt.x, pt.y));
      if (remaining.length !== strokes.length) {
        pushHistory(strokes);
        setStrokes(remaining);
      }
      isDrawingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    const opacity =
      tool === 'highlighter' ? 0.38 : tool === 'pencil' ? 0.62 : 1;
    const stroke: ImageMarkupStroke = {
      id: generateId(),
      tool,
      color,
      size,
      opacity,
      points: [
        {
          x: pt.x,
          y: pt.y,
          pressure: e.pressure > 0 ? e.pressure : 0.5,
        },
      ],
    };

    isDrawingRef.current = true;
    activeStrokeRef.current = stroke;
    redraw(stroke);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || rejectPalm(e.pointerType)) return;
    const pt = toNormalized(e);

    if (tool === 'eraser') {
      const remaining = strokes.filter((s) => !hitTestMarkupStroke(s, pt.x, pt.y));
      if (remaining.length !== strokes.length) {
        pushHistory(strokes);
        setStrokes(remaining);
      }
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;

    if (active.tool === 'arrow') {
      active.points = [
        active.points[0],
        { x: pt.x, y: pt.y, pressure: 0.5 },
      ];
    } else {
      active.points.push({
        x: pt.x,
        y: pt.y,
        pressure: e.pressure > 0 ? e.pressure : 0.5,
      });
    }
    redraw(active);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (finished && finished.points.length > 0) {
      pushHistory(strokes);
      setStrokes((prev) => [...prev, finished]);
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDone = () => {
    const imgEl = new Image();
    imgEl.onload = () => {
      const outW = Math.min(2000, imgEl.naturalWidth || imgSize.w);
      const scale = outW / Math.max(1, imgEl.naturalWidth || imgSize.w);
      const outH = Math.max(1, Math.round((imgEl.naturalHeight || imgSize.h) * scale));

      const flatCanvas = document.createElement('canvas');
      flatCanvas.width = outW;
      flatCanvas.height = outH;
      const ctx = flatCanvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(imgEl, 0, 0, outW, outH);
      for (const stroke of strokes) {
        drawMarkupStrokeOnCtx(ctx, stroke, outW, outH);
      }

      onSave({
        flattenedSrc: flatCanvas.toDataURL('image/png'),
        baseSrc,
        markupStrokes: strokes,
      });
      onClose();
    };
    imgEl.src = baseSrc;
  };

  const toolItems: Array<{ id: MarkupTool; label: string; icon: typeof PenTool }> = [
    { id: 'pen', label: 'Pen', icon: PenTool },
    { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
    { id: 'pencil', label: 'Pencil', icon: Pencil },
    { id: 'arrow', label: 'Arrow', icon: MoveUpRight },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image Mark Up"
      className="inkflow-canvas-surface fixed inset-0 z-[70] flex flex-col bg-slate-950/92 backdrop-blur-md"
    >
      {/* Top Bar (Apple Notes Cancel / Markup Title / Done) */}
      <header className="safe-pt flex min-h-16 shrink-0 items-center justify-between border-b border-white/10 px-4 sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inkflow-touch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 text-sm font-medium text-slate-200 transition hover:bg-white/10"
        >
          <X className="h-4 w-4" />
          Cancel
        </button>

        <div className="text-center">
          <h2 className="text-sm font-semibold text-white">Mark Up</h2>
          <p className="text-[11px] text-slate-400">
            Draw, circle, highlight, or add arrows — editable anytime
          </p>
        </div>

        <button
          type="button"
          onClick={handleDone}
          className="inkflow-touch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-5 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-amber-300"
        >
          <Check className="h-4 w-4" />
          Done
        </button>
      </header>

      {/* Focused Image Surface */}
      <main className="flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8">
        <div className="relative inline-block max-h-full max-w-full overflow-hidden rounded-2xl bg-white shadow-2xl">
          <img
            src={baseSrc}
            alt={image.alt ?? 'Image to mark up'}
            onLoad={(e) => {
              const el = e.currentTarget;
              setImgSize({
                w: el.naturalWidth || 800,
                h: el.naturalHeight || 600,
              });
            }}
            className="block max-h-[calc(100vh-190px)] max-w-[92vw] object-contain select-none"
            draggable={false}
          />
          <canvas
            ref={canvasRef}
            width={Math.min(1600, imgSize.w)}
            height={Math.max(1, Math.round((Math.min(1600, imgSize.w) * imgSize.h) / Math.max(1, imgSize.w)))}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="inkflow-canvas-surface absolute inset-0 h-full w-full cursor-crosshair"
          />
        </div>
      </main>

      {/* Compact Tablet-Friendly Markup Dock (min 44×44px touch targets) */}
      <footer className="safe-pb flex shrink-0 items-center justify-center px-3 pb-5">
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-slate-900/95 p-2 shadow-2xl">
          <div className="flex items-center gap-1">
            {toolItems.map(({ id, label, icon: Icon }) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => setTool(id)}
                  className={`inkflow-touch-btn flex cursor-pointer items-center justify-center rounded-xl transition ${
                    active
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            })}
          </div>

          <div className="hidden h-7 w-px bg-white/15 sm:block" />

          {/* Colors */}
          <div className="flex items-center gap-1.5 px-1">
            {MARKUP_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Color ${swatch}`}
                onClick={() => setColor(swatch)}
                style={{ backgroundColor: swatch }}
                className={`h-8 w-8 cursor-pointer rounded-full border border-white/25 transition hover:scale-110 ${
                  color.toLowerCase() === swatch.toLowerCase()
                    ? 'scale-110 ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-900'
                    : ''
                }`}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Custom markup color"
              className="h-8 w-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
            />
          </div>

          <div className="hidden h-7 w-px bg-white/15 sm:block" />

          {/* Thickness Slider */}
          <label className="flex items-center gap-2 px-2 text-xs text-slate-300">
            <span>Size</span>
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              className="h-2 w-20 cursor-pointer accent-amber-400"
            />
            <span className="w-6 font-mono text-white">{size}</span>
          </label>

          <div className="hidden h-7 w-px bg-white/15 sm:block" />

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              aria-label="Undo markup"
              className="inkflow-touch-btn flex cursor-pointer items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 disabled:opacity-30"
            >
              <Undo2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              aria-label="Redo markup"
              className="inkflow-touch-btn flex cursor-pointer items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 disabled:opacity-30"
            >
              <Redo2 className="h-5 w-5" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
