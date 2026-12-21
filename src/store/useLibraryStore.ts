import { create } from 'zustand';
import { db, isIndexedDBSupported } from '../lib/db';
import { estimateObjectBytes, generateId } from '../lib/format';
import type {
  Folder,
  Notebook,
  Page,
  PaperTemplate,
  Tag,
} from '../types/notebook';

export type SortOption = 'updatedAt' | 'title';

export interface StorageBreakdown {
  totalBytes: number;
  metadataBytes: number;
  canvasBytes: number;
  blobBytes: number;
  quotaBytes: number;
  counts: {
    folders: number;
    notebooks: number;
    notes: number;
    pages: number;
    tags: number;
    canvasItems: number;
    pdfFiles: number;
    blobAssets: number;
  };
}

export interface CreateItemInput {
  title: string;
  folderId?: string | null;
  coverColor?: string;
  coverPattern?: Notebook['coverPattern'];
  defaultTemplate?: PaperTemplate;
  tagIds?: string[];
  kind?: 'notebook' | 'note';
}

const DEFAULT_FALLBACK_QUOTA_BYTES = 50 * 1024 * 1024;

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

const EMPTY_STORAGE: StorageBreakdown = {
  totalBytes: 0,
  metadataBytes: 0,
  canvasBytes: 0,
  blobBytes: 0,
  quotaBytes: DEFAULT_FALLBACK_QUOTA_BYTES,
  counts: {
    folders: 0,
    notebooks: 0,
    notes: 0,
    pages: 0,
    tags: 0,
    canvasItems: 0,
    pdfFiles: 0,
    blobAssets: 0,
  },
};

function makePage(
  notebookId: string,
  template: PaperTemplate,
  order: number,
  title?: string,
): Page {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    notebookId,
    title: title ?? `Page ${order + 1}`,
    order,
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

function collectDescendantFolderIds(
  folders: Folder[],
  rootId: string,
): Set<string> {
  const ids = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of folders) {
      if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id);
        added = true;
      }
    }
  }
  return ids;
}

interface LibraryState {
  folders: Folder[];
  notebooks: Notebook[];
  tags: Tag[];
  pagesByNotebook: Record<string, Page[]>;
  isLoading: boolean;
  isHydrated: boolean;
  error: string | null;
  storage: StorageBreakdown;

  // Hydration & metrics
  hydrate: () => Promise<void>;
  refreshStorage: () => Promise<void>;

  // Notebooks & Notes CRUD
  createNotebook: (input: CreateItemInput) => Promise<Notebook>;
  createNote: (
    title: string,
    folderId?: string | null,
    tagIds?: string[],
  ) => Promise<Notebook>;
  renameNotebook: (id: string, title: string) => Promise<void>;
  duplicateNotebook: (id: string) => Promise<Notebook | null>;
  moveNotebookToFolder: (
    id: string,
    folderId: string | null,
  ) => Promise<void>;
  setNotebookTags: (id: string, tagIds: string[]) => Promise<void>;
  toggleNotebookTag: (id: string, tagId: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  toggleShared: (id: string) => Promise<void>;
  toggleArchive: (id: string) => Promise<void>;
  moveToTrash: (id: string) => Promise<void>;
  restoreFromTrash: (id: string) => Promise<void>;
  deletePermanently: (id: string) => Promise<void>;
  emptyTrash: () => Promise<number>;
  markOpened: (id: string) => Promise<void>;

  // Nested Folders CRUD
  createFolder: (
    name: string,
    parentId?: string | null,
    color?: string,
  ) => Promise<Folder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  moveFolder: (id: string, newParentId: string | null) => Promise<boolean>;
  deleteFolder: (id: string) => Promise<void>;
  getFolderPath: (folderId: string | null) => Folder[];
  getValidParentOptions: (excludeFolderId: string) => Folder[];

  // Tags CRUD
  createTag: (name: string, color?: string) => Promise<Tag | null>;
  deleteTag: (id: string) => Promise<void>;

  // Pages CRUD (for Editor workspace shell)
  loadPages: (notebookId: string) => Promise<Page[]>;
  addPage: (
    notebookId: string,
    template?: PaperTemplate,
    title?: string,
  ) => Promise<Page>;
  duplicatePage: (notebookId: string, pageId: string) => Promise<Page | null>;
  renamePage: (
    notebookId: string,
    pageId: string,
    title: string,
  ) => Promise<void>;
  updatePageTemplate: (
    notebookId: string,
    pageId: string,
    template: PaperTemplate,
  ) => Promise<void>;
  togglePageBookmark: (notebookId: string, pageId: string) => Promise<void>;
  reorderPages: (notebookId: string, orderedPageIds: string[]) => Promise<void>;
  deletePage: (notebookId: string, pageId: string) => Promise<boolean>;

  // Workspace helpers
  seedSampleWorkspace: () => Promise<void>;
  clearAllData: () => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  folders: [],
  notebooks: [],
  tags: [],
  pagesByNotebook: {},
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
      const [folders, notebooks, tags] = await Promise.all([
        db.folders.orderBy('order').toArray(),
        db.notebooks.toArray(),
        db.tags.orderBy('createdAt').toArray(),
      ]);

      notebooks.sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );

