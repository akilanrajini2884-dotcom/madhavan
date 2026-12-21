import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  Arrow,
  Ellipse,
  Layer,
  Line,
  Path as KonvaPath,
  Rect,
  RegularPolygon,
  Stage,
  Star,
} from 'react-konva';
import {
  ChevronLeft,
  ChevronRight,
  Infinity as InfinityIcon,
  Maximize2,
  Minus,
  MoveHorizontal,
  Plus,
} from 'lucide-react';
import {
  cloneShape,
  cloneStroke,
  computeBBox,
  getFreehandOutline,
  getSelectionBBox,
  getSvgPathFromStroke,
  isPenHighlighter,
  shapeInLasso,
  shapeIntersectsCircle,
  splitStrokeByEraser,
  strokeInLasso,
  strokeIntersectsCircle,
  transformPoints,
} from '../../lib/inkEngine';
import { generateId } from '../../lib/format';
import { recognizeShapeFromStroke } from '../../lib/shapeRecognition';
import { useCanvasStore } from '../../store/useCanvasStore';
import type {
  BoundingBox,
  ConvertedTextBlock,
  ImageObject,
  Point,
  ShapeObject,
  Stroke,
} from '../../types/canvas';
import type { PageTemplateConfig, PaperTemplate } from '../../types/notebook';
import type { PdfDocumentProxy } from '../../services/pdfService';
import type { PdfAnnotation } from '../../types/pdf';
import { InkLayer } from './InkLayer';
import { ObjectLayer } from './ObjectLayer';
import { PdfLayer } from './PdfLayer';
import { TextLayer } from './TextLayer';
import { getPaperTemplateStyle } from './paperTemplates';

interface CanvasStageProps {
  pageId: string;
  pageIndex: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  template: PaperTemplate;
  templateColor?: string;
  templateConfig?: PageTemplateConfig;
  isDarkTheme: boolean;
  pdfDoc: PdfDocumentProxy | null;
  pdfPageNumber: number | null;
  pdfAnnotations: PdfAnnotation[];
  onAddPdfAnnotation: (ann: PdfAnnotation) => void;
  onUpdatePdfAnnotation: (ann: PdfAnnotation) => void;
  onDeletePdfAnnotation: (id: string) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  strokes: Stroke[];
  shapes: ShapeObject[];
  images: ImageObject[];
  selectedImageId: string | null;
  onSelectImage: (id: string | null) => void;
  onUpdateImage: (image: ImageObject, persist?: boolean) => void;
  onOpenMarkupImage: (image: ImageObject) => void;
  onExportImage?: (image: ImageObject) => void;
  onDuplicateImage?: (image: ImageObject) => void;
  onDeleteImage?: (image: ImageObject) => void;
  onDropImageFiles: (files: File[], worldX: number, worldY: number) => void;
  textBlocks: ConvertedTextBlock[];
  activeTextBlockId: string | null;
  onActivateTextBlock: (id: string | null) => void;
  onUpdateTextBlock: (block: ConvertedTextBlock, persist?: boolean) => void;
  onUpdateTextBlocks?: (blocks: ConvertedTextBlock[], persist?: boolean) => void;
  onDeleteTextBlock: (id: string) => void;
  onPushHistory: () => void;
  onUpdateStrokes: (strokes: Stroke[], persist?: boolean) => void;
  onUpdateShapes: (shapes: ShapeObject[], persist?: boolean) => void;
  onStrokeStarted?: (worldPoint: { x: number; y: number }) => void;
  onStrokeCommitted?: (stroke: Stroke) => void;
}

type TransformMode =
  | null
  | 'move'
  | 'resize-nw'
  | 'resize-ne'
  | 'resize-sw'
  | 'resize-se'
  | 'rotate';

interface TransformSession {
  mode: Exclude<TransformMode, null>;
  startX: number;
  startY: number;
  startBBox: BoundingBox;
  originStrokes: Stroke[];
  originShapes: ShapeObject[];
  originAngle: number;
}

const PALM_REJECTION_WINDOW_MS = 850;

