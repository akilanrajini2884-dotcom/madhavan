import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { db } from '../lib/db';
import { generateId } from '../lib/format';
import { PEN_STYLE_DEFAULTS } from '../lib/inkEngine';
import type {
  CorePenStyle,
  EraserMode,
  HandwritingFontFamily,
  PenConfig,
  PenPreset,
  ShapeObject,
  ShapeType,
  Stroke,
  ToolType,
} from '../types/canvas';
import type { PdfAnnotationKind } from '../types/pdf';

export type ActiveCanvasTool =
  | Extract<
      ToolType,
      'pen' | 'highlighter' | 'eraser' | 'lasso' | 'shape' | 'image' | 'pan'
    >
  | 'pdf-annotate';

function saveEditorPref(key: string, value: boolean | number | string) {
  void db.editorPrefs.put({
    key,
    value,
    updatedAt: new Date().toISOString(),
  });
}

export interface CanvasClipboard {
  strokes: Stroke[];
  shapes: ShapeObject[];
}

const DEFAULT_PRESETS: PenPreset[] = [
  {
    id: 'preset-fountain-blue',
    name: 'Classic Blue',
    config: { ...PEN_STYLE_DEFAULTS.fountain, color: '#1d4ed8', size: 4.5 },
  },
  {
    id: 'preset-highlighter-yellow',
    name: 'Solar Yellow',
    config: { ...PEN_STYLE_DEFAULTS.highlighter, color: '#facc15', size: 22 },
  },
  {
    id: 'preset-brush-indigo',
    name: 'Ink Brush',
    config: { ...PEN_STYLE_DEFAULTS.brush, color: '#4f46e5', size: 9 },
  },
];

interface CanvasStoreState {
  activeTool: ActiveCanvasTool;
  penConfig: PenConfig;
  lastPenStyle: Exclude<CorePenStyle, 'highlighter'>;
  eraserMode: EraserMode;
  eraserSize: number;
  pdfAnnotationKind: PdfAnnotationKind;
  pdfAnnotationColor: string;
  pdfAnnotationOpacity: number;
  liveTextMode: boolean;
  liveTextLanguage: 'en' | 'ta';
  liveTextFont: HandwritingFontFamily;
  activeShapeType: ShapeType;
  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeStrokeWidth: number;
  shapeStrokeStyle: 'solid' | 'dashed' | 'dotted';
  snapToGrid: boolean;
  showRulers: boolean;
  shapeRecognition: boolean;
  infiniteCanvas: boolean;
  zoom: number;
  panX: number;
  panY: number;
  favoritePresets: PenPreset[];
  selectedStrokeIds: string[];
  selectedShapeIds: string[];
  clipboard: CanvasClipboard | null;

  setTool: (tool: ActiveCanvasTool) => void;
  selectPenStyle: (style: CorePenStyle) => void;
  updatePenConfig: (patch: Partial<PenConfig>) => void;
  setEraserMode: (mode: EraserMode) => void;
  setEraserSize: (size: number) => void;
  setPdfAnnotationKind: (kind: PdfAnnotationKind) => void;
  setPdfAnnotationColor: (color: string) => void;
  setPdfAnnotationOpacity: (opacity: number) => void;
  toggleLiveTextMode: () => void;
  setLiveTextLanguage: (lang: 'en' | 'ta') => void;
  setLiveTextFont: (font: HandwritingFontFamily) => void;
  setActiveShapeType: (shape: ShapeType) => void;
  setShapeStrokeColor: (color: string) => void;
  setShapeFillColor: (color: string) => void;
  setShapeStrokeWidth: (width: number) => void;
  setShapeStrokeStyle: (style: 'solid' | 'dashed' | 'dotted') => void;
  toggleSnapToGrid: () => void;
  toggleShowRulers: () => void;
  toggleShapeRecognition: () => void;
  hydrateEditorPrefs: () => Promise<void>;
  toggleInfiniteCanvas: () => void;
  setZoom: (zoom: number) => void;
  setPan: (x: number, y: number) => void;
  resetViewport: () => void;
  saveFavoritePreset: (name?: string) => PenPreset;
  removeFavoritePreset: (id: string) => void;
  applyPreset: (preset: PenPreset) => void;
  setSelection: (strokeIds: string[], shapeIds: string[]) => void;
  clearSelection: () => void;
  setClipboard: (clipboard: CanvasClipboard | null) => void;
}