      set({ folders, notebooks, tags, isLoading: false, isHydrated: true });
      await get().refreshStorage();
    } catch (err) {
      set({
        isLoading: false,
        isHydrated: true,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to hydrate local IndexedDB library.',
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
        pdfSources,
        pdfAnnotations,
        signatures,
        blobAssets,
        blobChunks,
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
        db.pdfSources.toArray(),
        db.pdfAnnotations.toArray(),
        db.signatures.toArray(),
        db.blobAssets.toArray(),
        db.localBlobChunks.toArray(),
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
        estimateObjectBytes(ocrResults) +
        estimateObjectBytes(pdfAnnotations) +
        estimateObjectBytes(signatures);

      // Count heavy binary buffers directly via byteLength (avoid JSON serialization)
      let blobBytes = 0;
      for (const pdf of pdfSources) {
        blobBytes += pdf.byteLength || pdf.data.byteLength || 0;
      }
      for (const chunk of blobChunks) {
        blobBytes += chunk.byteLength || chunk.data.size || 0;
      }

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

      const notebookCount = notebooks.filter((n) => n.kind !== 'note').length;
      const noteCount = notebooks.filter((n) => n.kind === 'note').length;

      set({
        storage: {
          totalBytes: metadataBytes + canvasBytes + blobBytes,
          metadataBytes,
          canvasBytes,
          blobBytes,
          quotaBytes,
          counts: {
            folders: folders.length,
            notebooks: notebookCount,
            notes: noteCount,
            pages: pages.length,
            tags: tags.length,
            canvasItems:
              strokes.length +
              shapes.length +
              images.length +
              textBlocks.length +
              ocrResults.length +
              pdfAnnotations.length,
            pdfFiles: pdfSources.length,
            blobAssets: blobAssets.length,
          },
        },
      });
    } catch {
      // Preserve last known storage reading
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
      tagIds: input.tagIds ?? [],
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

    const firstPage = makePage(notebook.id, notebook.defaultTemplate, 0);
    await db.transaction('rw', db.notebooks, db.pages, async () => {
      await db.notebooks.put(notebook);
      await db.pages.put(firstPage);
    });

    set((state) => ({
      notebooks: [notebook, ...state.notebooks],
      pagesByNotebook: {
        ...state.pagesByNotebook,
        [notebook.id]: [firstPage],
      },
    }));
    await get().refreshStorage();
    return notebook;
  },

  createNote: async (title, folderId = null, tagIds = []) => {
    return get().createNotebook({
      title: title.trim() || 'Quick Note',
      folderId,
      coverColor: '#0284c7',
      coverPattern: 'lined',
      defaultTemplate: 'blank',
      tagIds,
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

    const sourcePages = await db.pages
      .where('notebookId')
      .equals(id)
      .sortBy('order');

    const copiedPages: Page[] =
      sourcePages.length > 0
        ? sourcePages.map((page, index) => ({
            ...page,
            id: generateId(),
            notebookId: copy.id,
            order: index,
            createdAt: now,
            updatedAt: now,
            syncedAt: null,
          }))
        : [makePage(copy.id, copy.defaultTemplate, 0)];

    copy.pageCount = copiedPages.length;

    await db.transaction('rw', db.notebooks, db.pages, async () => {
      await db.notebooks.put(copy);
      await db.pages.bulkPut(copiedPages);
    });

    set((state) => ({
      notebooks: [copy, ...state.notebooks],
      pagesByNotebook: {
        ...state.pagesByNotebook,
        [copy.id]: copiedPages,
      },
    }));
    await get().refreshStorage();
    return copy;
  },

  moveNotebookToFolder: async (id, folderId) => {
    const now = new Date().toISOString();
    await db.notebooks.update(id, { folderId, updatedAt: now });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id ? { ...nb, folderId, updatedAt: now } : nb,
      ),
    }));
    await get().refreshStorage();
  },

  setNotebookTags: async (id, tagIds) => {
    const uniqueIds = Array.from(new Set(tagIds));
    const now = new Date().toISOString();
    await db.notebooks.update(id, { tagIds: uniqueIds, updatedAt: now });
    set((state) => ({
      notebooks: state.notebooks.map((nb) =>
        nb.id === id ? { ...nb, tagIds: uniqueIds, updatedAt: now } : nb,
      ),
    }));
    await get().refreshStorage();
  },

  toggleNotebookTag: async (id, tagId) => {
    const nb = get().notebooks.find((item) => item.id === id);
    if (!nb) return;
    const exists = nb.tagIds.includes(tagId);
    const next = exists
      ? nb.tagIds.filter((t) => t !== tagId)
      : [...nb.tagIds, tagId];
    await get().setNotebookTags(id, next);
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

    set((state) => {
      const nextPages = { ...state.pagesByNotebook };
      delete nextPages[id];
      return {
        notebooks: state.notebooks.filter((nb) => nb.id !== id),
        pagesByNotebook: nextPages,
      };
    });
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

  // ---- NESTED FOLDERS ----
  createFolder: async (name, parentId = null, color = '#4f46e5') => {
    const now = new Date().toISOString();
    const siblingCount = get().folders.filter(
      (f) => f.parentId === parentId,
    ).length;
    const folder: Folder = {
      id: generateId(),
      name: name.trim() || 'New Folder',
      color,
      icon: 'folder',
      parentId,
      order: siblingCount,
      createdAt: now,
      updatedAt: now,
    };
    await db.folders.put(folder);
    set((state) => ({ folders: [...state.folders, folder] }));
    await get().refreshStorage();
    return folder;
  },

  renameFolder: async (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    await db.folders.update(id, { name: trimmed, updatedAt: now });
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === id ? { ...f, name: trimmed, updatedAt: now } : f,
      ),
    }));
    await get().refreshStorage();
  },

  moveFolder: async (id, newParentId) => {
    const folders = get().folders;
    const descendants = collectDescendantFolderIds(folders, id);
    if (newParentId && descendants.has(newParentId)) {
      return false; // Prevent circular nesting
    }
    const now = new Date().toISOString();
    await db.folders.update(id, { parentId: newParentId, updatedAt: now });
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === id ? { ...f, parentId: newParentId, updatedAt: now } : f,
      ),
    }));
    await get().refreshStorage();
    return true;
  },

  deleteFolder: async (id) => {
    const target = get().folders.find((f) => f.id === id);
    if (!target) return;
    const fallbackParentId = target.parentId;
    const now = new Date().toISOString();

    await db.transaction('rw', db.folders, db.notebooks, async () => {
      await db.folders
        .where('parentId')
        .equals(id)
        .modify({ parentId: fallbackParentId, updatedAt: now });
      await db.notebooks
        .where('folderId')
        .equals(id)
        .modify({ folderId: fallbackParentId, updatedAt: now });
      await db.folders.delete(id);
    });

    set((state) => ({
      folders: state.folders
        .filter((f) => f.id !== id)
        .map((f) =>
          f.parentId === id
            ? { ...f, parentId: fallbackParentId, updatedAt: now }
            : f,
        ),
      notebooks: state.notebooks.map((nb) =>
        nb.folderId === id
          ? { ...nb, folderId: fallbackParentId, updatedAt: now }
          : nb,
      ),
    }));
    await get().refreshStorage();
  },

  getFolderPath: (folderId) => {
    if (!folderId) return [];
    const folderMap = new Map(get().folders.map((f) => [f.id, f]));
    const path: Folder[] = [];
    const visited = new Set<string>();
    let cursor: string | null = folderId;

    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const folder = folderMap.get(cursor);
      if (!folder) break;
      path.unshift(folder);
      cursor = folder.parentId;
    }
    return path;
  },

  getValidParentOptions: (excludeFolderId) => {
    const folders = get().folders;
    const invalid = collectDescendantFolderIds(folders, excludeFolderId);
    return folders.filter((f) => !invalid.has(f.id));
  },

  // ---- TAGS ----
  createTag: async (name, color = '#4f46e5') => {
    const trimmed = name.trim();
    if (!trimmed) return null;

    const existing = get().tags.find(
      (t) => t.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) return existing;

    const tag: Tag = {
      id: generateId(),
      name: trimmed,
      color,
      createdAt: new Date().toISOString(),
    };
    await db.tags.put(tag);
    set((state) => ({ tags: [...state.tags, tag] }));
    await get().refreshStorage();
    return tag;
  },

  deleteTag: async (id) => {
    const now = new Date().toISOString();
    await db.transaction('rw', db.tags, db.notebooks, async () => {
      await db.tags.delete(id);
      const affected = await db.notebooks.where('tagIds').equals(id).toArray();
      await Promise.all(
        affected.map((nb) =>
          db.notebooks.update(nb.id, {
            tagIds: nb.tagIds.filter((t) => t !== id),
            updatedAt: now,
          }),
        ),
      );
    });

    set((state) => ({
      tags: state.tags.filter((t) => t.id !== id),
      notebooks: state.notebooks.map((nb) =>
        nb.tagIds.includes(id)
          ? {
              ...nb,
              tagIds: nb.tagIds.filter((t) => t !== id),
              updatedAt: now,
            }
          : nb,
      ),
    }));
    await get().refreshStorage();
  },

  // ---- PAGES ----
  loadPages: async (notebookId) => {
    const existing = await db.pages
      .where('notebookId')
      .equals(notebookId)
      .sortBy('order');

    if (existing.length === 0) {
      const nb =
        get().notebooks.find((n) => n.id === notebookId) ??
        (await db.notebooks.get(notebookId));
      const fallback = makePage(
        notebookId,
        nb?.defaultTemplate ?? 'ruled',
        0,
        'Page 1',
      );
      await db.pages.put(fallback);
      if (nb) {
        await db.notebooks.update(notebookId, {
          pageCount: 1,
          updatedAt: fallback.updatedAt,
        });
      }
      set((state) => ({
        pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: [fallback] },
        notebooks: state.notebooks.map((item) =>
          item.id === notebookId
            ? { ...item, pageCount: 1, updatedAt: fallback.updatedAt }
            : item,
        ),
      }));
      await get().refreshStorage();
      return [fallback];
    }

    set((state) => ({
      pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: existing },
    }));
    return existing;
  },

  addPage: async (notebookId, template, title) => {
    const current =
      get().pagesByNotebook[notebookId] ?? (await get().loadPages(notebookId));
    const nb = get().notebooks.find((n) => n.id === notebookId);
    const page = makePage(
      notebookId,
      template ?? nb?.defaultTemplate ?? 'ruled',
      current.length,
      title ?? `Page ${current.length + 1}`,
    );
    const nextPages = [...current, page];
    const now = page.updatedAt;

    await db.transaction('rw', db.pages, db.notebooks, async () => {
      await db.pages.put(page);
      await db.notebooks.update(notebookId, {
        pageCount: nextPages.length,
        updatedAt: now,
        lastOpenedAt: now,
      });
    });

    set((state) => ({
      pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: nextPages },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId
          ? {
              ...item,
              pageCount: nextPages.length,
              updatedAt: now,
              lastOpenedAt: now,
            }
          : item,
      ),
    }));
    await get().refreshStorage();
    return page;
  },

  duplicatePage: async (notebookId, pageId) => {
    const current =
      get().pagesByNotebook[notebookId] ?? (await get().loadPages(notebookId));
    const sourceIndex = current.findIndex((p) => p.id === pageId);
    if (sourceIndex === -1) return null;

    const source = current[sourceIndex];
    const now = new Date().toISOString();
    const copy: Page = {
      ...source,
      id: generateId(),
      title: `${source.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };

    const nextPages = [
      ...current.slice(0, sourceIndex + 1),
      copy,
      ...current.slice(sourceIndex + 1),
    ].map((page, index) => ({ ...page, order: index }));

    await db.transaction('rw', db.pages, db.notebooks, async () => {
      await db.pages.bulkPut(nextPages);
      await db.notebooks.update(notebookId, {
        pageCount: nextPages.length,
        updatedAt: now,
      });
    });

    set((state) => ({
      pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: nextPages },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId
          ? { ...item, pageCount: nextPages.length, updatedAt: now }
          : item,
      ),
    }));
    await get().refreshStorage();
    return copy;
  },

  renamePage: async (notebookId, pageId, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    await db.transaction('rw', db.pages, db.notebooks, async () => {
      await db.pages.update(pageId, { title: trimmed, updatedAt: now });
      await db.notebooks.update(notebookId, { updatedAt: now });
    });

    set((state) => ({
      pagesByNotebook: {
        ...state.pagesByNotebook,
        [notebookId]: (state.pagesByNotebook[notebookId] ?? []).map((p) =>
          p.id === pageId ? { ...p, title: trimmed, updatedAt: now } : p,
        ),
      },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId ? { ...item, updatedAt: now } : item,
      ),
    }));
    await get().refreshStorage();
  },

  updatePageTemplate: async (notebookId, pageId, template) => {
    const now = new Date().toISOString();
    await db.transaction('rw', db.pages, db.notebooks, async () => {
      await db.pages.update(pageId, { template, updatedAt: now });
      await db.notebooks.update(notebookId, { updatedAt: now });
    });

    set((state) => ({
      pagesByNotebook: {
        ...state.pagesByNotebook,
        [notebookId]: (state.pagesByNotebook[notebookId] ?? []).map((p) =>
          p.id === pageId ? { ...p, template, updatedAt: now } : p,
        ),
      },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId ? { ...item, updatedAt: now } : item,
      ),
    }));
  },

  togglePageBookmark: async (notebookId, pageId) => {
    const pages = get().pagesByNotebook[notebookId] ?? [];
    const target = pages.find((p) => p.id === pageId);
    if (!target) return;
    const next = !target.isBookmarked;
    const now = new Date().toISOString();
    await db.pages.update(pageId, { isBookmarked: next, updatedAt: now });
    set((state) => ({
      pagesByNotebook: {
        ...state.pagesByNotebook,
        [notebookId]: (state.pagesByNotebook[notebookId] ?? []).map((p) =>
          p.id === pageId ? { ...p, isBookmarked: next, updatedAt: now } : p,
        ),
      },
    }));
  },

  reorderPages: async (notebookId, orderedPageIds) => {
    const current = get().pagesByNotebook[notebookId] ?? [];
    const map = new Map(current.map((p) => [p.id, p]));
    const now = new Date().toISOString();
    const reordered = orderedPageIds
      .map((id) => map.get(id))
      .filter((p): p is Page => Boolean(p))
      .map((p, index) => ({ ...p, order: index, updatedAt: now }));

    if (reordered.length !== current.length) return;

    await db.transaction('rw', db.pages, db.notebooks, async () => {
      await db.pages.bulkPut(reordered);
      await db.notebooks.update(notebookId, { updatedAt: now });
    });

    set((state) => ({
      pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: reordered },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId ? { ...item, updatedAt: now } : item,
      ),
    }));
  },

  deletePage: async (notebookId, pageId) => {
    const current =
      get().pagesByNotebook[notebookId] ?? (await get().loadPages(notebookId));
    if (current.length <= 1) return false; // Always keep at least 1 page

    const now = new Date().toISOString();
    const remaining = current
      .filter((p) => p.id !== pageId)
      .map((p, index) => ({ ...p, order: index }));

    await db.transaction(
      'rw',
      [
        db.pages,
        db.notebooks,
        db.strokes,
        db.shapes,
        db.images,
        db.textBlocks,
        db.ocrResults,
      ],
      async () => {
        await Promise.all([
          db.strokes.where('pageId').equals(pageId).delete(),
          db.shapes.where('pageId').equals(pageId).delete(),
          db.images.where('pageId').equals(pageId).delete(),
          db.textBlocks.where('pageId').equals(pageId).delete(),
          db.ocrResults.where('pageId').equals(pageId).delete(),
        ]);
        await db.pages.delete(pageId);
        await db.pages.bulkPut(remaining);
        await db.notebooks.update(notebookId, {
          pageCount: remaining.length,
          updatedAt: now,
        });
      },
    );

    set((state) => ({
      pagesByNotebook: { ...state.pagesByNotebook, [notebookId]: remaining },
      notebooks: state.notebooks.map((item) =>
        item.id === notebookId
          ? { ...item, pageCount: remaining.length, updatedAt: now }
          : item,
      ),
    }));
    await get().refreshStorage();
    return true;
  },

  seedSampleWorkspace: async () => {
    const now = Date.now();
    const iso = (minutesAgo: number) =>
      new Date(now - minutesAgo * 60_000).toISOString();

    const tags: Tag[] = [
      { id: generateId(), name: 'Exam Prep', color: '#e11d48', createdAt: iso(4000) },
      { id: generateId(), name: 'Design', color: '#7c3aed', createdAt: iso(3500) },
      { id: generateId(), name: 'Tamil', color: '#d97706', createdAt: iso(3000) },
      { id: generateId(), name: 'Meeting', color: '#0284c7', createdAt: iso(2500) },
    ];

    const universityId = generateId();
    const workId = generateId();
    const tamilId = generateId();
    const mathSubId = generateId();
    const sprintsSubId = generateId();

    const folders: Folder[] = [
      {
        id: universityId,
        name: 'University',
        color: '#4f46e5',
        icon: 'folder',
        parentId: null,
        order: 0,
        createdAt: iso(4320),
        updatedAt: iso(120),
      },
      {
        id: mathSubId,
        name: 'Mathematics',
        color: '#059669',
        icon: 'folder',
        parentId: universityId,
        order: 0,
        createdAt: iso(3600),
        updatedAt: iso(90),
      },
      {
        id: workId,
        name: 'Work & Projects',
        color: '#0284c7',
        icon: 'folder',
        parentId: null,
        order: 1,
        createdAt: iso(2880),
        updatedAt: iso(60),
      },
      {
        id: sprintsSubId,
        name: 'Q4 Sprints',
        color: '#7c3aed',
        icon: 'folder',
        parentId: workId,
        order: 0,
        createdAt: iso(2000),
        updatedAt: iso(40),
      },
      {
        id: tamilId,
        name: 'Tamil Literature',
        color: '#d97706',
        icon: 'folder',
        parentId: null,
        order: 2,
        createdAt: iso(1440),
        updatedAt: iso(20),
      },
    ];

    const nbDefs: Array<{
      title: string;
      folderId: string | null;
      color: string;
      pattern: Notebook['coverPattern'];
      template: PaperTemplate;
      pages: number;
      tagIds: string[];
      fav?: boolean;
      shared?: boolean;
      archived?: boolean;
      trashed?: boolean;
      kind?: 'notebook' | 'note';
      minsAgo: number;
    }> = [
      {
        title: 'Product Architecture',
        folderId: workId,
        color: '#4f46e5',
        pattern: 'grid',
        template: 'grid',
        pages: 3,
        tagIds: [tags[1].id],
        fav: true,
        shared: true,
        minsAgo: 8,
      },
      {
        title: 'Calculus III Lectures',
        folderId: mathSubId,
        color: '#059669',
        pattern: 'lined',
        template: 'cornell',
        pages: 4,
        tagIds: [tags[0].id],
        fav: true,
        minsAgo: 35,
      },
      {
        title: 'திருக்குறள் குறிப்புகள்',
        folderId: tamilId,
        color: '#d97706',
        pattern: 'gradient',
        template: 'ruled',
        pages: 3,
        tagIds: [tags[2].id],
        shared: true,
        minsAgo: 140,
      },
      {
        title: 'UI Wireframe Sketches',
        folderId: workId,
        color: '#7c3aed',
        pattern: 'minimal',
        template: 'dotted',
        pages: 2,
        tagIds: [tags[1].id],
        minsAgo: 360,
      },
      {
        title: 'Sprint Standup Note',
        folderId: sprintsSubId,
        color: '#0284c7',
        pattern: 'lined',
        template: 'blank',
        pages: 1,
        tagIds: [tags[3].id],
        fav: true,
        shared: true,
        kind: 'note',
        minsAgo: 18,
      },
      {
        title: 'Weekly Reading List',
        folderId: null,
        color: '#e11d48',
        pattern: 'solid',
        template: 'ruled',
        pages: 2,
        tagIds: [],
        kind: 'note',
        minsAgo: 220,
      },
      {
        title: '2025 Annual Journal',
        folderId: null,
        color: '#334155',
        pattern: 'gradient',
        template: 'weekly-planner',
        pages: 2,
        tagIds: [],
        archived: true,
        minsAgo: 20160,
      },
      {
        title: 'Old Scratchpad',
        folderId: null,
        color: '#0f766e',
        pattern: 'minimal',
        template: 'blank',
        pages: 1,
        tagIds: [],
        trashed: true,
        kind: 'note',
        minsAgo: 180,
      },
    ];

    const notebooks: Notebook[] = [];
    const pages: Page[] = [];

    for (const def of nbDefs) {
      const id = generateId();
      const ts = iso(def.minsAgo);
      notebooks.push({
        id,
        title: def.title,
        folderId: def.folderId,
        coverColor: def.color,
        coverPattern: def.pattern,
        defaultTemplate: def.template,
        defaultPageSize: 'a4',
        defaultOrientation: 'portrait',
        tagIds: def.tagIds,
        isPinned: Boolean(def.fav),
        isFavorite: Boolean(def.fav),
        isShared: Boolean(def.shared),
        isArchived: Boolean(def.archived),
        isTrashed: Boolean(def.trashed),
        trashedAt: def.trashed ? ts : null,
        kind: def.kind ?? 'notebook',
        pageCount: def.pages,
        lastOpenedAt: ts,
        createdAt: ts,
        updatedAt: ts,
        syncedAt: null,
      });

      for (let i = 0; i < def.pages; i++) {
        pages.push({
          ...makePage(id, def.template, i, `Page ${i + 1}`),
          isBookmarked: i === 0 && Boolean(def.fav),
          createdAt: ts,
          updatedAt: ts,
        });
      }
    }

    await db.transaction(
      'rw',
      [db.tags, db.folders, db.notebooks, db.pages],
      async () => {
        await db.tags.bulkPut(tags);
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
        db.pdfSources,
        db.pdfAnnotations,
        db.signatures,
        db.blobAssets,
        db.localBlobChunks,
        db.uploadSessions,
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
          db.pdfSources.clear(),
          db.pdfAnnotations.clear(),
          db.signatures.clear(),
          db.blobAssets.clear(),
          db.localBlobChunks.clear(),
          db.uploadSessions.clear(),
        ]);
      },
    );

    set({
      folders: [],
      notebooks: [],
      tags: [],
      pagesByNotebook: {},
      storage: EMPTY_STORAGE,
    });
  },
}));