function rectIntersectsCircle(
  x: number,
  y: number,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const closestX = Math.max(x, Math.min(cx, x + width));
  const closestY = Math.max(y, Math.min(cy, y + height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

interface PinchSession {
  startDist: number;
  startZoom: number;
  startWorldX: number;
  startWorldY: number;
}

export function CanvasStage({
  pageId,
  pageIndex,
  pageCount,
  pageWidth,
  pageHeight,
  template,
  templateColor,
  templateConfig,
  isDarkTheme,
  pdfDoc,
  pdfPageNumber,
  pdfAnnotations,
  onAddPdfAnnotation,
  onUpdatePdfAnnotation,
  onDeletePdfAnnotation,
  onPrevPage,
  onNextPage,
  strokes,
  shapes,
  images,
  selectedImageId,
  onSelectImage,
  onUpdateImage,
  onOpenMarkupImage,
  onExportImage,
  onDuplicateImage,
  onDeleteImage,
  onDropImageFiles,
  textBlocks,
  activeTextBlockId,
  onActivateTextBlock,
  onUpdateTextBlock,
  onUpdateTextBlocks,
  onDeleteTextBlock,
  onPushHistory,
  onUpdateStrokes,
  onUpdateShapes,
  onStrokeStarted,
  onStrokeCommitted,
}: CanvasStageProps) {
  const {
    activeTool,
    penConfig,
    eraserMode,
    eraserSize,
    pdfAnnotationKind,
    pdfAnnotationColor,
    pdfAnnotationOpacity,
    activeShapeType,
    shapeStrokeColor,
    shapeFillColor,
    shapeStrokeWidth,
    shapeStrokeStyle,
    snapToGrid,
    showRulers,
    shapeRecognition,
    infiniteCanvas,
    zoom,
    panX,
    panY,
    selectedStrokeIds,
    selectedShapeIds,
    setZoom,
    setPan,
    resetViewport,
    toggleInfiniteCanvas,
    setSelection,
    clearSelection,
  } = useCanvasStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const [stageSize, setStageSize] = useState({ width: 900, height: 680 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isDragOverFiles, setIsDragOverFiles] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [draftShape, setDraftShape] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const draftShapeRef = useRef<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  const gridSnapStep = Math.max(8, templateConfig?.lineSpacing ?? 24);
  const snapCoord = useCallback(
    (val: number) =>
      snapToGrid ? Math.round(val / gridSnapStep) * gridSnapStep : val,
    [snapToGrid, gridSnapStep],
  );

  // Refs for low-latency pointer tracking (avoid React re-renders per frame)
  const lastPenTimeRef = useRef<number>(0);
  const isDrawingRef = useRef(false);
  const isPanningRef = useRef(false);
  const isErasingRef = useRef(false);
  const isLassoingRef = useRef(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const activePointsRef = useRef<Point[]>([]);
  const lassoPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const transformRef = useRef<TransformSession | null>(null);
  const strokesRef = useRef(strokes);
  const shapesRef = useRef(shapes);
  const textBlocksRef = useRef(textBlocks);
  const eraserHistoryPushedRef = useRef(false);
  const eraserDirtyTextRef = useRef(false);
  // Multi-touch tracking for smooth 2-finger pinch-to-zoom & pan
  const activePointersRef = useRef<
    Map<number, { x: number; y: number; pointerType: string }>
  >(new Map());
  const pinchSessionRef = useRef<PinchSession | null>(null);
  const suppressUntilAllUpRef = useRef(false);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    shapesRef.current = shapes;
  }, [shapes]);

  useEffect(() => {
    textBlocksRef.current = textBlocks;
  }, [textBlocks]);

  // Observe container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      setStageSize({
        width: Math.max(100, el.clientWidth),
        height: Math.max(100, el.clientHeight),
      });
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Spacebar temporary pan
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Keep overlay canvas DPI-crisp
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(stageSize.width * dpr);
    canvas.height = Math.round(stageSize.height * dpr);
    canvas.style.width = `${stageSize.width}px`;
    canvas.style.height = `${stageSize.height}px`;
  }, [stageSize]);

  // Compute centered offset so page starts neatly centered in viewport
  const stageOriginX = useMemo(
    () => (stageSize.width - pageWidth * zoom) / 2 + panX,
    [stageSize.width, pageWidth, zoom, panX],
  );
  const stageOriginY = useMemo(
    () => (infiniteCanvas ? (stageSize.height - pageHeight * zoom) / 2 : 36) + panY,
    [infiniteCanvas, stageSize.height, pageHeight, zoom, panY],
  );

  // Convert screen client coordinates to world (page) coordinates
  const toWorldPoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - stageOriginX) / zoom,
        y: (sy - stageOriginY) / zoom,
      };
    },
    [stageOriginX, stageOriginY, zoom],
  );

  // Draw active stroke, lasso path, or eraser preview on zero-latency overlay canvas
  const drawOverlay = useCallback(
    (eraserCursor?: { x: number; y: number } | null) => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, stageSize.width, stageSize.height);

      ctx.save();
      ctx.translate(stageOriginX, stageOriginY);
      ctx.scale(zoom, zoom);

      // Live active ink stroke
      if (isDrawingRef.current && activePointsRef.current.length > 0) {
        const outline = getFreehandOutline(activePointsRef.current, penConfig);
        const pathStr = getSvgPathFromStroke(outline);
        if (pathStr) {
          const path2d = new Path2D(pathStr);
          ctx.fillStyle = penConfig.color;
          ctx.globalAlpha = Math.max(0.05, Math.min(1, penConfig.opacity));
          if (isPenHighlighter(penConfig.style) && !isDarkTheme) {
            ctx.globalCompositeOperation = 'multiply';
          }
          ctx.fill(path2d);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
        }
      }

      // Live lasso dashed polygon
      if (isLassoingRef.current && lassoPointsRef.current.length > 1) {
        const pts = lassoPointsRef.current;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(79, 70, 229, 0.1)';
        ctx.fill();
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 1.75 / zoom;
        ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Eraser cursor ring
      if (eraserCursor && activeTool === 'eraser') {
        ctx.beginPath();
        ctx.arc(eraserCursor.x, eraserCursor.y, eraserSize, 0, Math.PI * 2);
        ctx.strokeStyle =
          eraserMode === 'object'
            ? '#e11d48'
            : eraserMode === 'pixel'
              ? '#0284c7'
              : '#4f46e5';
        ctx.fillStyle =
          eraserMode === 'object'
            ? 'rgba(225, 29, 72, 0.1)'
            : eraserMode === 'pixel'
              ? 'rgba(2, 132, 199, 0.1)'
              : 'rgba(79, 70, 229, 0.1)';
        ctx.lineWidth = 1.5 / zoom;
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    },
    [
      stageSize.width,
      stageSize.height,
      stageOriginX,
      stageOriginY,
      zoom,
      penConfig,
      isDarkTheme,
      activeTool,
      eraserSize,
      eraserMode,
    ],
  );

  // Palm rejection check: ignore touch input shortly after active stylus pen input
  const shouldRejectPalm = (pointerType: string): boolean => {
    if (pointerType === 'pen') {
      lastPenTimeRef.current = performance.now();
      return false;
    }
    if (pointerType === 'touch') {
      return performance.now() - lastPenTimeRef.current < PALM_REJECTION_WINDOW_MS;
    }
    return false;
  };

  // Run eraser pass at world coordinate
  // Supports erasing raw ink (partial/pixel clipping or whole stroke), shapes, AND
  // converted text blocks (synced to Undo/Redo history and Dexie auto-save).
  const applyEraserAt = useCallback(
    (wx: number, wy: number) => {
      const hitTextBlocks = textBlocksRef.current.filter(
        (b) =>
          (b.displayMode ?? 'converted') !== 'original' &&
          rectIntersectsCircle(b.x, b.y, b.width, b.height, wx, wy, eraserSize),
      );
      if (hitTextBlocks.length > 0 && onUpdateTextBlocks) {
        if (!eraserHistoryPushedRef.current) {
          onPushHistory();
          eraserHistoryPushedRef.current = true;
        }
        const hitIds = new Set(hitTextBlocks.map((b) => b.id));
        const linkedStrokeIds = new Set<string>();
        for (const b of hitTextBlocks) {
          for (const sid of b.linkedStrokeIds ?? b.sourceStrokeIds) {
            linkedStrokeIds.add(sid);
          }
        }
        const nextBlocks = textBlocksRef.current.filter((b) => !hitIds.has(b.id));
        textBlocksRef.current = nextBlocks;
        eraserDirtyTextRef.current = true;
        onUpdateTextBlocks(nextBlocks, false);
        if (activeTextBlockId && hitIds.has(activeTextBlockId)) {
          onActivateTextBlock(null);
        }
        if (linkedStrokeIds.size > 0) {
          const nextStrokes = strokesRef.current.filter(
            (s) => !linkedStrokeIds.has(s.id),
          );
          if (nextStrokes.length !== strokesRef.current.length) {
            strokesRef.current = nextStrokes;
            onUpdateStrokes(nextStrokes, false);
          }
        }
      }

      if (eraserMode === 'object') {
        const hit = shapesRef.current.some((sh) =>
          shapeIntersectsCircle(sh, wx, wy, eraserSize),
        );
        if (!hit) return;
        if (!eraserHistoryPushedRef.current) {
          onPushHistory();
          eraserHistoryPushedRef.current = true;
        }
        const nextShapes = shapesRef.current.filter(
          (sh) => !shapeIntersectsCircle(sh, wx, wy, eraserSize),
        );
        shapesRef.current = nextShapes;
        onUpdateShapes(nextShapes, false);
        return;
      }

      if (eraserMode === 'stroke') {
        const hit = strokesRef.current.some((s) =>
          strokeIntersectsCircle(s, wx, wy, eraserSize),
        );
        if (!hit) return;
        if (!eraserHistoryPushedRef.current) {
          onPushHistory();
          eraserHistoryPushedRef.current = true;
        }
        const nextStrokes = strokesRef.current.filter(
          (s) => !strokeIntersectsCircle(s, wx, wy, eraserSize),
        );
        strokesRef.current = nextStrokes;
        onUpdateStrokes(nextStrokes, false);
        return;
      }

      // Precision / partial eraser: clip only the exact segment inside the eraser circle
      let changed = false;
      const nextStrokes: Stroke[] = [];
      for (const stroke of strokesRef.current) {
        const split = splitStrokeByEraser(stroke, wx, wy, eraserSize);
        if (split === null) {
          nextStrokes.push(stroke);
        } else {
          if (!eraserHistoryPushedRef.current) {
            onPushHistory();
            eraserHistoryPushedRef.current = true;
          }
          changed = true;
          nextStrokes.push(...split);
        }
      }
      if (changed) {
        strokesRef.current = nextStrokes;
        onUpdateStrokes(nextStrokes, false);
      }
    },
    [
      eraserMode,
      eraserSize,
      activeTextBlockId,
      onActivateTextBlock,
      onPushHistory,
      onUpdateShapes,
      onUpdateStrokes,
      onUpdateTextBlocks,
    ],
  );

  const selectedBBox = useMemo(() => {
    const selStrokes = strokes.filter((s) => selectedStrokeIds.includes(s.id));
    const selShapes = shapes.filter((sh) => selectedShapeIds.includes(sh.id));
    return getSelectionBBox(selStrokes, selShapes);
  }, [strokes, shapes, selectedStrokeIds, selectedShapeIds]);

  const startTransform = (
    event: ReactPointerEvent,
    mode: Exclude<TransformMode, null>,
  ) => {
    event.stopPropagation();
    if (!selectedBBox) return;
    if (shouldRejectPalm(event.pointerType)) return;

    const pt = toWorldPoint(event.clientX, event.clientY);
    const centerX = (selectedBBox.minX + selectedBBox.maxX) / 2;
    const centerY = (selectedBBox.minY + selectedBBox.maxY) / 2;

    onPushHistory();
    transformRef.current = {
      mode,
      startX: pt.x,
      startY: pt.y,
      startBBox: { ...selectedBBox },
      originStrokes: strokesRef.current
        .filter((s) => selectedStrokeIds.includes(s.id))
        .map((s) => cloneStroke(s)),
      originShapes: shapesRef.current
        .filter((sh) => selectedShapeIds.includes(sh.id))
        .map((sh) => cloneShape(sh)),
      originAngle: Math.atan2(pt.y - centerY, pt.x - centerX),
    };

    containerRef.current?.setPointerCapture(event.pointerId);
  };

  // Keep original strokes intact in Dexie, hiding only those currently shown as Converted Text
  const visibleStrokes = useMemo(() => {
    const hiddenIds = new Set<string>();
    for (const block of textBlocks) {
      const mode = block.displayMode ?? 'converted';
      if (mode === 'converted') {
        const linked = block.linkedStrokeIds ?? block.sourceStrokeIds;
        for (const id of linked) hiddenIds.add(id);
      }
    }
    if (hiddenIds.size === 0) return strokes;
    return strokes.filter((s) => !hiddenIds.has(s.id));
  }, [strokes, textBlocks]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Track touch pointers for seamless 2-finger pinch-to-zoom & pan
    if (event.pointerType === 'touch') {
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        pointerType: event.pointerType,
      });

      if (activePointersRef.current.size >= 2) {
        // Cancel any in-progress 1-finger stroke / eraser / lasso so zero stray dots appear
        isDrawingRef.current = false;
        activePointsRef.current = [];
        isErasingRef.current = false;
        isLassoingRef.current = false;
        lassoPointsRef.current = [];
        isPanningRef.current = false;
        panStartRef.current = null;
        if (draftShapeRef.current) {
          draftShapeRef.current = null;
          setDraftShape(null);
        }
        if (eraserHistoryPushedRef.current) {
          onUpdateStrokes(strokesRef.current, true);
          onUpdateShapes(shapesRef.current, true);
          if (eraserDirtyTextRef.current && onUpdateTextBlocks) {
            onUpdateTextBlocks(textBlocksRef.current, true);
          }
          eraserHistoryPushedRef.current = false;
          eraserDirtyTextRef.current = false;
        }
        drawOverlay(null);

        const pts = Array.from(activePointersRef.current.values());
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect && pts.length >= 2) {
          const dist = Math.max(
            10,
            Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          );
          const midScreenX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
          const midScreenY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
          pinchSessionRef.current = {
            startDist: dist,
            startZoom: zoom,
            startWorldX: (midScreenX - stageOriginX) / zoom,
            startWorldY: (midScreenY - stageOriginY) / zoom,
          };
          suppressUntilAllUpRef.current = true;
        }
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic touch events
        }
        return;
      }

      if (suppressUntilAllUpRef.current) {
        return;
      }
    }

    if (shouldRejectPalm(event.pointerType)) return;
    if (activeTextBlockId) onActivateTextBlock(null);
    if (activeTool === 'image' || activeTool === 'pdf-annotate') {
      if (activeTool === 'image') onSelectImage(null);
      return;
    }

    const isMiddleButton = event.button === 1;
    const usePan = activeTool === 'pan' || spacePressed || isMiddleButton;

    if (usePan) {
      isPanningRef.current = true;
      panStartRef.current = {
        x: event.clientX,
        y: event.clientY,
        panX,
        panY,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (event.button !== 0) return;

    const worldPt = toWorldPoint(event.clientX, event.clientY);

    if (activeTool === 'shape') {
      const sx = snapCoord(worldPt.x);
      const sy = snapCoord(worldPt.y);
      const next = { startX: sx, startY: sy, endX: sx, endY: sy };
      draftShapeRef.current = next;
      setDraftShape(next);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (activeTool === 'eraser') {
      isErasingRef.current = true;
      eraserHistoryPushedRef.current = false;
      applyEraserAt(worldPt.x, worldPt.y);
      drawOverlay(worldPt);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (activeTool === 'lasso') {
      clearSelection();
      isLassoingRef.current = true;
      lassoPointsRef.current = [worldPt];
      drawOverlay();
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    // Pen or Highlighter drawing
    if (
      !infiniteCanvas &&
      (worldPt.x < -12 ||
        worldPt.x > pageWidth + 12 ||
        worldPt.y < -12 ||
        worldPt.y > pageHeight + 12)
    ) {
      return;
    }

    isDrawingRef.current = true;
    const pressure =
      event.pressure > 0
        ? event.pressure
        : event.pointerType === 'pen'
          ? 0.5
          : 0.5;
    activePointsRef.current = [
      {
        x: worldPt.x,
        y: worldPt.y,
        pressure,
        timestamp: Date.now(),
        tiltX: event.tiltX,
        tiltY: event.tiltY,
      },
    ];
    onStrokeStarted?.(worldPt);
    drawOverlay();
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      event.pointerType === 'touch' &&
      activePointersRef.current.has(event.pointerId)
    ) {
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        pointerType: event.pointerType,
      });
    }

    // Active 2-finger pinch-to-zoom (0.5x to 4x) & simultaneous pan
    if (pinchSessionRef.current && activePointersRef.current.size >= 2) {
      const rect = containerRef.current?.getBoundingClientRect();
      const pts = Array.from(activePointersRef.current.values());
      if (rect && pts.length >= 2) {
        const session = pinchSessionRef.current;
        const newDist = Math.max(
          10,
          Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        );
        const rawZoom = session.startZoom * (newDist / session.startDist);
        const nextZoom = Math.max(0.5, Math.min(4, rawZoom));
        const midScreenX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
        const midScreenY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
        const baseOffsetX = (stageSize.width - pageWidth * nextZoom) * 0.5;
        const baseOffsetY = infiniteCanvas
          ? (stageSize.height - pageHeight * nextZoom) * 0.5
          : 36;
        const nextPanX = midScreenX - baseOffsetX - session.startWorldX * nextZoom;
        const nextPanY = midScreenY - baseOffsetY - session.startWorldY * nextZoom;
        setZoom(Number(nextZoom.toFixed(3)));
        setPan(nextPanX, nextPanY);
      }
      return;
    }

    if (event.pointerType === 'touch' && suppressUntilAllUpRef.current) {
      return;
    }

    if (shouldRejectPalm(event.pointerType)) return;

    const worldPt = toWorldPoint(event.clientX, event.clientY);
    setCursorPos(worldPt);

    // Handle active selection transform (move / resize / rotate)
    if (transformRef.current) {
      const session = transformRef.current;
      const dx = worldPt.x - session.startX;
      const dy = worldPt.y - session.startY;
      const { minX, minY, maxX, maxY } = session.startBBox;
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const startW = Math.max(10, maxX - minX);
      const startH = Math.max(10, maxY - minY);

      let originX = centerX;
      let originY = centerY;
      let scaleX = 1;
      let scaleY = 1;
      let rotationRad = 0;
      let moveX = 0;
      let moveY = 0;

      if (session.mode === 'move') {
        moveX = dx;
        moveY = dy;
      } else if (session.mode === 'rotate') {
        rotationRad =
          Math.atan2(worldPt.y - centerY, worldPt.x - centerX) -
          session.originAngle;
      } else {
        if (session.mode === 'resize-se') {
          originX = minX;
          originY = minY;
          scaleX = Math.max(0.2, (startW + dx) / startW);
          scaleY = Math.max(0.2, (startH + dy) / startH);
        } else if (session.mode === 'resize-nw') {
          originX = maxX;
          originY = maxY;
          scaleX = Math.max(0.2, (startW - dx) / startW);
          scaleY = Math.max(0.2, (startH - dy) / startH);
        } else if (session.mode === 'resize-ne') {
          originX = minX;
          originY = maxY;
          scaleX = Math.max(0.2, (startW + dx) / startW);
          scaleY = Math.max(0.2, (startH - dy) / startH);
        } else if (session.mode === 'resize-sw') {
          originX = maxX;
          originY = minY;
          scaleX = Math.max(0.2, (startW - dx) / startW);
          scaleY = Math.max(0.2, (startH + dy) / startH);
        }
      }

      const originStrokeMap = new Map(session.originStrokes.map((s) => [s.id, s]));
      const nextStrokes = strokesRef.current.map((s) => {
        const orig = originStrokeMap.get(s.id);
        if (!orig) return s;
        const pts = transformPoints(
          orig.points,
          originX,
          originY,
          scaleX,
          scaleY,
          rotationRad,
          moveX,
          moveY,
        );
        return {
          ...orig,
          points: pts,
          bbox: computeBBox(pts, Math.max(4, orig.pen.size * 0.6)),
          updatedAt: new Date().toISOString(),
        };
      });

      const originShapeMap = new Map(session.originShapes.map((sh) => [sh.id, sh]));
      const nextShapes = shapesRef.current.map((sh) => {
        const orig = originShapeMap.get(sh.id);
        if (!orig) return sh;
        if (session.mode === 'move') {
          return { ...orig, x: orig.x + moveX, y: orig.y + moveY };
        }
        if (session.mode === 'rotate') {
          return {
            ...orig,
            rotation: orig.rotation + (rotationRad * 180) / Math.PI,
          };
        }
        const nx = originX + (orig.x - originX) * scaleX;
        const ny = originY + (orig.y - originY) * scaleY;
        return {
          ...orig,
          x: nx,
          y: ny,
          width: Math.max(16, orig.width * scaleX),
          height: Math.max(16, orig.height * scaleY),
        };
      });

      if (session.originStrokes.length > 0) {
        onUpdateStrokes(nextStrokes, false);
      }
      if (session.originShapes.length > 0) {
        onUpdateShapes(nextShapes, false);
      }
      return;
    }

    if (draftShapeRef.current) {
      const ex = snapCoord(worldPt.x);
      const ey = snapCoord(worldPt.y);
      const next = { ...draftShapeRef.current, endX: ex, endY: ey };
      draftShapeRef.current = next;
      setDraftShape(next);
      return;
    }

    if (isPanningRef.current && panStartRef.current) {
      const dx = event.clientX - panStartRef.current.x;
      const dy = event.clientY - panStartRef.current.y;
      setPan(panStartRef.current.panX + dx, panStartRef.current.panY + dy);
      return;
    }

    if (isErasingRef.current) {
      const coalesced =
        typeof event.nativeEvent.getCoalescedEvents === 'function'
          ? event.nativeEvent.getCoalescedEvents()
          : [];
      const events = coalesced.length > 0 ? coalesced : [event.nativeEvent];
      for (const ev of events) {
        const pt = toWorldPoint(ev.clientX, ev.clientY);
        applyEraserAt(pt.x, pt.y);
      }
      drawOverlay(worldPt);
      return;
    }

    if (isLassoingRef.current) {
      lassoPointsRef.current.push(worldPt);
      drawOverlay();
      return;
    }

    if (isDrawingRef.current) {
      // High-precision stylus input via getCoalescedEvents()
      const coalesced =
        typeof event.nativeEvent.getCoalescedEvents === 'function'
          ? event.nativeEvent.getCoalescedEvents()
          : [];
      const events = coalesced.length > 0 ? coalesced : [event.nativeEvent];

      for (const ev of events) {
        const pt = toWorldPoint(ev.clientX, ev.clientY);
        const pressure =
          ev.pressure > 0 ? ev.pressure : ev.pointerType === 'pen' ? 0.5 : 0.5;
        activePointsRef.current.push({
          x: pt.x,
          y: pt.y,
          pressure,
          timestamp: Date.now(),
          tiltX: ev.tiltX,
          tiltY: ev.tiltY,
        });
      }
      drawOverlay();
      return;
    }

    if (activeTool === 'eraser') {
      drawOverlay(worldPt);
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      activePointersRef.current.delete(event.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchSessionRef.current = null;
      }
      if (suppressUntilAllUpRef.current) {
        if (activePointersRef.current.size === 0) {
          suppressUntilAllUpRef.current = false;
        }
        return;
      }
    }

    if (transformRef.current) {
      const session = transformRef.current;
      transformRef.current = null;
      if (session.originStrokes.length > 0) {
        onUpdateStrokes(strokesRef.current, true);
      }
      if (session.originShapes.length > 0) {
        onUpdateShapes(shapesRef.current, true);
      }
      return;
    }

    if (draftShapeRef.current) {
      const ds = draftShapeRef.current;
      draftShapeRef.current = null;
      setDraftShape(null);

      const x = Math.min(ds.startX, ds.endX);
      const y = Math.min(ds.startY, ds.endY);
      const w = Math.abs(ds.endX - ds.startX);
      const h = Math.abs(ds.endY - ds.startY);

      if (w >= 8 || h >= 8) {
        const now = new Date().toISOString();
        const isLineLike =
          activeShapeType === 'line' ||
          activeShapeType === 'arrow' ||
          activeShapeType === 'curved-line' ||
          activeShapeType === 'connector';

        const shape: ShapeObject = {
          id: generateId(),
          pageId,
          shapeType: activeShapeType,
          x,
          y,
          width: Math.max(4, w),
          height: Math.max(4, h),
          rotation: 0,
          strokeColor: shapeStrokeColor,
          strokeWidth: shapeStrokeWidth,
          strokeStyle: shapeStrokeStyle,
          fillColor: isLineLike ? 'transparent' : shapeFillColor,
          opacity: 1,
          zIndex: shapesRef.current.reduce((m, sh) => Math.max(m, sh.zIndex), 0) + 1,
          points: isLineLike ? [ds.startX, ds.startY, ds.endX, ds.endY] : undefined,
          sides: activeShapeType === 'polygon' ? 6 : undefined,
          createdAt: now,
          updatedAt: now,
        };
        onPushHistory();
        onUpdateShapes([...shapesRef.current, shape], true);
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return;
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      panStartRef.current = null;
      return;
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      if (eraserHistoryPushedRef.current) {
        onUpdateStrokes(strokesRef.current, true);
        onUpdateShapes(shapesRef.current, true);
        if (eraserDirtyTextRef.current && onUpdateTextBlocks) {
          onUpdateTextBlocks(textBlocksRef.current, true);
        }
      }
      eraserHistoryPushedRef.current = false;
      eraserDirtyTextRef.current = false;
      drawOverlay(cursorPos);
      return;
    }

    if (isLassoingRef.current) {
      isLassoingRef.current = false;
      const poly = lassoPointsRef.current;
      lassoPointsRef.current = [];
      if (poly.length >= 3) {
        const matchedStrokes = strokesRef.current
          .filter((s) => strokeInLasso(s, poly))
          .map((s) => s.id);
        const matchedShapes = shapesRef.current
          .filter((sh) => shapeInLasso(sh, poly))
          .map((sh) => sh.id);
        setSelection(matchedStrokes, matchedShapes);
      }
      drawOverlay();
      return;
    }

    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      const points = activePointsRef.current;
      activePointsRef.current = [];
      drawOverlay();

      if (points.length === 0) return;

      const now = new Date().toISOString();
      const maxZ = strokesRef.current.reduce(
        (max, s) => Math.max(max, s.zIndex),
        0,
      );
      const newStroke: Stroke = {
        id: generateId(),
        pageId,
        points,
        tool: isPenHighlighter(penConfig.style) ? 'highlighter' : 'pen',
        pen: { ...penConfig },
        bbox: computeBBox(points, Math.max(4, penConfig.size * 0.6)),
        layer: isPenHighlighter(penConfig.style) ? 0 : 1,
        zIndex: maxZ + 1,
        createdAt: now,
        updatedAt: now,
      };

      // Optional Shape Recognition (rough circle / rect / triangle / straight line -> clean vector)
      if (shapeRecognition && !isPenHighlighter(penConfig.style)) {
        const maxShapeZ = shapesRef.current.reduce(
          (max, sh) => Math.max(max, sh.zIndex),
          0,
        );
        const recognized = recognizeShapeFromStroke(newStroke, maxShapeZ + 1);
        if (recognized) {
          onPushHistory();
          onUpdateShapes([...shapesRef.current, recognized], true);
          return;
        }
      }

      onPushHistory();
      onUpdateStrokes([...strokesRef.current, newStroke], true);
      onStrokeCommitted?.(newStroke);
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const delta = -event.deltaY * 0.0018;
      const nextZoom = Math.max(0.25, Math.min(4, zoom * (1 + delta)));
      setZoom(Number(nextZoom.toFixed(3)));
    } else {
      // Smooth two-finger / wheel panning
      setPan(panX - event.deltaX, panY - event.deltaY);
    }
  };

  const handleCanvasDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
      if (!isDragOverFiles) setIsDragOverFiles(true);
    }
  };

  const handleCanvasDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOverFiles(false);
    const files = Array.from(event.dataTransfer.files).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (files.length === 0) return;
    const worldPt = toWorldPoint(event.clientX, event.clientY);
    onDropImageFiles(files, worldPt.x, worldPt.y);
  };

  const cursorClass =
    activeTool === 'pan' || spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'eraser'
        ? 'cursor-none'
        : activeTool === 'image'
          ? 'cursor-default'
          : activeTool === 'lasso'
            ? 'cursor-crosshair'
            : 'cursor-crosshair';

  const paperStyle = useMemo(
    () =>
      getPaperTemplateStyle(
        template,
        templateColor ?? '#ffffff',
        templateConfig,
        pageWidth,
        pageHeight,
      ),
    [template, templateColor, templateConfig, pageWidth, pageHeight],
  );

  return (
    <div
      ref={containerRef}
      data-canvas-root="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (activeTool === 'eraser') drawOverlay(null);
      }}
      onDragOver={handleCanvasDragOver}
      onDragLeave={() => setIsDragOverFiles(false)}
      onDrop={handleCanvasDrop}
      onWheel={handleWheel}
      className={`inkflow-canvas-surface relative h-full w-full overflow-hidden bg-bg ${cursorClass}`}
    >
      {isDragOverFiles && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent/10 text-sm font-semibold text-accent backdrop-blur-[1px]">
          Drop image(s) to place onto canvas
        </div>
      )}
      {/* Background: PDF layer OR Infinite Canvas grid OR framed Paper sheet */}
      {pdfDoc && pdfPageNumber ? null : infiniteCanvas ? (
        <div
          style={{
            ...paperStyle,
            backgroundPosition: `${stageOriginX}px ${stageOriginY}px`,
          }}
          className="pointer-events-none absolute inset-0 bg-paper opacity-90"
        />
      ) : (
        <div
          style={{
            transform: `translate(${stageOriginX}px, ${stageOriginY}px) scale(${zoom})`,
            transformOrigin: '0 0',
            width: `${pageWidth}px`,
            height: `${pageHeight}px`,
            ...paperStyle,
          }}
          className="pointer-events-none absolute top-0 left-0 rounded-lg border border-border-strong bg-paper shadow-md"
        />
      )}

      {/* PDF Rendered Page + Annotation Overlays */}
      <PdfLayer
        pageId={pageId}
        pdfDoc={pdfDoc}
        pdfPageNumber={pdfPageNumber}
        pageWidth={pageWidth}
        pageHeight={pageHeight}
        zoom={zoom}
        stageOriginX={stageOriginX}
        stageOriginY={stageOriginY}
        annotations={pdfAnnotations}
        interactive={activeTool === 'pdf-annotate'}
        activeAnnotationKind={pdfAnnotationKind}
        activeColor={pdfAnnotationColor}
        activeOpacity={pdfAnnotationOpacity}
        onAddAnnotation={onAddPdfAnnotation}
        onUpdateAnnotation={onUpdatePdfAnnotation}
        onDeleteAnnotation={onDeletePdfAnnotation}
      />

      {/* Images / Object Layer (below ink & text when drawing; interactive in image mode) */}
      <ObjectLayer
        images={images}
        selectedImageId={selectedImageId}
        interactive={activeTool === 'image'}
        zoom={zoom}
        stageOriginX={stageOriginX}
        stageOriginY={stageOriginY}
        onSelectImage={onSelectImage}
        onUpdateImage={onUpdateImage}
        onOpenMarkup={onOpenMarkupImage}
        onExportImage={onExportImage}
        onDuplicateImage={onDuplicateImage}
        onDeleteImage={onDeleteImage}
      />

      {/* Konva Multi-Layer Stage (Objects + Highlighters + Ink) */}
      <Stage
        width={stageSize.width}
        height={stageSize.height}
        x={stageOriginX}
        y={stageOriginY}
        scaleX={zoom}
        scaleY={zoom}
        listening={false}
        className="pointer-events-none absolute top-0 left-0 z-[5]"
      >
        {/* Shapes / Non-ink Objects Layer (Basic, Lines, Connectors & Flowchart) */}
        <Layer listening={false}>
          {shapes.map((shape) => {
            const isSel = selectedShapeIds.includes(shape.id);
            const dash =
              shape.strokeStyle === 'dashed'
                ? [8, 6]
                : shape.strokeStyle === 'dotted'
                  ? [2, 5]
                  : isSel
                    ? [4, 3]
                    : undefined;
            const strokeColor = isSel ? '#3b82f6' : shape.strokeColor;
            const strokeWidth = isSel
              ? shape.strokeWidth + 1.5
              : shape.strokeWidth;
            const commonProps = {
              stroke: strokeColor,
              strokeWidth,
              dash,
              fill: shape.fillColor === 'transparent' ? undefined : shape.fillColor,
              opacity: shape.opacity,
              listening: false,
            };

            const cx = shape.x + shape.width / 2;
            const cy = shape.y + shape.height / 2;

            if (shape.shapeType === 'line') {
              const pts = shape.points ?? [
                shape.x,
                shape.y,
                shape.x + shape.width,
                shape.y + shape.height,
              ];
              return <Line key={shape.id} {...commonProps} points={pts} lineCap="round" />;
            }

            if (shape.shapeType === 'arrow' || shape.shapeType === 'connector') {
              const pts = shape.points ?? [
                shape.x,
                shape.y,
                shape.x + shape.width,
                shape.y + shape.height,
              ];
              return (
                <Arrow
                  key={shape.id}
                  {...commonProps}
                  points={pts}
                  fill={strokeColor}
                  pointerLength={shape.shapeType === 'connector' ? 8 : 12}
                  pointerWidth={shape.shapeType === 'connector' ? 7 : 10}
                  lineCap="round"
                  lineJoin="round"
                />
              );
            }

            if (shape.shapeType === 'curved-line') {
              const [x1, y1, x2, y2] = shape.points ?? [
                shape.x,
                shape.y,
                shape.x + shape.width,
                shape.y + shape.height,
              ];
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2 - Math.max(36, Math.abs(x2 - x1) * 0.25);
              return (
                <KonvaPath
                  key={shape.id}
                  {...commonProps}
                  fill={undefined}
                  data={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
                  lineCap="round"
                />
              );
            }

            if (shape.shapeType === 'ellipse') {
              return (
                <Ellipse
                  key={shape.id}
                  {...commonProps}
                  x={cx}
                  y={cy}
                  rotation={shape.rotation}
                  radiusX={shape.width / 2}
                  radiusY={shape.height / 2}
                />
              );
            }

            if (shape.shapeType === 'triangle') {
              return (
                <RegularPolygon
                  key={shape.id}
                  {...commonProps}
                  x={cx}
                  y={cy}
                  rotation={shape.rotation}
                  sides={3}
                  radius={Math.min(shape.width, shape.height) / 2}
                />
              );
            }

            if (shape.shapeType === 'diamond' || shape.shapeType === 'decision') {
              return (
                <Line
                  key={shape.id}
                  {...commonProps}
                  closed
                  points={[
                    cx,
                    shape.y,
                    shape.x + shape.width,
                    cy,
                    cx,
                    shape.y + shape.height,
                    shape.x,
                    cy,
                  ]}
                />
              );
            }

            if (shape.shapeType === 'polygon') {
              return (
                <RegularPolygon
                  key={shape.id}
                  {...commonProps}
                  x={cx}
                  y={cy}
                  rotation={shape.rotation}
                  sides={shape.sides ?? 6}
                  radius={Math.min(shape.width, shape.height) / 2}
                />
              );
            }

            if (shape.shapeType === 'star') {
              const outer = Math.min(shape.width, shape.height) / 2;
              return (
                <Star
                  key={shape.id}
                  {...commonProps}
                  x={cx}
                  y={cy}
                  rotation={shape.rotation}
                  numPoints={5}
                  innerRadius={outer * 0.45}
                  outerRadius={outer}
                />
              );
            }

            if (shape.shapeType === 'database') {
              const rx = shape.width / 2;
              const ry = Math.min(14, shape.height * 0.18);
              const d = `M ${shape.x} ${shape.y + ry} A ${rx} ${ry} 0 0 1 ${shape.x + shape.width} ${shape.y + ry} L ${shape.x + shape.width} ${shape.y + shape.height - ry} A ${rx} ${ry} 0 0 1 ${shape.x} ${shape.y + shape.height - ry} Z M ${shape.x} ${shape.y + ry} A ${rx} ${ry} 0 0 0 ${shape.x + shape.width} ${shape.y + ry}`;
              return <KonvaPath key={shape.id} {...commonProps} data={d} />;
            }

            return (
              <Rect
                key={shape.id}
                {...commonProps}
                x={cx}
                y={cy}
                offsetX={shape.width / 2}
                offsetY={shape.height / 2}
                rotation={shape.rotation}
                width={shape.width}
                height={shape.height}
                cornerRadius={
                  shape.shapeType === 'terminator'
                    ? Math.min(shape.width, shape.height) / 2
                    : shape.shapeType === 'rounded-rect' || shape.shapeType === 'process'
                      ? 10
                      : 0
                }
              />
            );
          })}
        </Layer>

        {/* Ink & Highlighter Layer */}
        <InkLayer
          strokes={visibleStrokes}
          selectedStrokeIds={selectedStrokeIds}
          isDarkPaper={isDarkTheme}
        />
      </Stage>

      {/* Rich TipTap Text & Converted Handwriting Layer */}
      <TextLayer
        blocks={textBlocks}
        activeBlockId={activeTextBlockId}
        zoom={zoom}
        stageOriginX={stageOriginX}
        stageOriginY={stageOriginY}
        passthroughPointer={
          activeTool === 'eraser' ||
          activeTool === 'pen' ||
          activeTool === 'highlighter' ||
          activeTool === 'lasso' ||
          activeTool === 'shape'
        }
        onActivateBlock={onActivateTextBlock}
        onUpdateBlock={onUpdateTextBlock}
        onDeleteBlock={onDeleteTextBlock}
      />

      {/* Zero-latency native 2D canvas overlay for active drawing / lasso / eraser cursor */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute top-0 left-0 z-[25]"
      />

      {/* Live Draft Shape Preview + Measurement Guides (W × H px · angle °) */}
      {draftShape && (
        <>
          <div
            style={{
              left: `${stageOriginX + Math.min(draftShape.startX, draftShape.endX) * zoom}px`,
              top: `${stageOriginY + Math.min(draftShape.startY, draftShape.endY) * zoom}px`,
              width: `${Math.max(2, Math.abs(draftShape.endX - draftShape.startX) * zoom)}px`,
              height: `${Math.max(2, Math.abs(draftShape.endY - draftShape.startY) * zoom)}px`,
              borderColor: shapeStrokeColor,
            }}
            className="pointer-events-none absolute z-[18] border-2 border-dashed bg-accent/5"
          />
          <div
            style={{
              left: `${stageOriginX + draftShape.endX * zoom + 12}px`,
              top: `${stageOriginY + draftShape.endY * zoom + 12}px`,
            }}
            className="pointer-events-none absolute z-[19] rounded-md bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow-md"
          >
            {Math.round(Math.abs(draftShape.endX - draftShape.startX))} ×{' '}
            {Math.round(Math.abs(draftShape.endY - draftShape.startY))} px ·{' '}
            {Math.round(
              (Math.atan2(
                draftShape.endY - draftShape.startY,
                draftShape.endX - draftShape.startX,
              ) *
                180) /
                Math.PI,
            )}
            °
          </div>
        </>
      )}

      {/* Calibrated Horizontal & Vertical Rulers Overlay */}
      {showRulers && (
        <>
          <div className="pointer-events-none absolute top-0 right-0 left-6 z-[25] h-6 overflow-hidden border-b border-border bg-surface/90 text-[9px] font-mono text-fg-subtle backdrop-blur-xs">
            {Array.from({ length: Math.ceil(stageSize.width / Math.max(40, 100 * zoom)) + 2 }).map(
              (_, idx) => {
                const worldX = Math.floor(-stageOriginX / zoom / 100) * 100 + idx * 100;
                const sx = stageOriginX + worldX * zoom - 24;
                if (sx < -40 || sx > stageSize.width) return null;
                return (
                  <div
                    key={worldX}
                    style={{ left: `${sx}px` }}
                    className="absolute inset-y-0 border-l border-border-strong pl-1 pt-0.5"
                  >
                    {worldX}
                  </div>
                );
              },
            )}
          </div>
          <div className="pointer-events-none absolute top-6 bottom-0 left-0 z-[25] w-6 overflow-hidden border-r border-border bg-surface/90 text-[8px] font-mono text-fg-subtle backdrop-blur-xs">
            {Array.from({ length: Math.ceil(stageSize.height / Math.max(40, 100 * zoom)) + 2 }).map(
              (_, idx) => {
                const worldY = Math.floor(-stageOriginY / zoom / 100) * 100 + idx * 100;
                const sy = stageOriginY + worldY * zoom - 24;
                if (sy < -40 || sy > stageSize.height) return null;
                return (
                  <div
                    key={worldY}
                    style={{ top: `${sy}px` }}
                    className="absolute inset-x-0 border-t border-border-strong pt-0.5 text-center"
                  >
                    {worldY}
                  </div>
                );
              },
            )}
          </div>
          <div className="pointer-events-none absolute top-0 left-0 z-[26] h-6 w-6 border-r border-b border-border bg-surface" />
        </>
      )}

      {/* Interactive Lasso Selection Transform Box */}
      {activeTool === 'lasso' && selectedBBox && (
        <div
          style={{
            left: `${stageOriginX + selectedBBox.minX * zoom}px`,
            top: `${stageOriginY + selectedBBox.minY * zoom}px`,
            width: `${Math.max(20, (selectedBBox.maxX - selectedBBox.minX) * zoom)}px`,
            height: `${Math.max(20, (selectedBBox.maxY - selectedBBox.minY) * zoom)}px`,
          }}
          onPointerDown={(e) => startTransform(e, 'move')}
          className="absolute z-20 cursor-move rounded-md border-2 border-dashed border-accent bg-accent/5"
        >
          {/* Rotate handle */}
          <button
            type="button"
            aria-label="Rotate selection"
            title="Drag to rotate"
            onPointerDown={(e) => startTransform(e, 'rotate')}
            className="absolute -top-8 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border-2 border-accent bg-surface shadow-sm"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          </button>
          <div className="pointer-events-none absolute -top-3 left-1/2 h-3 w-px -translate-x-1/2 bg-accent" />

          {/* Corner resize handles */}
          {(
            [
              { id: 'resize-nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
              { id: 'resize-ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
              { id: 'resize-sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
              { id: 'resize-se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
            ] as const
          ).map((handle) => (
            <button
              key={handle.id}
              type="button"
              aria-label={`Resize ${handle.id}`}
              onPointerDown={(e) => startTransform(e, handle.id)}
              className={`absolute h-3 w-3 rounded-sm border-2 border-accent bg-surface shadow-xs ${handle.cls}`}
            />
          ))}
        </div>
      )}

      {/* Viewport HUD (Page Nav + Fit Width + Zoom + Infinite Canvas Toggle) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-4 bottom-4 z-30 flex items-center gap-1 rounded-xl border border-border bg-surface/90 p-1 shadow-md backdrop-blur-md"
      >
        {pageCount > 1 && (
          <>
            <button
              type="button"
              disabled={pageIndex <= 0}
              onClick={onPrevPage}
              aria-label="Previous page"
              title="Previous page"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 text-[11px] font-semibold text-fg">
              {pageIndex + 1}/{pageCount}
            </span>
            <button
              type="button"
              disabled={pageIndex >= pageCount - 1}
              onClick={onNextPage}
              aria-label="Next page"
              title="Next page"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-border" />
          </>
        )}

        <button
          type="button"
          onClick={() => {
            const fit = Math.max(
              0.3,
              Math.min(2.5, (stageSize.width - 72) / Math.max(1, pageWidth)),
            );
            setZoom(Number(fit.toFixed(2)));
            setPan(0, 0);
          }}
          title="Fit page to width"
          aria-label="Fit to width"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
        >
          <MoveHorizontal className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleInfiniteCanvas}
          title={infiniteCanvas ? 'Switch to paged view' : 'Switch to infinite canvas'}
          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium transition ${
            infiniteCanvas
              ? 'bg-accent-soft text-accent'
              : 'text-fg-subtle hover:bg-surface-muted hover:text-fg'
          }`}
        >
          <InfinityIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            {infiniteCanvas ? 'Infinite' : 'Paged'}
          </span>
        </button>

        <div className="mx-0.5 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={() => setZoom(Math.max(0.5, zoom - 0.15))}
          aria-label="Zoom out"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={resetViewport}
          title="Tap to reset zoom & pan to 100%"
          aria-label="Reset zoom to 100%"
          className="min-w-12 cursor-pointer rounded-md px-1.5 py-0.5 text-center text-xs font-bold text-lime transition hover:bg-surface-muted"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoom(Math.min(4, zoom + 0.15))}
          aria-label="Zoom in"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition hover:bg-surface-muted hover:text-fg"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={resetViewport}
          title="Reset zoom & pan"
          aria-label="Reset viewport"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