export const useCanvasStore = create<CanvasStoreState>()(
  persist(
    (set, get) => ({
      activeTool: 'pen',
      penConfig: { ...PEN_STYLE_DEFAULTS.ballpoint },
      lastPenStyle: 'ballpoint',
      eraserMode: 'pixel',
      eraserSize: 18,
      pdfAnnotationKind: 'highlight',
      pdfAnnotationColor: '#facc15',
      pdfAnnotationOpacity: 0.35,
      liveTextMode: false,
      liveTextLanguage: 'en',
      liveTextFont: 'caveat',
      activeShapeType: 'rectangle',
      shapeStrokeColor: '#4f46e5',
      shapeFillColor: 'transparent',
      shapeStrokeWidth: 2.5,
      shapeStrokeStyle: 'solid',
      snapToGrid: false,
      showRulers: false,
      shapeRecognition: false,
      infiniteCanvas: false,
      zoom: 1,
      panX: 0,
      panY: 0,
      favoritePresets: DEFAULT_PRESETS,
      selectedStrokeIds: [],
      selectedShapeIds: [],
      clipboard: null,

      setTool: (tool) =>
        set((state) => {
          if (tool === 'highlighter') {
            return {
              activeTool: tool,
              penConfig: {
                ...PEN_STYLE_DEFAULTS.highlighter,
                color:
                  state.penConfig.style === 'highlighter'
                    ? state.penConfig.color
                    : PEN_STYLE_DEFAULTS.highlighter.color,
              },
              selectedStrokeIds: [],
              selectedShapeIds: [],
            };
          }
          if (tool === 'pen' && state.penConfig.style === 'highlighter') {
            return {
              activeTool: tool,
              penConfig: { ...PEN_STYLE_DEFAULTS[state.lastPenStyle] },
              selectedStrokeIds: [],
              selectedShapeIds: [],
            };
          }
          return {
            activeTool: tool,
            selectedStrokeIds:
              tool === 'lasso' ? state.selectedStrokeIds : [],
            selectedShapeIds:
              tool === 'lasso' ? state.selectedShapeIds : [],
          };
        }),

      selectPenStyle: (style) =>
        set((state) => {
          const base = PEN_STYLE_DEFAULTS[style];
          const isHigh = style === 'highlighter';
          return {
            activeTool: isHigh ? 'highlighter' : 'pen',
            lastPenStyle: isHigh ? state.lastPenStyle : style,
            penConfig: {
              ...base,
              color:
                isHigh === (state.penConfig.style === 'highlighter')
                  ? state.penConfig.color
                  : base.color,
            },
            selectedStrokeIds: [],
            selectedShapeIds: [],
          };
        }),

      updatePenConfig: (patch) =>
        set((state) => ({
          penConfig: { ...state.penConfig, ...patch },
        })),

      setEraserMode: (eraserMode) => set({ eraserMode, activeTool: 'eraser' }),
      setEraserSize: (eraserSize) =>
        set({ eraserSize: Math.max(4, Math.min(64, eraserSize)) }),
      setPdfAnnotationKind: (pdfAnnotationKind) =>
        set((state) => ({
          pdfAnnotationKind,
          activeTool: 'pdf-annotate',
          pdfAnnotationColor:
            pdfAnnotationKind === 'highlight'
              ? state.pdfAnnotationColor
              : pdfAnnotationKind === 'strikethrough'
                ? '#e11d48'
                : pdfAnnotationKind === 'underline'
                  ? '#2563eb'
                  : '#f59e0b',
          pdfAnnotationOpacity:
            pdfAnnotationKind === 'highlight' ? 0.35 : 0.92,
        })),
      setPdfAnnotationColor: (pdfAnnotationColor) =>
        set({ pdfAnnotationColor }),
      setPdfAnnotationOpacity: (pdfAnnotationOpacity) =>
        set({
          pdfAnnotationOpacity: Math.max(0.1, Math.min(1, pdfAnnotationOpacity)),
        }),
      toggleLiveTextMode: () =>
        set((state) => ({ liveTextMode: !state.liveTextMode })),
      setLiveTextLanguage: (liveTextLanguage) => set({ liveTextLanguage }),
      setLiveTextFont: (liveTextFont) => set({ liveTextFont }),
      setActiveShapeType: (activeShapeType) =>
        set({ activeShapeType, activeTool: 'shape' }),
      setShapeStrokeColor: (shapeStrokeColor) => set({ shapeStrokeColor }),
      setShapeFillColor: (shapeFillColor) => set({ shapeFillColor }),
      setShapeStrokeWidth: (shapeStrokeWidth) =>
        set({ shapeStrokeWidth: Math.max(1, Math.min(16, shapeStrokeWidth)) }),
      setShapeStrokeStyle: (shapeStrokeStyle) => set({ shapeStrokeStyle }),
      toggleSnapToGrid: () =>
        set((state) => {
          const next = !state.snapToGrid;
          saveEditorPref('snapToGrid', next);
          return { snapToGrid: next };
        }),
      toggleShowRulers: () =>
        set((state) => {
          const next = !state.showRulers;
          saveEditorPref('showRulers', next);
          return { showRulers: next };
        }),
      toggleShapeRecognition: () =>
        set((state) => {
          const next = !state.shapeRecognition;
          saveEditorPref('shapeRecognition', next);
          return { shapeRecognition: next };
        }),
      hydrateEditorPrefs: async () => {
        try {
          const records = await db.editorPrefs.toArray();
          const map = new Map(records.map((r) => [r.key, r.value]));
          set((state) => ({
            snapToGrid:
              typeof map.get('snapToGrid') === 'boolean'
                ? Boolean(map.get('snapToGrid'))
                : state.snapToGrid,
            showRulers:
              typeof map.get('showRulers') === 'boolean'
                ? Boolean(map.get('showRulers'))
                : state.showRulers,
            shapeRecognition:
              typeof map.get('shapeRecognition') === 'boolean'
                ? Boolean(map.get('shapeRecognition'))
                : state.shapeRecognition,
          }));
        } catch {
          // Keep current localStorage prefs if IndexedDB unavailable
        }
      },
      toggleInfiniteCanvas: () =>
        set((state) => ({ infiniteCanvas: !state.infiniteCanvas })),
      setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(4, zoom)) }),
      setPan: (panX, panY) => set({ panX, panY }),
      resetViewport: () => set({ zoom: 1, panX: 0, panY: 0 }),

      saveFavoritePreset: (name) => {
        const current = get().penConfig;
        const preset: PenPreset = {
          id: generateId(),
          name:
            name?.trim() ||
            `${current.style[0].toUpperCase()}${current.style.slice(1)} ${current.size}px`,
          config: { ...current },
        };
        set((state) => ({
          favoritePresets: [...state.favoritePresets.slice(-9), preset],
        }));
        return preset;
      },

      removeFavoritePreset: (id) =>
        set((state) => ({
          favoritePresets: state.favoritePresets.filter((p) => p.id !== id),
        })),

      applyPreset: (preset) =>
        set((state) => ({
          penConfig: { ...preset.config },
          activeTool:
            preset.config.style === 'highlighter' ? 'highlighter' : 'pen',
          lastPenStyle:
            preset.config.style === 'highlighter' ||
            preset.config.style === 'marker'
              ? state.lastPenStyle
              : (preset.config.style as Exclude<CorePenStyle, 'highlighter'>),
        })),

      setSelection: (selectedStrokeIds, selectedShapeIds) =>
        set({ selectedStrokeIds, selectedShapeIds }),
      clearSelection: () =>
        set({ selectedStrokeIds: [], selectedShapeIds: [] }),
      setClipboard: (clipboard) => set({ clipboard }),
    }),
    {
      name: 'inkflow-canvas-prefs',
      version: 2,
      migrate: (persistedState: unknown, version: number) => {
        if (persistedState && typeof persistedState === 'object') {
          const next = { ...(persistedState as Record<string, unknown>) };
          if (version < 2) {
            // Upgrade default eraser to precision/partial erasing
            next.eraserMode = 'pixel';
          }
          return next;
        }
        return persistedState as CanvasStoreState;
      },
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        penConfig: state.penConfig,
        lastPenStyle: state.lastPenStyle,
        eraserMode: state.eraserMode,
        eraserSize: state.eraserSize,
        liveTextLanguage: state.liveTextLanguage,
        liveTextFont: state.liveTextFont,
        snapToGrid: state.snapToGrid,
        showRulers: state.showRulers,
        shapeRecognition: state.shapeRecognition,
        infiniteCanvas: state.infiniteCanvas,
        favoritePresets: state.favoritePresets,
      }),
    },
  ),
);
