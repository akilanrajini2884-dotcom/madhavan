import { create } from 'zustand';
import { cloneShape, cloneStroke } from '../lib/inkEngine';
import type {
  ConvertedTextBlock,
  ShapeObject,
  Stroke,
} from '../types/canvas';

export interface HistorySnapshot {
  strokes: Stroke[];
  shapes: ShapeObject[];
  textBlocks?: ConvertedTextBlock[];
}

interface PageHistory {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

const MAX_HISTORY_STEPS = 60;

function cloneTextBlock(block: ConvertedTextBlock): ConvertedTextBlock {
  return {
    ...block,
    sourceStrokeIds: [...block.sourceStrokeIds],
    linkedStrokeIds: block.linkedStrokeIds
      ? [...block.linkedStrokeIds]
      : undefined,
  };
}

function cloneSnapshot(snapshot: HistorySnapshot): HistorySnapshot {
  return {
    strokes: snapshot.strokes.map((s) => cloneStroke(s)),
    shapes: snapshot.shapes.map((sh) => cloneShape(sh)),
    textBlocks: snapshot.textBlocks
      ? snapshot.textBlocks.map((b) => cloneTextBlock(b))
      : undefined,
  };
}

interface HistoryState {
  byPage: Record<string, PageHistory>;
  pushSnapshot: (pageId: string, snapshot: HistorySnapshot) => void;
  undo: (
    pageId: string,
    currentSnapshot: HistorySnapshot,
  ) => HistorySnapshot | null;
  redo: (
    pageId: string,
    currentSnapshot: HistorySnapshot,
  ) => HistorySnapshot | null;
  canUndo: (pageId: string) => boolean;
  canRedo: (pageId: string) => boolean;
  clearPage: (pageId: string) => void;
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  byPage: {},

  pushSnapshot: (pageId, snapshot) => {
    set((state) => {
      const existing = state.byPage[pageId] ?? { past: [], future: [] };
      const nextPast = [...existing.past, cloneSnapshot(snapshot)].slice(
        -MAX_HISTORY_STEPS,
      );
      return {
        byPage: {
          ...state.byPage,
          [pageId]: { past: nextPast, future: [] },
        },
      };
    });
  },

  undo: (pageId, currentSnapshot) => {
    const history = get().byPage[pageId];
    if (!history || history.past.length === 0) return null;

    const previous = history.past[history.past.length - 1];
    const nextPast = history.past.slice(0, -1);
    const nextFuture = [cloneSnapshot(currentSnapshot), ...history.future].slice(
      0,
      MAX_HISTORY_STEPS,
    );

    set((state) => ({
      byPage: {
        ...state.byPage,
        [pageId]: { past: nextPast, future: nextFuture },
      },
    }));

    return cloneSnapshot(previous);
  },

  redo: (pageId, currentSnapshot) => {
    const history = get().byPage[pageId];
    if (!history || history.future.length === 0) return null;

    const [next, ...restFuture] = history.future;
    const nextPast = [...history.past, cloneSnapshot(currentSnapshot)].slice(
      -MAX_HISTORY_STEPS,
    );

    set((state) => ({
      byPage: {
        ...state.byPage,
        [pageId]: { past: nextPast, future: restFuture },
      },
    }));

    return cloneSnapshot(next);
  },

  canUndo: (pageId) => (get().byPage[pageId]?.past.length ?? 0) > 0,
  canRedo: (pageId) => (get().byPage[pageId]?.future.length ?? 0) > 0,

  clearPage: (pageId) => {
    set((state) => {
      const next = { ...state.byPage };
      delete next[pageId];
      return { byPage: next };
    });
  },
}));
