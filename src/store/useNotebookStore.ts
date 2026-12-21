import { create } from 'zustand';
import { db, isIndexedDBSupported } from '../lib/db';
import { estimateObjectBytes, generateId } from '../lib/format';
import type {
  Folder,
  Notebook,
  Page,
  PaperTemplate,
} from '../types/notebook';

export interface StorageBreakdown {
  totalBytes: number;
  metadataBytes: number;
  canvasBytes: number;
  quotaBytes: number;
  counts: {
    folders: number;
    notebooks: number;
    pages: number;
    canvasItems: number;
  };
}

export interface CreateNotebookInput {
  title: string;
  folderId?: string | null;
  coverColor?: string;
  coverPattern?: Notebook['coverPattern'];
  defaultTemplate?: PaperTemplate;
  kind?: 'notebook' | 'note';
}

const DEFAULT_FALLBACK_QUOTA_BYTES = 50 * 1024 * 1024; // 50 MB visual baseline

const COVER_COLORS = [
  '#4f46e5',
  '#059669',
  '#e11d48',
  '#d97706',
  '#0284c7',
  '#7c3aed',
  '#0f766e',
  '#334155',
];

interface NotebookStoreState {
  folders: Folder[];
  notebooks: Notebook[];
  isLoading: boolean;
  isHydrated: boolean;
  error: string | null;
  storage: StorageBreakdown;

  hydrate: () => Promise<void>;
  refreshStorage: () => Promise<void>;
  createNotebook: (input: CreateNotebookInput) => Promise<Notebook>;
  createNote: (title: string, folderId?: string | null) => Promise<Notebook>;
  renameNotebook: (id: string, title: string) => Promise<void>;
  duplicateNotebook: (id: string) => Promise<Notebook | null>;
  toggleFavorite: (id: string) => Promise<void>;
  toggleShared: (id: string) => Promise<void>;
  toggleArchive: (id: string) => Promise<void>;
  moveToTrash: (id: string) => Promise<void>;
  restoreFromTrash: (id: string) => Promise<void>;
  deletePermanently: (id: string) => Promise<void>;
  emptyTrash: () => Promise<number>;
  markOpened: (id: string) => Promise<void>;
  createFolder: (name: string, color?: string) => Promise<Folder>;
  deleteFolder: (id: string) => Promise<void>;
  seedSampleWorkspace: () => Promise<void>;
  clearAllData: () => Promise<void>;
}

const EMPTY_STORAGE: StorageBreakdown = {
  totalBytes: 0,
  metadataBytes: 0,
  canvasBytes: 0,
  quotaBytes: DEFAULT_FALLBACK_QUOTA_BYTES,
  counts: { folders: 0, notebooks: 0, pages: 0, canvasItems: 0 },
};

function createInitialPage(
  notebookId: string,
  template: PaperTemplate,
  title = 'Page 1',
): Page {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    notebookId,
    title,
    order: 0,
    template,
    size: 'a4',
    orientation: 'portrait',
    width: 794,
    height: 1123,
    backgroundColor: '#ffffff',
    isBookmarked: false,
    pdfSourceId: null,
    pdfPageNumber: null,
    thumbnailDataUrl: null,
    searchableText: '',
    createdAt: now,
    updatedAt: now,
    syncedAt: null,
  };
}

export const useNotebookStore = create<NotebookStoreState>((set, get) => ({
  folders: [],
  notebooks: [],
  isLoading: true,
  isHydrated: false,
  error: null,
  storage: EMPTY_STORAGE,

  hydrate: async () => {
    if (!isIndexedDBSupported()) {
      set({
        isLoading: false,
        isHydrated: true,
        error: 'IndexedDB is not supported in this browser.',
      });
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const [folders, notebooks] = await Promise.all([
        db.folders.orderBy('order').toArray(),
        db.notebooks.toArray(),
      ]);

      notebooks.sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );

      set({ folders, notebooks, isLoading: false, isHydrated: true });
      await get().refreshStorage();
    } catch (err) {
      set({
        isLoading: false,
        isHydrated: true,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load local workspace.',
      });
    }
  },

  refreshStorage: async () => {
    if (!isIndexedDBSupported()) return;
    try {
      const [
        folders,
        notebooks,
        pages,
        tags,
        strokes,
        shapes,
        images,
        textBlocks,
        ocrResults,
      ] = await Promise.all([
        db.folders.toArray(),
        db.notebooks.toArray(),
        db.pages.toArray(),
        db.tags.toArray(),
        db.strokes.toArray(),
        db.shapes.toArray(),
        db.images.toArray(),
        db.textBlocks.toArray(),
        db.ocrResults.toArray(),
      ]);

      const metadataBytes =
        estimateObjectBytes(folders) +
        estimateObjectBytes(notebooks) +
        estimateObjectBytes(pages) +
        estimateObjectBytes(tags);

      const canvasBytes =
        estimateObjectBytes(strokes) +
        estimateObjectBytes(shapes) +
        estimateObjectBytes(images) +
        estimateObjectBytes(textBlocks) +
        estimateObjectBytes(ocrResults);

      let quotaBytes = DEFAULT_FALLBACK_QUOTA_BYTES;
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.estimate === 'function'
      ) {
        const estimate = await navigator.storage.estimate();
        if (estimate.quota && estimate.quota > 0) {
          quotaBytes = estimate.quota;
        }
      }

      set({
        storage: {
          totalBytes: metadataBytes + canvasBytes,
          metadataBytes,
          canvasBytes,
          quotaBytes,
          counts: {
            folders: folders.length,
            notebooks: notebooks.length,
            pages: pages.length,
            canvasItems:
              strokes.length +
              shapes.length +
              images.length +
              textBlocks.length +
              ocrResults.length,
          },
        },
      });
    } catch {
      // Non-fatal: keep last known storage calculation
    }
  },

  createNotebook: async (input) => {
    const now = new Date().toISOString();
    const colorIndex = get().notebooks.length % COVER_COLORS.length;
    const notebook: Notebook = {
      id: generateId(),
      title: input.title.trim() || 'Untitled Notebook',
      folderId: input.folderId ?? null,
      coverColor: input.coverColor ?? COVER_COLORS[colorIndex],
      coverPattern: input.coverPattern ?? 'gradient',
      defaultTemplate: input.defaultTemplate ?? 'ruled',
      defaultPageSize: 'a4',
      defaultOrientation: 'portrait',
      tagIds: [],
      isPinned: false,
      isArchived: false,
      isFavorite: false,
      isShared: false,
      isTrashed: false,
      trashedAt: null,
      kind: input.kind ?? 'notebook',
      pageCount: 1,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };

    const firstPage = createInitialPage(notebook.id, notebook.defaultTemplate);
    await db.transaction('rw', db.notebooks, db.pages, async () => {
      await db.notebooks.put(notebook);
      await db.pages.put(firstPage);
    });

    set((state) => ({
      notebooks: [notebook, ...state.notebooks],
    }));
    await get().refreshStorage();
    return notebook;
  },

  createNote: async (title, folderId = null) => {
    return get().createNotebook({
      title: title.trim() || 'Quick Note',
      folderId,
      coverColor: '#0284c7',
      coverPattern: 'lined',
      defaultTemplate: 'blank',
      kind: 'note',
    });
  },

  renameNotebook: async (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    await db.notebooks.update(id, { title: trimmed, updatedAt: now });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id ? { ...nb, title: trimmed, updatedAt: now } : nb,
      ),
    }));
    await get().refreshStorage();
  },

  duplicateNotebook: async (id) => {
    const source = get().notebooks.find((nb) => nb.id === id);
    if (!source) return null;

    const now = new Date().toISOString();
    const copy: Notebook = {
      ...source,
      id: generateId(),
      title: `${source.title} (Copy)`,
      isTrashed: false,
      trashedAt: null,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };

    const sourcePages = await db.pages.where('notebookId').equals(id).toArray();
    const copiedPages: Page[] =
      sourcePages.length > 0
        ? sourcePages.map((page) => ({
            ...page,
            id: generateId(),
            notebookId: copy.id,
            createdAt: now,
            updatedAt: now,
            syncedAt: null,
          }))
        : [createInitialPage(copy.id, copy.defaultTemplate)];

    copy.pageCount = copiedPages.length;

    await db.transaction('rw', db.notebooks, db.pages, async () => {
      await db.notebooks.put(copy);
      await db.pages.bulkPut(copiedPages);
    });

    set((state) => ({ notebooks: [copy, ...state.notebooks] }));
    await get().refreshStorage();
    return copy;
  },

  toggleFavorite: async (id) => {
    const target = get().notebooks.find((nb) => nb.id === id);
    if (!target) return;
    const next = !(target.isFavorite ?? target.isPinned);
    const now = new Date().toISOString();
    await db.notebooks.update(id, {
      isFavorite: next,
      isPinned: next,
      updatedAt: now,
    });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id
          ? { ...nb, isFavorite: next, isPinned: next, updatedAt: now }
          : nb,
      ),
    }));
  },

  toggleShared: async (id) => {
    const target = get().notebooks.find((nb) => nb.id === id);
    if (!target) return;
    const next = !target.isShared;
    const now = new Date().toISOString();
    await db.notebooks.update(id, { isShared: next, updatedAt: now });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id ? { ...nb, isShared: next, updatedAt: now } : nb,
      ),
    }));
  },

  toggleArchive: async (id) => {
    const target = get().notebooks.find((nb) => nb.id === id);
    if (!target) return;
    const next = !target.isArchived;
    const now = new Date().toISOString();
    await db.notebooks.update(id, {
      isArchived: next,
      isTrashed: false,
      trashedAt: null,
      updatedAt: now,
    });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id
          ? {
              ...nb,
              isArchived: next,
              isTrashed: false,
              trashedAt: null,
              updatedAt: now,
            }
          : nb,
      ),
    }));
  },

  moveToTrash: async (id) => {
    const now = new Date().toISOString();
    await db.notebooks.update(id, {
      isTrashed: true,
      trashedAt: now,
      isArchived: false,
      updatedAt: now,
    });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id
          ? {
              ...nb,
              isTrashed: true,
              trashedAt: now,
              isArchived: false,
              updatedAt: now,
            }
          : nb,
      ),
    }));
  },

  restoreFromTrash: async (id) => {
    const now = new Date().toISOString();
    await db.notebooks.update(id, {
      isTrashed: false,
      trashedAt: null,
      updatedAt: now,
    });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id
          ? { ...nb, isTrashed: false, trashedAt: null, updatedAt: now }
          : nb,
      ),
    }));
  },

  deletePermanently: async (id) => {
    await db.transaction(
      'rw',
      [
        db.notebooks,
        db.pages,
        db.strokes,
        db.shapes,
        db.images,
        db.textBlocks,
        db.ocrResults,
      ],
      async () => {
        const pageIds = await db.pages
          .where('notebookId')
          .equals(id)
          .primaryKeys();
        if (pageIds.length > 0) {
          await Promise.all([
            db.strokes.where('pageId').anyOf(pageIds).delete(),
            db.shapes.where('pageId').anyOf(pageIds).delete(),
            db.images.where('pageId').anyOf(pageIds).delete(),
            db.textBlocks.where('pageId').anyOf(pageIds).delete(),
            db.ocrResults.where('pageId').anyOf(pageIds).delete(),
          ]);
          await db.pages.bulkDelete(pageIds);
        }
        await db.notebooks.delete(id);
      },
    );

    set((state) => ({
      notebooks: state.notebooks.filter((nb) => nb.id !== id),
    }));
    await get().refreshStorage();
  },

  emptyTrash: async () => {
    const trashedIds = get()
      .notebooks.filter((nb) => nb.isTrashed)
      .map((nb) => nb.id);
    for (const id of trashedIds) {
      await get().deletePermanently(id);
    }
    return trashedIds.length;
  },

  markOpened: async (id) => {
    const now = new Date().toISOString();
    await db.notebooks.update(id, { lastOpenedAt: now });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id ? { ...nb, lastOpenedAt: now } : nb,
      ),
    }));
  },

  createFolder: async (name, color = '#4f46e5') => {
    const now = new Date().toISOString();
    const folder: Folder = {
      id: generateId(),
      name: name.trim() || 'New Folder',
      color,
      icon: 'folder',
      parentId: null,
      order: get().folders.length,
      createdAt: now,
      updatedAt: now,
    };
    await db.folders.put(folder);
    set((state) => ({ folders: [...state.folders, folder] }));
    await get().refreshStorage();
    return folder;
  },

  deleteFolder: async (id) => {
    const now = new Date().toISOString();
    await db.transaction('rw', db.folders, db.notebooks, async () => {
      await db.folders.delete(id);
      await db.notebooks
        .where('folderId')
        .equals(id)
        .modify({ folderId: null, updatedAt: now });
    });
    set((state) => ({
      folders: state.folders.filter((f) => f.id !== id),
      notebooks: state.notebooks.map((nb) =>
        nb.folderId === id ? { ...nb, folderId: null, updatedAt: now } : nb,
      ),
    }));
    await get().refreshStorage();
  },

  seedSampleWorkspace: async () => {
    const now = Date.now();
    const iso = (minutesAgo: number) =>
      new Date(now - minutesAgo * 60_000).toISOString();

    const folders: Folder[] = [
      {
        id: generateId(),
        name: 'University',
        color: '#4f46e5',
        icon: 'folder',
        parentId: null,
        order: 0,
        createdAt: iso(4320),
        updatedAt: iso(120),
      },
      {
        id: generateId(),
        name: 'Work & Projects',
        color: '#059669',
        icon: 'folder',
        parentId: null,
        order: 1,
        createdAt: iso(2880),
        updatedAt: iso(60),
      },
      {
        id: generateId(),
        name: 'Tamil Literature',
        color: '#d97706',
        icon: 'folder',
        parentId: null,
        order: 2,
        createdAt: iso(1440),
        updatedAt: iso(20),
      },
    ];

    const notebooks: Notebook[] = [
      {
        id: generateId(),
        title: 'Product Architecture',
        folderId: folders[1].id,
        coverColor: '#4f46e5',
        coverPattern: 'grid',
        defaultTemplate: 'grid',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: true,
        isFavorite: true,
        isShared: true,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'notebook',
        pageCount: 12,
        lastOpenedAt: iso(8),
        createdAt: iso(4320),
        updatedAt: iso(8),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'Calculus III Lectures',
        folderId: folders[0].id,
        coverColor: '#059669',
        coverPattern: 'lined',
        defaultTemplate: 'cornell',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: true,
        isFavorite: true,
        isShared: false,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'notebook',
        pageCount: 24,
        lastOpenedAt: iso(35),
        createdAt: iso(10080),
        updatedAt: iso(35),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'திருக்குறள் குறிப்புகள்',
        folderId: folders[2].id,
        coverColor: '#d97706',
        coverPattern: 'gradient',
        defaultTemplate: 'ruled',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: false,
        isFavorite: false,
        isShared: true,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'notebook',
        pageCount: 9,
        lastOpenedAt: iso(140),
        createdAt: iso(5760),
        updatedAt: iso(140),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'UI Wireframe Sketches',
        folderId: folders[1].id,
        coverColor: '#7c3aed',
        coverPattern: 'minimal',
        defaultTemplate: 'dotted',
        defaultPageSize: 'a4',
        defaultOrientation: 'landscape',
        tagIds: [],
        isPinned: false,
        isFavorite: false,
        isShared: false,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'notebook',
        pageCount: 7,
        lastOpenedAt: iso(360),
        createdAt: iso(2880),
        updatedAt: iso(360),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'Sprint Standup Note',
        folderId: folders[1].id,
        coverColor: '#0284c7',
        coverPattern: 'lined',
        defaultTemplate: 'blank',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: false,
        isFavorite: true,
        isShared: true,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'note',
        pageCount: 1,
        lastOpenedAt: iso(18),
        createdAt: iso(720),
        updatedAt: iso(18),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'Weekly Reading List',
        folderId: null,
        coverColor: '#e11d48',
        coverPattern: 'solid',
        defaultTemplate: 'ruled',
        defaultPageSize: 'a5',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: false,
        isFavorite: false,
        isShared: false,
        isArchived: false,
        isTrashed: false,
        trashedAt: null,
        kind: 'note',
        pageCount: 2,
        lastOpenedAt: iso(220),
        createdAt: iso(1440),
        updatedAt: iso(220),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: '2025 Annual Journal',
        folderId: null,
        coverColor: '#334155',
        coverPattern: 'gradient',
        defaultTemplate: 'weekly-planner',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: false,
        isFavorite: false,
        isShared: false,
        isArchived: true,
        isTrashed: false,
        trashedAt: null,
        kind: 'notebook',
        pageCount: 48,
        lastOpenedAt: iso(20160),
        createdAt: iso(43200),
        updatedAt: iso(20160),
        syncedAt: null,
      },
      {
        id: generateId(),
        title: 'Old Scratchpad',
        folderId: null,
        coverColor: '#0f766e',
        coverPattern: 'minimal',
        defaultTemplate: 'blank',
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: [],
        isPinned: false,
        isFavorite: false,
        isShared: false,
        isArchived: false,
        isTrashed: true,
        trashedAt: iso(180),
        kind: 'note',
        pageCount: 1,
        lastOpenedAt: iso(10080),
        createdAt: iso(14400),
        updatedAt: iso(180),
        syncedAt: null,
      },
    ];

    const pages: Page[] = notebooks.flatMap((nb) =>
      Array.from({ length: Math.min(nb.pageCount, 3) }).map((_, index) => ({
        id: generateId(),
        notebookId: nb.id,
        title: `Page ${index + 1}`,
        order: index,
        template: nb.defaultTemplate,
        size: nb.defaultPageSize,
        orientation: nb.defaultOrientation,
        width: 794,
        height: 1123,
        backgroundColor: '#ffffff',
        isBookmarked: index === 0 && Boolean(nb.isFavorite),
        pdfSourceId: null,
        pdfPageNumber: null,
        thumbnailDataUrl: null,
        searchableText: '',
        createdAt: nb.createdAt,
        updatedAt: nb.updatedAt,
        syncedAt: null,
      })),
    );

    await db.transaction(
      'rw',
      [db.folders, db.notebooks, db.pages],
      async () => {
        await db.folders.bulkPut(folders);
        await db.notebooks.bulkPut(notebooks);
        await db.pages.bulkPut(pages);
      },
    );

    await get().hydrate();
  },

  clearAllData: async () => {
    await db.transaction(
      'rw',
      [
        db.folders,
        db.notebooks,
        db.pages,
        db.tags,
        db.strokes,
        db.shapes,
        db.images,
        db.textBlocks,
        db.ocrResults,
      ],
      async () => {
        await Promise.all([
          db.folders.clear(),
          db.notebooks.clear(),
          db.pages.clear(),
          db.tags.clear(),
          db.strokes.clear(),
          db.shapes.clear(),
          db.images.clear(),
          db.textBlocks.clear(),
          db.ocrResults.clear(),
        ]);
      },
    );

    set({ folders: [], notebooks: [], storage: EMPTY_STORAGE });
  },
}));
