import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  Download,
  FileImage,
  FilePlus2,
  LayoutTemplate,
  Loader2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Sun,
  Undo2,
  Upload,
  WandSparkles,
  X,
} from 'lucide-react';
import { CameraCaptureModal } from '../components/editor/CameraCaptureModal';
import { CanvasStage } from '../components/editor/CanvasStage';
import { HandwritingConvertModal } from '../components/editor/HandwritingConvertModal';
import { ImageCropModal } from '../components/editor/ImageCropModal';
import {
  ImageExportModal,
  type ExportScope,
} from '../components/editor/ImageExportModal';
import {
  ImageImportModal,
  type ImageImportTarget,
} from '../components/editor/ImageImportModal';
import { ImageMarkupModal } from '../components/editor/ImageMarkupModal';
import { ImageOcrModal } from '../components/editor/ImageOcrModal';
import { PageThumbnails } from '../components/editor/PageThumbnails';
import { PropertyBar } from '../components/editor/PropertyBar';
import { SignatureDrawerModal } from '../components/editor/SignatureDrawerModal';
import { TemplateModal } from '../components/editor/TemplateModal';
import { ToolDock } from '../components/editor/ToolDock';
import { EmptyState, Modal, Skeleton, useToast } from '../components/ui';
import { db } from '../lib/db';
import {
  containsTamilCharacters,
  getFontCssFamily,
} from '../lib/fonts';
import { generateId } from '../lib/format';
import { cloneShape, cloneStroke } from '../lib/inkEngine';
import { computeAlignedConvertedBox } from '../lib/templates';
import {
  isOCRConfigured,
  recognizeHandwriting,
  renderStrokesToPngDataUrl,
} from '../services/ocrService';
import {
  readFileAsDataUrl,
  loadHtmlImage,
  validateImageFile,
} from '../services/exportService';
import {
  downloadBytesAsFile,
  exportAnnotatedPdf,
  importPdfFile,
  loadPdfDocument,
  type PdfDocumentProxy,
} from '../services/pdfService';
import { useCanvasStore } from '../store/useCanvasStore';
import { useHistoryStore } from '../store/useHistoryStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type {
  ConvertedTextBlock,
  ImageObject,
  ShapeObject,
  Stroke,
} from '../types/canvas';
import type { PaperTemplate } from '../types/notebook';
import type { PdfAnnotation, PdfProgress } from '../types/pdf';

interface EditorPageProps {
  notebookId: string;
  onBack: () => void;
}

const TEMPLATES: Array<{ id: PaperTemplate; label: string }> = [
  { id: 'blank', label: 'Blank' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'college-ruled', label: 'College Ruled' },
  { id: 'grid', label: 'Grid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'cornell', label: 'Cornell' },
  { id: 'meeting', label: 'Meeting' },
  { id: 'daily-planner', label: 'Daily Planner' },
  { id: 'weekly-planner', label: 'Weekly Planner' },
  { id: 'monthly-planner', label: 'Monthly Planner' },
  { id: 'study-notes', label: 'Study Notes' },
  { id: 'exam-prep', label: 'Exam Prep' },
  { id: 'project-plan', label: 'Project Plan' },
  { id: 'todo-list', label: 'To-Do List' },
  { id: 'music', label: 'Music' },
  { id: 'custom', label: 'Custom' },
];

export function EditorPage({ notebookId, onBack }: EditorPageProps) {
  const { toast } = useToast();
  const { theme, toggleTheme } = usePreferencesStore();
  const {
    notebooks,
    pagesByNotebook,
    loadPages,
    createNotebook,
    markOpened,
    renameNotebook,
    addPage,
    duplicatePage,
    renamePage,
    updatePageTemplate,
    togglePageBookmark,
    reorderPages,
    deletePage,
    refreshStorage,
  } = useLibraryStore();

  const {
    selectedStrokeIds,
    selectedShapeIds,
    clipboard,
    liveTextMode,
    liveTextLanguage,
    liveTextFont,
    penConfig,
    setTool,
    setSelection,
    clearSelection,
    setClipboard,
    hydrateEditorPrefs,
  } = useCanvasStore();

  const { pushSnapshot, undo, redo, canUndo, canRedo } = useHistoryStore();

  const notebook = notebooks.find((nb) => nb.id === notebookId);
  const pages = useMemo(
    () => pagesByNotebook[notebookId] ?? [],
    [pagesByNotebook, notebookId],
  );

  const [loadingPages, setLoadingPages] = useState(true);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editingNbTitle, setEditingNbTitle] = useState(false);
  const [nbTitleDraft, setNbTitleDraft] = useState('');
  const [clearPageModalOpen, setClearPageModalOpen] = useState(false);

  // Active page ink, shapes, images, and TipTap text blocks backed by Dexie
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const pdfDocCacheRef = useRef<Map<string, PdfDocumentProxy>>(new Map());
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [shapes, setShapes] = useState<ShapeObject[]>([]);
  const [images, setImages] = useState<ImageObject[]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [importImagesOpen, setImportImagesOpen] = useState(false);
  const [exportImagesOpen, setExportImagesOpen] = useState(false);
  const [exportDefaultScope, setExportDefaultScope] = useState<
    ExportScope | undefined
  >(undefined);
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [markupModalOpen, setMarkupModalOpen] = useState(false);
  const [markupTargetImage, setMarkupTargetImage] =
    useState<ImageObject | null>(null);
  const [imageOcrOpen, setImageOcrOpen] = useState(false);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [pdfAnnotations, setPdfAnnotations] = useState<PdfAnnotation[]>([]);
  const [pdfProgress, setPdfProgress] = useState<PdfProgress | null>(null);
  const [textBlocks, setTextBlocks] = useState<ConvertedTextBlock[]>([]);
  const [activeTextBlockId, setActiveTextBlockId] = useState<string | null>(
    null,
  );
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [loadingInk, setLoadingInk] = useState(false);

  // Live Write-to-Text (Apple Scribble) state & timers
  const [liveRecognizing, setLiveRecognizing] = useState(false);
  const [ocrBannerDismissed, setOcrBannerDismissed] = useState(false);
  const [lastLiveConversion, setLastLiveConversion] = useState<{
    blockId: string;
    preview: string;
  } | null>(null);
  const livePendingRef = useRef<Stroke[]>([]);
  const liveTimerRef = useRef<number | null>(null);
  const liveUndoTimerRef = useRef<number | null>(null);

  // Load notebook pages & Dexie editor prefs on mount
  useEffect(() => {
    void hydrateEditorPrefs();
    let cancelled = false;
    async function init() {
      setLoadingPages(true);
      await markOpened(notebookId);
      const loaded = await loadPages(notebookId);
      if (!cancelled) {
        setActivePageId(loaded[0]?.id ?? null);
        setLoadingPages(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [notebookId, loadPages, markOpened, hydrateEditorPrefs]);

  const activePage =
    pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;
  const currentPageId = activePage?.id ?? null;
  const currentPdfSourceId = activePage?.pdfSourceId ?? null;

  // Hydrate strokes, shapes, images, PDF annotations & textBlocks from Dexie whenever active page changes
  useEffect(() => {
    if (!currentPageId) return;
    let cancelled = false;

    const pid = currentPageId;
    clearSelection();
    async function loadPageCanvas() {
      setLoadingInk(true);
      const [
        loadedStrokes,
        loadedShapes,
        loadedImages,
        loadedTextBlocks,
        loadedPdfAnns,
      ] = await Promise.all([
        db.strokes.where('pageId').equals(pid).sortBy('zIndex'),
        db.shapes.where('pageId').equals(pid).sortBy('zIndex'),
        db.images.where('pageId').equals(pid).sortBy('zIndex'),
        db.textBlocks.where('pageId').equals(pid).sortBy('zIndex'),
        db.pdfAnnotations.where('pageId').equals(pid).toArray(),
      ]);

      let resolvedPdfDoc: PdfDocumentProxy | null = null;
      if (currentPdfSourceId) {
        resolvedPdfDoc = pdfDocCacheRef.current.get(currentPdfSourceId) ?? null;
        if (!resolvedPdfDoc) {
          const source = await db.pdfSources.get(currentPdfSourceId);
          if (source) {
            try {
              resolvedPdfDoc = await loadPdfDocument(source.data);
              pdfDocCacheRef.current.set(currentPdfSourceId, resolvedPdfDoc);
            } catch (err) {
              if (!cancelled) {
                toast({
                  title: 'Could not open PDF source',
                  description:
                    err instanceof Error ? err.message : 'PDF file unreadable.',
                  variant: 'error',
                });
              }
            }
          }
        }
      }

      if (!cancelled) {
        setActiveTextBlockId(null);
        setSelectedImageId(null);
        setStrokes(loadedStrokes);
        setShapes(loadedShapes);
        setImages(loadedImages);
        setTextBlocks(loadedTextBlocks);
        setPdfAnnotations(loadedPdfAnns);
        setPdfDoc(resolvedPdfDoc);
        setLoadingInk(false);
      }
    }
    void loadPageCanvas();
    return () => {
      cancelled = true;
    };
  }, [currentPageId, currentPdfSourceId, clearSelection, toast]);

  const persistStrokes = useCallback(
    async (pageId: string, nextStrokes: Stroke[]) => {
      await db.transaction('rw', db.strokes, db.pages, async () => {
        await db.strokes.where('pageId').equals(pageId).delete();
        if (nextStrokes.length > 0) {
          await db.strokes.bulkPut(nextStrokes);
        }
        await db.pages.update(pageId, { updatedAt: new Date().toISOString() });
      });
      void refreshStorage();
    },
    [refreshStorage],
  );

  const persistShapes = useCallback(
    async (pageId: string, nextShapes: ShapeObject[]) => {
      await db.transaction('rw', db.shapes, db.pages, async () => {
        await db.shapes.where('pageId').equals(pageId).delete();
        if (nextShapes.length > 0) {
          await db.shapes.bulkPut(nextShapes);
        }
        await db.pages.update(pageId, { updatedAt: new Date().toISOString() });
      });
      void refreshStorage();
    },
    [refreshStorage],
  );

  const handleUpdateStrokes = useCallback(
    (nextStrokes: Stroke[], shouldPersist = true) => {
      setStrokes(nextStrokes);
      if (shouldPersist && activePage) {
        void persistStrokes(activePage.id, nextStrokes);
      }
    },
    [activePage, persistStrokes],
  );

  const handleUpdateShapes = useCallback(
    (nextShapes: ShapeObject[], shouldPersist = true) => {
      setShapes(nextShapes);
      if (shouldPersist && activePage) {
        void persistShapes(activePage.id, nextShapes);
      }
    },
    [activePage, persistShapes],
  );

  const handlePushHistory = useCallback(() => {
    if (!activePage) return;
    pushSnapshot(activePage.id, { strokes, shapes, textBlocks });
  }, [activePage, pushSnapshot, strokes, shapes, textBlocks]);

  const handleUndo = useCallback(() => {
    if (!activePage) return;
    const prev = undo(activePage.id, { strokes, shapes, textBlocks });
    if (!prev) return;
    clearSelection();
    setStrokes(prev.strokes);
    setShapes(prev.shapes);
    void persistStrokes(activePage.id, prev.strokes);
    void persistShapes(activePage.id, prev.shapes);
    if (prev.textBlocks) {
      setTextBlocks(prev.textBlocks);
      setActiveTextBlockId(null);
      void db.transaction('rw', db.textBlocks, db.pages, async () => {
        await db.textBlocks.where('pageId').equals(activePage.id).delete();
        if (prev.textBlocks && prev.textBlocks.length > 0) {
          await db.textBlocks.bulkPut(prev.textBlocks);
        }
        await db.pages.update(activePage.id, {
          updatedAt: new Date().toISOString(),
        });
      });
      void refreshStorage();
    }
  }, [
    activePage,
    undo,
    strokes,
    shapes,
    textBlocks,
    clearSelection,
    persistStrokes,
    persistShapes,
    refreshStorage,
  ]);

  const handleRedo = useCallback(() => {
    if (!activePage) return;
    const next = redo(activePage.id, { strokes, shapes, textBlocks });
    if (!next) return;
    clearSelection();
    setStrokes(next.strokes);
    setShapes(next.shapes);
    void persistStrokes(activePage.id, next.strokes);
    void persistShapes(activePage.id, next.shapes);
    if (next.textBlocks) {
      setTextBlocks(next.textBlocks);
      setActiveTextBlockId(null);
      void db.transaction('rw', db.textBlocks, db.pages, async () => {
        await db.textBlocks.where('pageId').equals(activePage.id).delete();
        if (next.textBlocks && next.textBlocks.length > 0) {
          await db.textBlocks.bulkPut(next.textBlocks);
        }
        await db.pages.update(activePage.id, {
          updatedAt: new Date().toISOString(),
        });
      });
      void refreshStorage();
    }
  }, [
    activePage,
    redo,
    strokes,
    shapes,
    textBlocks,
    clearSelection,
    persistStrokes,
    persistShapes,
    refreshStorage,
  ]);

  const handleCopySelection = useCallback(() => {
    const selStrokes = strokes
      .filter((s) => selectedStrokeIds.includes(s.id))
      .map((s) => cloneStroke(s));
    const selShapes = shapes
      .filter((sh) => selectedShapeIds.includes(sh.id))
      .map((sh) => cloneShape(sh));
    if (selStrokes.length === 0 && selShapes.length === 0) return;
    setClipboard({ strokes: selStrokes, shapes: selShapes });
    toast({
      title: 'Selection copied',
      description: `Copied ${selStrokes.length + selShapes.length} item(s).`,
      variant: 'info',
    });
  }, [strokes, shapes, selectedStrokeIds, selectedShapeIds, setClipboard, toast]);

  const handlePasteSelection = useCallback(() => {
    if (!activePage || !clipboard) return;
    handlePushHistory();
    const maxStrokeZ = strokes.reduce((m, s) => Math.max(m, s.zIndex), 0);
    const maxShapeZ = shapes.reduce((m, sh) => Math.max(m, sh.zIndex), 0);
    const pastedStrokes = clipboard.strokes.map((s, idx) => ({
      ...cloneStroke(s, 24, 24, true),
      pageId: activePage.id,
      zIndex: maxStrokeZ + idx + 1,
    }));
    const pastedShapes = clipboard.shapes.map((sh, idx) => ({
      ...cloneShape(sh, 24, 24, true),
      pageId: activePage.id,
      zIndex: maxShapeZ + idx + 1,
    }));
    handleUpdateStrokes([...strokes, ...pastedStrokes], true);
    handleUpdateShapes([...shapes, ...pastedShapes], true);
    setSelection(
      pastedStrokes.map((s) => s.id),
      pastedShapes.map((sh) => sh.id),
    );
    toast({
      title: 'Pasted selection',
      variant: 'success',
    });
  }, [
    activePage,
    clipboard,
    strokes,
    shapes,
    handlePushHistory,
    handleUpdateStrokes,
    handleUpdateShapes,
    setSelection,
    toast,
  ]);

  const handleDeleteSelection = useCallback(() => {
    if (selectedStrokeIds.length === 0 && selectedShapeIds.length === 0) return;
    handlePushHistory();
    const strokeSet = new Set(selectedStrokeIds);
    const shapeSet = new Set(selectedShapeIds);
    const nextStrokes = strokes.filter((s) => !strokeSet.has(s.id));
    const nextShapes = shapes.filter((sh) => !shapeSet.has(sh.id));
    clearSelection();
    handleUpdateStrokes(nextStrokes, true);
    handleUpdateShapes(nextShapes, true);
  }, [
    selectedStrokeIds,
    selectedShapeIds,
    strokes,
    shapes,
    handlePushHistory,
    clearSelection,
    handleUpdateStrokes,
    handleUpdateShapes,
  ]);

  const handleAddQuickShape = useCallback(() => {
    if (!activePage) return;
    handlePushHistory();
    const now = new Date().toISOString();
    const offset = (shapes.length % 5) * 28;
    const newShape: ShapeObject = {
      id: generateId(),
      pageId: activePage.id,
      shapeType: 'rounded-rect',
      x: 120 + offset,
      y: 120 + offset,
      width: 150,
      height: 100,
      rotation: 0,
      strokeColor: '#4f46e5',
      strokeWidth: 2,
      strokeStyle: 'solid',
      fillColor: 'rgba(79, 70, 229, 0.14)',
      opacity: 1,
      zIndex: shapes.reduce((m, sh) => Math.max(m, sh.zIndex), 0) + 1,
      createdAt: now,
      updatedAt: now,
    };
    handleUpdateShapes([...shapes, newShape], true);
    toast({
      title: 'Shape inserted',
      description: 'Use Object Eraser or Lasso to edit or remove it.',
      variant: 'info',
    });
  }, [activePage, shapes, handlePushHistory, handleUpdateShapes, toast]);

  const persistTextBlocks = useCallback(
    async (pageId: string, nextBlocks: ConvertedTextBlock[]) => {
      await db.transaction('rw', db.textBlocks, db.pages, async () => {
        await db.textBlocks.where('pageId').equals(pageId).delete();
        if (nextBlocks.length > 0) {
          await db.textBlocks.bulkPut(nextBlocks);
        }
        await db.pages.update(pageId, { updatedAt: new Date().toISOString() });
      });
      void refreshStorage();
    },
    [refreshStorage],
  );

  const handleAddTextBlock = useCallback(() => {
    if (!activePage) return;
    const now = new Date().toISOString();
    const offset = (textBlocks.length % 5) * 28;
    const newBlock: ConvertedTextBlock = {
      id: generateId(),
      pageId: activePage.id,
      text: '',
      htmlContent: '<p>Start typing…</p>',
      language: 'en',
      x: 90 + offset,
      y: 90 + offset,
      width: 340,
      height: 120,
      fontSize: 16,
      fontFamily: 'system-sans',
      fontWeight: 400,
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
      backgroundColor: 'transparent',
      lineHeight: 1.5,
      rotation: 0,
      align: 'left',
      sourceStrokeIds: [],
      linkedStrokeIds: [],
      displayMode: 'converted',
      confidence: 1,
      isEdited: true,
      zIndex: textBlocks.reduce((m, b) => Math.max(m, b.zIndex), 0) + 1,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...textBlocks, newBlock];
    setTextBlocks(next);
    setActiveTextBlockId(newBlock.id);
    void persistTextBlocks(activePage.id, next);
  }, [activePage, textBlocks, theme, persistTextBlocks]);

  const handleUpdateTextBlock = useCallback(
    (updated: ConvertedTextBlock, shouldPersist = true) => {
      setTextBlocks((prev) => {
        const next = prev.map((b) => (b.id === updated.id ? updated : b));
        if (shouldPersist && activePage) {
          void persistTextBlocks(activePage.id, next);
        }
        return next;
      });
    },
    [activePage, persistTextBlocks],
  );

  const handleUpdateTextBlocks = useCallback(
    (nextBlocks: ConvertedTextBlock[], shouldPersist = true) => {
      setTextBlocks(nextBlocks);
      if (shouldPersist && activePage) {
        void persistTextBlocks(activePage.id, nextBlocks);
      }
    },
    [activePage, persistTextBlocks],
  );

  const handleDeleteTextBlock = useCallback(
    (id: string, removeLinkedStrokes = true) => {
      const target = textBlocks.find((b) => b.id === id);
      if (!target) return;

      handlePushHistory();

      const nextBlocks = textBlocks.filter((b) => b.id !== id);
      setTextBlocks(nextBlocks);
      if (activePage) {
        void persistTextBlocks(activePage.id, nextBlocks);
      }

      if (removeLinkedStrokes) {
        const linkedIds = new Set(
          target.linkedStrokeIds ?? target.sourceStrokeIds,
        );
        if (linkedIds.size > 0) {
          const nextStrokes = strokes.filter((s) => !linkedIds.has(s.id));
          if (nextStrokes.length !== strokes.length) {
            handleUpdateStrokes(nextStrokes, true);
          }
        }
      }

      if (activeTextBlockId === id) {
        setActiveTextBlockId(null);
      }
    },
    [
      activePage,
      activeTextBlockId,
      textBlocks,
      strokes,
      handlePushHistory,
      handleUpdateStrokes,
      persistTextBlocks,
    ],
  );

  const handleToggleConvertedBox = useCallback(() => {
    if (activeTextBlockId) {
      setActiveTextBlockId(null);
      return;
    }

    const convertedBlocks = textBlocks.filter(
      (b) => (b.linkedStrokeIds?.length ?? b.sourceStrokeIds.length) > 0,
    );
    const pool = convertedBlocks.length > 0 ? convertedBlocks : textBlocks;
    if (pool.length === 0) {
      toast({
        title: 'No converted text yet',
        description: 'Write in Live Text Mode or convert a selection first.',
        variant: 'info',
      });
      return;
    }

    const latest = [...pool].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    )[0];
    setActiveTextBlockId(latest.id);
  }, [activeTextBlockId, textBlocks, toast]);

  // Close Converted floating box cleanly when tapping outside or pressing Escape
  useEffect(() => {
    if (!activeTextBlockId) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest('[data-converted-box="true"]') ||
        target.closest('[data-live-text-trigger="true"]')
      ) {
        return;
      }
      setActiveTextBlockId(null);
    };

    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveTextBlockId(null);
      }
    };

    window.addEventListener('pointerdown', handleOutsidePointer);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointer);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [activeTextBlockId]);

  const handleApplyConvertedBlock = useCallback(
    (block: ConvertedTextBlock) => {
      if (!activePage) return;
      const next = [...textBlocks, block];
      setTextBlocks(next);
      clearSelection();
      void persistTextBlocks(activePage.id, next);
      toast({
        title: 'Handwriting converted',
        description:
          'Hold the Live Text icon (~0.5s) anytime to edit or switch back to Original Ink.',
        variant: 'success',
      });
    },
    [activePage, textBlocks, clearSelection, persistTextBlocks, toast],
  );

  const persistImages = useCallback(
    async (pageId: string, nextImages: ImageObject[]) => {
      await db.transaction('rw', db.images, db.pages, async () => {
        await db.images.where('pageId').equals(pageId).delete();
        if (nextImages.length > 0) {
          await db.images.bulkPut(nextImages);
        }
        await db.pages.update(pageId, { updatedAt: new Date().toISOString() });
      });
      void refreshStorage();
    },
    [refreshStorage],
  );

  const insertImageDataUrl = useCallback(
    (
      src: string,
      mimeType: string,
      natWidth: number,
      natHeight: number,
      x?: number,
      y?: number,
      alt?: string,
    ) => {
      if (!activePage) return;
      const maxInitialW = 360;
      const scale = natWidth > maxInitialW ? maxInitialW / natWidth : 1;
      const width = Math.max(80, Math.round(natWidth * scale));
      const height = Math.max(60, Math.round(natHeight * scale));
      const now = new Date().toISOString();

      setImages((prev) => {
        const offset = (prev.length % 5) * 24;
        const maxZ = prev.reduce((m, img) => Math.max(m, img.zIndex), 0);
        const created: ImageObject = {
          id: generateId(),
          pageId: activePage.id,
          src,
          mimeType,
          x: x ?? 100 + offset,
          y: y ?? 100 + offset,
          width,
          height,
          naturalWidth: natWidth,
          naturalHeight: natHeight,
          rotation: 0,
          opacity: 1,
          flipX: false,
          flipY: false,
          borderColor: '#0f172a',
          borderWidth: 0,
          alt,
          zIndex: maxZ + 1,
          createdAt: now,
          updatedAt: now,
        };
        const next = [...prev, created];
        void persistImages(activePage.id, next);
        setSelectedImageId(created.id);
        setTool('image');
        return next;
      });
    },
    [activePage, persistImages, setTool],
  );

  const handleImportImageFiles = useCallback(
    async (files: File[], worldX?: number, worldY?: number) => {
      let insertedCount = 0;
      const errors: string[] = [];

      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const validationError = validateImageFile(file);
        if (validationError) {
          errors.push(validationError);
          continue;
        }
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const img = await loadHtmlImage(dataUrl);
          insertImageDataUrl(
            dataUrl,
            file.type || 'image/png',
            img.naturalWidth || 400,
            img.naturalHeight || 300,
            worldX !== undefined ? worldX + idx * 24 : undefined,
            worldY !== undefined ? worldY + idx * 24 : undefined,
            file.name,
          );
          insertedCount++;
        } catch (err) {
          errors.push(
            err instanceof Error ? err.message : `Failed to load ${file.name}.`,
          );
        }
      }

      if (insertedCount > 0) {
        toast({
          title: `Inserted ${insertedCount} ${insertedCount === 1 ? 'image' : 'images'}`,
          description:
            'Switch to Pen or Text anytime to annotate right over them.',
          variant: 'success',
        });
      }
      if (errors.length > 0) {
        toast({
          title: 'Some images were skipped',
          description: errors[0],
          variant: 'warning',
        });
      }
    },
    [insertImageDataUrl, toast],
  );

  const handleModalImportImages = useCallback(
    async (
      files: File[],
      target: ImageImportTarget,
      customNotebookTitle?: string,
    ) => {
      if (target === 'current-page') {
        await handleImportImageFiles(files);
        return;
      }

      if (target === 'new-page') {
        const newPage = await addPage(notebookId, 'blank');
        const createdImages: ImageObject[] = [];
        const now = new Date().toISOString();

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const dataUrl = await readFileAsDataUrl(file);
          const img = await loadHtmlImage(dataUrl);
          const maxW = Math.min(620, newPage.width - 80);
          const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
          createdImages.push({
            id: generateId(),
            pageId: newPage.id,
            src: dataUrl,
            mimeType: file.type || 'image/png',
            x: 40 + i * 24,
            y: 40 + i * 24,
            width: Math.max(80, Math.round(img.naturalWidth * scale)),
            height: Math.max(60, Math.round(img.naturalHeight * scale)),
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            rotation: 0,
            opacity: 1,
            flipX: false,
            flipY: false,
            borderColor: '#0f172a',
            borderWidth: 0,
            alt: file.name,
            zIndex: i + 1,
            createdAt: now,
            updatedAt: now,
          });
        }

        await persistImages(newPage.id, createdImages);
        setActivePageId(newPage.id);
        toast({
          title: 'Created page from image(s)',
          description: `Added ${createdImages.length} image(s) to “${newPage.title}”.`,
          variant: 'success',
        });
        return;
      }

      // New Notebook with imported image(s) on Page 1
      const title =
        customNotebookTitle?.trim() ||
        files[0].name.replace(/\.[^.]+$/, '') ||
        'Image Notebook';
      const newNb = await createNotebook({
        title,
        defaultTemplate: 'blank',
        coverColor: '#0284c7',
        coverPattern: 'minimal',
      });
      const nbPages = await loadPages(newNb.id);
      const firstPage = nbPages[0];
      if (firstPage) {
        const createdImages: ImageObject[] = [];
        const now = new Date().toISOString();
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const dataUrl = await readFileAsDataUrl(file);
          const img = await loadHtmlImage(dataUrl);
          const maxW = Math.min(620, firstPage.width - 80);
          const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
          createdImages.push({
            id: generateId(),
            pageId: firstPage.id,
            src: dataUrl,
            mimeType: file.type || 'image/png',
            x: 40 + i * 24,
            y: 40 + i * 24,
            width: Math.max(80, Math.round(img.naturalWidth * scale)),
            height: Math.max(60, Math.round(img.naturalHeight * scale)),
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            rotation: 0,
            opacity: 1,
            flipX: false,
            flipY: false,
            borderColor: '#0f172a',
            borderWidth: 0,
            alt: file.name,
            zIndex: i + 1,
            createdAt: now,
            updatedAt: now,
          });
        }
        await persistImages(firstPage.id, createdImages);
      }
      window.history.pushState(null, '', `#/editor/${encodeURIComponent(newNb.id)}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      toast({
        title: 'Created notebook from image(s)',
        description: `Opened “${newNb.title}”.`,
        variant: 'success',
      });
    },
    [
      handleImportImageFiles,
      addPage,
      notebookId,
      persistImages,
      createNotebook,
      loadPages,
      toast,
    ],
  );

  const handleUpdateImage = useCallback(
    (updated: ImageObject, shouldPersist = true) => {
      setImages((prev) => {
        const next = prev.map((img) => (img.id === updated.id ? updated : img));
        if (shouldPersist && activePage) {
          void persistImages(activePage.id, next);
        }
        return next;
      });
    },
    [activePage, persistImages],
  );

  const handleUpdateSelectedImage = useCallback(
    (patch: Partial<ImageObject>) => {
      if (!selectedImageId || !activePage) return;
      const now = new Date().toISOString();
      setImages((prev) => {
        const next = prev.map((img) =>
          img.id === selectedImageId ? { ...img, ...patch, updatedAt: now } : img,
        );
        void persistImages(activePage.id, next);
        return next;
      });
    },
    [selectedImageId, activePage, persistImages],
  );

  const handleDuplicateSelectedImage = useCallback(() => {
    if (!selectedImageId || !activePage) return;
    const source = images.find((img) => img.id === selectedImageId);
    if (!source) return;
    const now = new Date().toISOString();
    const maxZ = images.reduce((m, img) => Math.max(m, img.zIndex), 0);
    const copy: ImageObject = {
      ...source,
      id: generateId(),
      x: source.x + 28,
      y: source.y + 28,
      zIndex: maxZ + 1,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...images, copy];
    setImages(next);
    setSelectedImageId(copy.id);
    void persistImages(activePage.id, next);
  }, [selectedImageId, activePage, images, persistImages]);

  const handleDeleteSelectedImage = useCallback(() => {
    if (!selectedImageId || !activePage) return;
    const next = images.filter((img) => img.id !== selectedImageId);
    setImages(next);
    setSelectedImageId(null);
    void persistImages(activePage.id, next);
  }, [selectedImageId, activePage, images, persistImages]);

  const handleReorderSelectedImage = useCallback(
    (direction: 'front' | 'forward' | 'backward' | 'back') => {
      if (!selectedImageId || !activePage || images.length < 2) return;
      const sorted = [...images].sort((a, b) => a.zIndex - b.zIndex);
      const idx = sorted.findIndex((img) => img.id === selectedImageId);
      if (idx === -1) return;

      const [item] = sorted.splice(idx, 1);
      if (direction === 'front') sorted.push(item);
      else if (direction === 'back') sorted.unshift(item);
      else if (direction === 'forward') sorted.splice(Math.min(sorted.length, idx + 1), 0, item);
      else sorted.splice(Math.max(0, idx - 1), 0, item);

      const reindexed = sorted.map((img, i) => ({ ...img, zIndex: i + 1 }));
      setImages(reindexed);
      void persistImages(activePage.id, reindexed);
    },
    [selectedImageId, activePage, images, persistImages],
  );

  const handleInsertImageOcrText = useCallback(
    (text: string, lang: 'en' | 'ta') => {
      if (!activePage || !text.trim()) return;
      const now = new Date().toISOString();
      const hasTamil = containsTamilCharacters(text) || lang === 'ta';
      const safeHtml = text
        .split('\n')
        .map(
          (line) =>
            `<p>${line
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;') || '<br/>'}</p>`,
        )
        .join('');
      const newBlock: ConvertedTextBlock = {
        id: generateId(),
        pageId: activePage.id,
        text,
        htmlContent: safeHtml,
        language: hasTamil ? 'ta' : 'en',
        x: 110,
        y: 110,
        width: 380,
        height: 140,
        fontSize: 16,
        fontFamily: hasTamil ? 'noto-sans-tamil' : 'system-sans',
        fontWeight: 400,
        color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
        backgroundColor: 'rgba(255,255,255,0.85)',
        lineHeight: 1.5,
        rotation: 0,
        align: 'left',
        sourceStrokeIds: [],
        linkedStrokeIds: [],
        displayMode: 'converted',
        confidence: 0.9,
        isEdited: true,
        zIndex: textBlocks.reduce((m, b) => Math.max(m, b.zIndex), 0) + 1,
        createdAt: now,
        updatedAt: now,
      };
      const next = [...textBlocks, newBlock];
      setTextBlocks(next);
      setActiveTextBlockId(newBlock.id);
      void persistTextBlocks(activePage.id, next);
      toast({
        title: 'OCR text inserted',
        description: 'Added as an editable TipTap text block on this page.',
        variant: 'success',
      });
    },
    [activePage, textBlocks, theme, persistTextBlocks, toast],
  );

  const handleAddPdfAnnotation = useCallback(
    async (ann: PdfAnnotation) => {
      await db.pdfAnnotations.put(ann);
      setPdfAnnotations((prev) => [...prev, ann]);
    },
    [],
  );

  const handleUpdatePdfAnnotation = useCallback(
    async (ann: PdfAnnotation) => {
      await db.pdfAnnotations.put(ann);
      setPdfAnnotations((prev) =>
        prev.map((item) => (item.id === ann.id ? ann : item)),
      );
    },
    [],
  );

  const handleDeletePdfAnnotation = useCallback(async (id: string) => {
    await db.pdfAnnotations.delete(id);
    setPdfAnnotations((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleImportPdfIntoNotebook = useCallback(
    async (file: File) => {
      try {
        setPdfProgress({
          stage: 'reading',
          current: 0,
          total: 100,
          message: `Reading “${file.name}”…`,
        });
        const imported = await importPdfFile(file, {
          existingNotebookId: notebookId,
          onProgress: setPdfProgress,
        });
        await loadPages(notebookId);
        void refreshStorage();
        if (imported.pages[0]) {
          setActivePageId(imported.pages[0].id);
        }
        toast({
          title: 'PDF pages imported',
          description: `Added ${imported.pages.length} page(s) to this notebook.`,
          variant: 'success',
        });
      } catch (err) {
        toast({
          title: 'PDF import failed',
          description:
            err instanceof Error ? err.message : 'Unable to import PDF.',
          variant: 'error',
        });
      } finally {
        setPdfProgress(null);
      }
    },
    [notebookId, loadPages, refreshStorage, toast],
  );

  const handleExportPdf = useCallback(async () => {
    if (!notebook || pages.length === 0) return;
    try {
      setPdfProgress({
        stage: 'exporting',
        current: 0,
        total: pages.length,
        message: 'Preparing annotated PDF…',
      });
      const bytes = await exportAnnotatedPdf(notebook, pages, setPdfProgress);
      downloadBytesAsFile(bytes, `${notebook.title}-annotated.pdf`);
      toast({
        title: 'PDF exported',
        description: `Saved “${notebook.title}-annotated.pdf”.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Export failed',
        description:
          err instanceof Error ? err.message : 'Unable to export PDF.',
        variant: 'error',
      });
    } finally {
      setPdfProgress(null);
    }
  }, [notebook, pages, toast]);

  const flushLiveTextGroup = useCallback(
    async (groupToConvert: Stroke[]) => {
      if (!activePage || groupToConvert.length === 0) return;
      if (!isOCRConfigured()) {
        // Do not fake recognition or silently drop strokes
        return;
      }

      const rendered = renderStrokesToPngDataUrl(groupToConvert, {
        padding: 20,
        scale: 2,
        highContrast: true,
      });
      if (!rendered) return;

      setLiveRecognizing(true);
      const result = await recognizeHandwriting({
        requestId: generateId(),
        pageId: activePage.id,
        imageBase64: rendered.base64,
        mimeType: 'image/png',
        language: liveTextLanguage,
        mode: 'handwriting',
        strokeIds: groupToConvert.map((s) => s.id),
      });
      setLiveRecognizing(false);

      if (result.error) {
        toast({
          title: 'Live Text OCR issue',
          description: result.error,
          variant: 'warning',
        });
        return;
      }

      const recognized = result.fullText.trim();
      if (!recognized) return;

      const hasTamil =
        containsTamilCharacters(recognized) || liveTextLanguage === 'ta';
      const hasLatin = /[A-Za-z]/.test(recognized);
      const detectedLang: 'en' | 'ta' | 'mixed' = hasTamil
        ? hasLatin
          ? 'mixed'
          : 'ta'
        : 'en';
      const aligned = computeAlignedConvertedBox({
        strokes: groupToConvert,
        text: recognized,
        language: detectedLang,
        template: activePage.template,
        pageHeight: activePage.height,
        templateConfig: activePage.templateConfig,
      });

      const fontFamily =
        hasTamil && liveTextFont === 'system-sans'
          ? 'noto-sans-tamil'
          : liveTextFont;
      const cssFamily = getFontCssFamily(fontFamily);
      const linkedIds = groupToConvert.map((s) => s.id);
      const now = new Date().toISOString();
      const safeHtml = recognized
        .split('\n')
        .map(
          (line) =>
            `<p>${line
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;') || '<br/>'}</p>`,
        )
        .join('');

      const newBlock: ConvertedTextBlock = {
        id: generateId(),
        pageId: activePage.id,
        text: recognized,
        htmlContent: `<div style="font-family: ${cssFamily};">${safeHtml}</div>`,
        language: detectedLang,
        x: aligned.x,
        y: aligned.y,
        width: aligned.width,
        height: aligned.height,
        fontSize: aligned.fontSize,
        fontFamily,
        fontWeight: 500,
        color: penConfig.color || (theme === 'dark' ? '#f1f5f9' : '#0f172a'),
        backgroundColor: 'transparent',
        lineHeight: aligned.lineHeight,
        rotation: 0,
        align: 'left',
        sourceStrokeIds: linkedIds,
        linkedStrokeIds: linkedIds,
        displayMode: 'converted',
        confidence: 0.9,
        isEdited: false,
        zIndex: Date.now(),
        createdAt: now,
        updatedAt: now,
      };

      setTextBlocks((prev) => {
        const next = [...prev, newBlock];
        void persistTextBlocks(activePage.id, next);
        return next;
      });

      setLastLiveConversion({
        blockId: newBlock.id,
        preview: recognized.slice(0, 32),
      });
      if (liveUndoTimerRef.current) {
        window.clearTimeout(liveUndoTimerRef.current);
      }
      liveUndoTimerRef.current = window.setTimeout(() => {
        setLastLiveConversion(null);
      }, 3000);
    },
    [
      activePage,
      liveTextLanguage,
      liveTextFont,
      penConfig.color,
      theme,
      persistTextBlocks,
      toast,
    ],
  );

  // Triggered when starting a new stroke: detects jump to next line or far horizontal space
  const handleLiveStrokeStarted = useCallback(
    (worldPt: { x: number; y: number }) => {
      if (!liveTextMode) return;
      if (liveTimerRef.current) {
        window.clearTimeout(liveTimerRef.current);
        liveTimerRef.current = null;
      }

      const pending = livePendingRef.current;
      if (pending.length === 0) return;

      let minY = Infinity;
      let maxY = -Infinity;
      let maxX = -Infinity;
      for (const s of pending) {
        minY = Math.min(minY, s.bbox.minY);
        maxY = Math.max(maxY, s.bbox.maxY);
        maxX = Math.max(maxX, s.bbox.maxX);
      }
      const centerY = (minY + maxY) / 2;
      const lineJump = Math.abs(worldPt.y - centerY) > Math.max(40, (maxY - minY) * 1.15);
      const spaceJump = worldPt.x - maxX > 120;

      if (lineJump || spaceJump) {
        const toFlush = [...pending];
        livePendingRef.current = [];
        void flushLiveTextGroup(toFlush);
      }
    },
    [liveTextMode, flushLiveTextGroup],
  );

  // Triggered when finishing a stroke: schedules ~1.2s pause conversion
  const handleLiveStrokeCommitted = useCallback(
    (stroke: Stroke) => {
      if (!liveTextMode || stroke.tool !== 'pen') return;
      livePendingRef.current = [...livePendingRef.current, stroke];

      if (liveTimerRef.current) {
        window.clearTimeout(liveTimerRef.current);
      }
      liveTimerRef.current = window.setTimeout(() => {
        const toFlush = [...livePendingRef.current];
        livePendingRef.current = [];
        liveTimerRef.current = null;
        void flushLiveTextGroup(toFlush);
      }, 1200);
    },
    [liveTextMode, flushLiveTextGroup],
  );

  const handleRevertLastLiveConversion = useCallback(() => {
    if (!lastLiveConversion) return;
    if (liveUndoTimerRef.current) {
      window.clearTimeout(liveUndoTimerRef.current);
      liveUndoTimerRef.current = null;
    }
    handleDeleteTextBlock(lastLiveConversion.blockId, false);
    setLastLiveConversion(null);
    toast({
      title: 'Restored original handwriting',
      variant: 'info',
    });
  }, [lastLiveConversion, handleDeleteTextBlock, toast]);

  useEffect(() => {
    return () => {
      if (liveTimerRef.current) window.clearTimeout(liveTimerRef.current);
      if (liveUndoTimerRef.current) window.clearTimeout(liveUndoTimerRef.current);
    };
  }, []);

  const handleConfirmClearPage = useCallback(() => {
    if (!activePage) return;
    handlePushHistory();
    clearSelection();
    setActiveTextBlockId(null);
    setSelectedImageId(null);
    handleUpdateStrokes([], true);
    handleUpdateShapes([], true);
    setImages([]);
    void persistImages(activePage.id, []);
    setTextBlocks([]);
    void persistTextBlocks(activePage.id, []);
    setClearPageModalOpen(false);
    toast({
      title: 'Page cleared',
      description: 'Use Undo (Ctrl/Cmd+Z) to restore ink if needed.',
      variant: 'warning',
    });
  }, [
    activePage,
    handlePushHistory,
    clearSelection,
    handleUpdateStrokes,
    handleUpdateShapes,
    persistImages,
    persistTextBlocks,
    toast,
  ]);

  // Global editor keyboard shortcuts
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target.isContentEditable ||
        Boolean(target.closest('[contenteditable="true"]'))
      );
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;

      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'c') {
        if (selectedStrokeIds.length > 0 || selectedShapeIds.length > 0) {
          event.preventDefault();
          handleCopySelection();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'v') {
        if (clipboard) {
          event.preventDefault();
          handlePasteSelection();
        }
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedStrokeIds.length > 0 || selectedShapeIds.length > 0) {
          event.preventDefault();
          handleDeleteSelection();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);

    // Support pasting copied images from OS clipboard directly onto the active page
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target)) return;
      const items = Array.from(event.clipboardData?.items ?? []);
      const imageFiles: File[] = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        event.preventDefault();
        void handleImportImageFiles(imageFiles);
      }
    };
    window.addEventListener('paste', onPaste);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    handleUndo,
    handleRedo,
    handleCopySelection,
    handlePasteSelection,
    handleDeleteSelection,
    handleImportImageFiles,
    selectedStrokeIds.length,
    selectedShapeIds.length,
    clipboard,
  ]);

  if (!notebook) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg p-6">
        <EmptyState
          icon={<PenTool className="h-6 w-6" />}
          title="Notebook not found"
          description="It may have been permanently deleted from local storage."
          actionLabel="Back to Library"
          onAction={onBack}
        />
      </div>
    );
  }

  const handleAddPage = async (template?: PaperTemplate) => {
    const created = await addPage(notebookId, template);
    setActivePageId(created.id);
    toast({
      title: 'Page added',
      description: `Created “${created.title}”.`,
      variant: 'success',
    });
  };

  const handleDuplicatePage = async (pageId: string) => {
    const copy = await duplicatePage(notebookId, pageId);
    if (copy) {
      setActivePageId(copy.id);
      toast({
        title: 'Page duplicated',
        description: `Created “${copy.title}”.`,
        variant: 'success',
      });
    }
  };

  const handleDeletePage = async (pageId: string) => {
    const target = pages.find((p) => p.id === pageId);
    const ok = await deletePage(notebookId, pageId);
    if (!ok) {
      toast({
        title: 'Cannot delete last page',
        description: 'A notebook must keep at least one page.',
        variant: 'warning',
      });
      return;
    }
    if (activePageId === pageId) {
      const fallback = pages.find((p) => p.id !== pageId);
      setActivePageId(fallback?.id ?? null);
    }
    toast({
      title: 'Page deleted',
      description: target ? `Removed “${target.title}”.` : undefined,
      variant: 'info',
    });
  };

  const commitNbTitle = async () => {
    if (nbTitleDraft.trim() && nbTitleDraft.trim() !== notebook.title) {
      await renameNotebook(notebook.id, nbTitleDraft.trim());
    }
    setEditingNbTitle(false);
  };

  const selectionCount = selectedStrokeIds.length + selectedShapeIds.length;
  const hasSelection = selectionCount > 0;
  const hasSelectedStrokes = selectedStrokeIds.length > 0;
  const selectedStrokesForOCR = strokes.filter((s) =>
    selectedStrokeIds.includes(s.id),
  );
  const selectedImage =
    images.find((img) => img.id === selectedImageId) ?? null;
  const hasClipboard = Boolean(
    clipboard && (clipboard.strokes.length > 0 || clipboard.shapes.length > 0),
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-bg text-fg">
      {/* Workspace Top Bar (safe-area aware for notched iPad/iPhone standalone mode) */}
      <header className="safe-pt flex min-h-13 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Library</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            title={sidebarOpen ? 'Hide pages' : 'Show pages'}
            aria-label={
              sidebarOpen ? 'Hide page thumbnails' : 'Show page thumbnails'
            }
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>

          <span
            style={{ backgroundColor: notebook.coverColor }}
            className="h-5 w-1.5 shrink-0 rounded-full"
          />

          {editingNbTitle ? (
            <div className="flex items-center gap-1">
              <input
                autoFocus
                value={nbTitleDraft}
                onChange={(e) => setNbTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void commitNbTitle();
                  if (e.key === 'Escape') setEditingNbTitle(false);
                }}
                onBlur={() => void commitNbTitle()}
                className="h-7 rounded-md border border-accent bg-bg px-2 text-sm font-semibold text-fg focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void commitNbTitle()}
                className="cursor-pointer rounded p-1 text-emerald-600"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNbTitleDraft(notebook.title);
                setEditingNbTitle(true);
              }}
              title="Click to rename notebook"
              className="truncate rounded-md px-1.5 py-0.5 text-sm font-semibold text-fg transition hover:bg-surface-muted"
            >
              {notebook.title}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {activePage && (
            <>
              <button
                type="button"
                title={activePage.isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
                onClick={() =>
                  void togglePageBookmark(notebookId, activePage.id)
                }
                className={`hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border transition hover:bg-surface-muted sm:inline-flex ${
                  activePage.isBookmarked ? 'text-amber-500' : 'text-fg-subtle'
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${activePage.isBookmarked ? 'fill-amber-400' : ''}`}
                />
              </button>
              <button
                type="button"
                title="Open 16-Template Gallery & Page Setup"
                onClick={() => setTemplateModalOpen(true)}
                className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted sm:inline-flex"
              >
                <LayoutTemplate className="h-3.5 w-3.5 text-accent" />
                <span>Templates</span>
              </button>
              <select
                value={activePage.template}
                onChange={(e) =>
                  void updatePageTemplate(
                    notebookId,
                    activePage.id,
                    e.target.value as PaperTemplate,
                  )
                }
                aria-label="Change page template"
                className="hidden h-8 cursor-pointer rounded-lg border border-border bg-bg px-2 text-xs font-medium text-fg sm:block"
              >
                {TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            title="Import PDF pages into this notebook"
            className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-muted md:inline-flex"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setExportDefaultScope(undefined);
              setExportImagesOpen(true);
            }}
            title="Export images or pages (PNG / JPG / WEBP / ZIP)"
            className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-muted lg:inline-flex"
          >
            <FileImage className="h-3.5 w-3.5 text-accent" />
            <span>Export Image</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportPdf()}
            title="Export annotated PDF (lossless pdf-lib)"
            className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg transition hover:bg-surface-muted sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5 text-accent" />
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            onClick={() => void handleAddPage()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add Page</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition hover:bg-surface-muted hover:text-fg"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4 text-accent" />
            ) : (
              <Sun className="h-4 w-4 text-amber-400" />
            )}
          </button>
        </div>
      </header>

      {/* Hidden PDF file picker */}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportPdfIntoNotebook(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Hidden multiple-image file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) handleImportImageFiles(files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Contextual Pen / Eraser / Lasso / Image Property Bar */}
      <PropertyBar
        hasSelection={hasSelection}
        hasSelectedStrokes={hasSelectedStrokes}
        selectionCount={selectionCount}
        hasClipboard={hasClipboard}
        selectedImage={selectedImage}
        onCopySelection={handleCopySelection}
        onPasteSelection={handlePasteSelection}
        onDeleteSelection={handleDeleteSelection}
        onConvertHandwriting={() => setConvertModalOpen(true)}
        onRequestClearPage={() => setClearPageModalOpen(true)}
        onTriggerImageUpload={() => setImportImagesOpen(true)}
        onOpenCamera={() => setCameraModalOpen(true)}
        onOpenImageOcr={() => setImageOcrOpen(true)}
        onOpenCropImage={() => setCropModalOpen(true)}
        onOpenMarkupImage={() => {
          if (selectedImage) {
            setMarkupTargetImage(selectedImage);
            setMarkupModalOpen(true);
          }
        }}
        onOpenExportImages={(scope) => {
          setExportDefaultScope(scope);
          setExportImagesOpen(true);
        }}
        onOpenSignature={() => setSignatureModalOpen(true)}
        onToggleConvertedBox={handleToggleConvertedBox}
        onUpdateSelectedImage={handleUpdateSelectedImage}
        onDuplicateSelectedImage={handleDuplicateSelectedImage}
        onDeleteSelectedImage={handleDeleteSelectedImage}
        onReorderSelectedImage={handleReorderSelectedImage}
      />

      {/* One-time Live Text API Key Setup Banner (never fails silently or fakes text) */}
      {liveTextMode && !isOCRConfigured() && !ocrBannerDismissed && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-fg">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              <strong>Live Text Mode needs an OCR key:</strong> add{' '}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px]">
                VITE_GEMINI_API_KEY
              </code>{' '}
              to <code className="font-mono text-[11px]">.env</code> for automatic
              English &amp; Tamil conversion. Your ink still saves normally.
            </span>
          </div>
          <button
            type="button"
            aria-label="Dismiss banner"
            onClick={() => setOcrBannerDismissed(true)}
            className="cursor-pointer rounded p-1 text-fg-subtle hover:bg-surface-muted hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1">
        {sidebarOpen && (
          <div className="hidden sm:block">
            <PageThumbnails
              pages={pages}
              activePageId={activePage?.id ?? null}
              onSelectPage={setActivePageId}
              onAddPage={(tpl) => void handleAddPage(tpl)}
              onDuplicatePage={(id) => void handleDuplicatePage(id)}
              onRenamePage={(id, title) =>
                void renamePage(notebookId, id, title)
              }
              onToggleBookmark={(id) =>
                void togglePageBookmark(notebookId, id)
              }
              onReorderPages={(ids) => void reorderPages(notebookId, ids)}
              onDeletePage={(id) => void handleDeletePage(id)}
            />
          </div>
        )}

        {/* Multi-layer Canvas Viewport */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {loadingPages || loadingInk || !activePage ? (
            <div className="flex h-full items-center justify-center p-8">
              <div className="w-full max-w-2xl space-y-4">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-[560px] w-full rounded-2xl" />
              </div>
            </div>
          ) : (
            <CanvasStage
              pageId={activePage.id}
              pageIndex={Math.max(
                0,
                pages.findIndex((p) => p.id === activePage.id),
              )}
              pageCount={pages.length}
              pageWidth={activePage.width}
              pageHeight={activePage.height}
              template={activePage.template}
              templateColor={activePage.backgroundColor}
              templateConfig={activePage.templateConfig}
              isDarkTheme={theme === 'dark'}
              pdfDoc={activePage.pdfPageNumber ? pdfDoc : null}
              pdfPageNumber={activePage.pdfPageNumber}
              pdfAnnotations={pdfAnnotations}
              onAddPdfAnnotation={(ann) => void handleAddPdfAnnotation(ann)}
              onUpdatePdfAnnotation={(ann) =>
                void handleUpdatePdfAnnotation(ann)
              }
              onDeletePdfAnnotation={(id) =>
                void handleDeletePdfAnnotation(id)
              }
              onPrevPage={() => {
                const idx = pages.findIndex((p) => p.id === activePage.id);
                if (idx > 0) setActivePageId(pages[idx - 1].id);
              }}
              onNextPage={() => {
                const idx = pages.findIndex((p) => p.id === activePage.id);
                if (idx >= 0 && idx < pages.length - 1) {
                  setActivePageId(pages[idx + 1].id);
                }
              }}
              strokes={strokes}
              shapes={shapes}
              images={images}
              selectedImageId={selectedImageId}
              onSelectImage={setSelectedImageId}
              onUpdateImage={handleUpdateImage}
              onOpenMarkupImage={(img) => {
                setMarkupTargetImage(img);
                setMarkupModalOpen(true);
              }}
              onExportImage={(img) => {
                setSelectedImageId(img.id);
                setExportDefaultScope('selected-image');
                setExportImagesOpen(true);
              }}
              onDuplicateImage={(img) => {
                setSelectedImageId(img.id);
                handleDuplicateSelectedImage();
              }}
              onDeleteImage={(img) => {
                const next = images.filter((item) => item.id !== img.id);
                setImages(next);
                if (selectedImageId === img.id) setSelectedImageId(null);
                void persistImages(activePage.id, next);
              }}
              onDropImageFiles={(files, wx, wy) =>
                void handleImportImageFiles(files, wx, wy)
              }
              textBlocks={textBlocks}
              activeTextBlockId={activeTextBlockId}
              onActivateTextBlock={setActiveTextBlockId}
              onUpdateTextBlock={handleUpdateTextBlock}
              onUpdateTextBlocks={handleUpdateTextBlocks}
              onDeleteTextBlock={handleDeleteTextBlock}
              onPushHistory={handlePushHistory}
              onUpdateStrokes={handleUpdateStrokes}
              onUpdateShapes={handleUpdateShapes}
              onStrokeStarted={handleLiveStrokeStarted}
              onStrokeCommitted={handleLiveStrokeCommitted}
            />
          )}

          {/* Subtle Live Text Conversion Status / 3s Keep Original Chip */}
          {(liveRecognizing || lastLiveConversion) && (
            <div className="pointer-events-none fixed bottom-20 left-1/2 z-40 -translate-x-1/2 px-3">
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-border bg-surface/95 px-4 py-2 text-xs shadow-xl backdrop-blur-md">
                {liveRecognizing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    <span className="font-medium text-fg">
                      Converting handwriting…
                    </span>
                  </>
                ) : (
                  lastLiveConversion && (
                    <>
                      <WandSparkles className="h-3.5 w-3.5 text-accent" />
                      <span className="max-w-[180px] truncate font-medium text-fg">
                        “{lastLiveConversion.preview}”
                      </span>
                      <button
                        type="button"
                        onClick={handleRevertLastLiveConversion}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent hover:opacity-90"
                      >
                        <Undo2 className="h-3 w-3" />
                        Keep Original
                      </button>
                    </>
                  )
                )}
              </div>
            </div>
          )}

          {/* Floating Tool Dock */}
          <ToolDock
            canUndo={activePage ? canUndo(activePage.id) : false}
            canRedo={activePage ? canRedo(activePage.id) : false}
            hasSelection={hasSelection}
            hasSelectedStrokes={hasSelectedStrokes}
            hasClipboard={hasClipboard}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCopySelection={handleCopySelection}
            onPasteSelection={handlePasteSelection}
            onDeleteSelection={handleDeleteSelection}
            onRequestClearPage={() => setClearPageModalOpen(true)}
            onAddQuickShape={handleAddQuickShape}
            onAddTextBlock={handleAddTextBlock}
            onOpenImportImages={() => setImportImagesOpen(true)}
            onOpenTemplates={() => setTemplateModalOpen(true)}
            onOpenSignature={() => setSignatureModalOpen(true)}
            onConvertHandwriting={() => setConvertModalOpen(true)}
            onToggleConvertedBox={handleToggleConvertedBox}
          />
        </div>
      </div>

      {/* PDF Import / Export Progress Modal */}
      {pdfProgress && (
        <Modal
          open={Boolean(pdfProgress)}
          onClose={() => undefined}
          title={
            pdfProgress.stage === 'exporting'
              ? 'Exporting Annotated PDF…'
              : 'Importing PDF…'
          }
          size="sm"
        >
          <div className="space-y-3 py-2 text-center">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            <p className="text-sm font-medium text-fg">{pdfProgress.message}</p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full bg-accent transition-all duration-200"
                style={{
                  width: `${Math.round(
                    (pdfProgress.current / Math.max(1, pdfProgress.total)) * 100,
                  )}%`,
                }}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Signature Drawer Modal */}
      <SignatureDrawerModal
        open={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onPlaceSignature={(sig) => {
          insertImageDataUrl(
            sig.dataUrl,
            'image/png',
            sig.width,
            sig.height,
            undefined,
            undefined,
            sig.name,
          );
          toast({
            title: 'Signature placed',
            description: 'Drag, resize, or rotate it anywhere on the page.',
            variant: 'success',
          });
        }}
      />

      {/* Handwriting -> Styled Text Conversion Modal (English / Tamil OCR) */}
      {activePage && (
        <HandwritingConvertModal
          key={convertModalOpen ? `ocr-${selectedStrokeIds.join('-')}` : 'ocr-closed'}
          open={convertModalOpen}
          onClose={() => setConvertModalOpen(false)}
          pageId={activePage.id}
          selectedStrokes={selectedStrokesForOCR}
          template={activePage.template}
          pageHeight={activePage.height}
          templateConfig={activePage.templateConfig}
          onApplyConvertedBlock={handleApplyConvertedBlock}
        />
      )}

      {/* 16-Template Gallery & Page Customizer Modal */}
      {activePage && (
        <TemplateModal
          key={templateModalOpen ? `tpl-${activePage.id}` : 'tpl-closed'}
          open={templateModalOpen}
          onClose={() => setTemplateModalOpen(false)}
          activePage={activePage}
          onApplyToCurrentPage={async (payload) => {
            const now = new Date().toISOString();
            await db.pages.update(activePage.id, {
              template: payload.template,
              backgroundColor: payload.backgroundColor,
              size: payload.size,
              orientation: payload.orientation,
              width: payload.width,
              height: payload.height,
              templateConfig: payload.templateConfig,
              updatedAt: now,
            });
            await loadPages(notebookId);
            toast({
              title: 'Template applied',
              description: `Updated “${activePage.title}” (${payload.template}).`,
              variant: 'success',
            });
          }}
          onSetAsNotebookDefault={async (payload) => {
            const now = new Date().toISOString();
            await db.notebooks.update(notebookId, {
              defaultTemplate: payload.template,
              defaultPageSize: payload.size,
              defaultOrientation: payload.orientation,
              defaultTemplateConfig: payload.templateConfig,
              updatedAt: now,
            });
            toast({
              title: 'Default template saved',
              description: 'New pages in this notebook will use this style.',
              variant: 'success',
            });
          }}
        />
      )}

      {/* Multi-source Image Import Modal */}
      <ImageImportModal
        open={importImagesOpen}
        onClose={() => setImportImagesOpen(false)}
        allowCurrentPage
        allowNewPage
        defaultTarget="current-page"
        onImportFiles={handleModalImportImages}
        onOpenCamera={() => setCameraModalOpen(true)}
      />

      {/* Image / Page / Notebook Export Modal */}
      {activePage && (
        <ImageExportModal
          key={
            exportImagesOpen
              ? `exp-${exportDefaultScope ?? 'auto'}-${selectedImageId ?? 'none'}`
              : 'exp-closed'
          }
          open={exportImagesOpen}
          onClose={() => setExportImagesOpen(false)}
          defaultScope={exportDefaultScope}
          notebook={notebook}
          pages={pages}
          activePage={activePage}
          pageImages={images}
          selectedImage={selectedImage}
          onExportDone={(msg) =>
            toast({ title: 'Export complete', description: msg, variant: 'success' })
          }
        />
      )}

      {/* Camera Capture Modal */}
      <CameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(dataUrl, w, h) => {
          insertImageDataUrl(dataUrl, 'image/png', w, h, undefined, undefined, 'Camera capture');
          toast({
            title: 'Photo added to page',
            variant: 'success',
          });
        }}
      />

      {/* Interactive Image Crop Modal */}
      <ImageCropModal
        key={cropModalOpen && selectedImage ? `crop-${selectedImage.id}` : 'crop-closed'}
        open={cropModalOpen}
        image={selectedImage}
        onClose={() => setCropModalOpen(false)}
        onApplyCrop={(croppedUrl, w, h) => {
          if (!selectedImage) return;
          handleUpdateSelectedImage({
            src: croppedUrl,
            mimeType: 'image/png',
            naturalWidth: w,
            naturalHeight: h,
            width: Math.min(420, Math.round(selectedImage.width)),
            height: Math.max(60, Math.round((selectedImage.width * h) / w)),
          });
          toast({
            title: 'Image cropped',
            variant: 'success',
          });
        }}
      />

      {/* Apple Notes-Style Image Markup Overlay */}
      <ImageMarkupModal
        key={
          markupModalOpen && markupTargetImage
            ? `markup-${markupTargetImage.id}-${markupTargetImage.markupStrokes?.length ?? 0}`
            : 'markup-closed'
        }
        open={markupModalOpen}
        image={markupTargetImage}
        onClose={() => {
          setMarkupModalOpen(false);
          setMarkupTargetImage(null);
        }}
        onSave={({ flattenedSrc, baseSrc, markupStrokes }) => {
          if (!markupTargetImage || !activePage) return;
          const now = new Date().toISOString();
          setImages((prev) => {
            const next = prev.map((img) =>
              img.id === markupTargetImage.id
                ? {
                    ...img,
                    src: flattenedSrc,
                    baseSrc,
                    markupStrokes,
                    mimeType: 'image/png',
                    updatedAt: now,
                  }
                : img,
            );
            void persistImages(activePage.id, next);
            return next;
          });
          toast({
            title: 'Markup saved',
            description: 'Re-open “Mark Up” anytime to edit your strokes.',
            variant: 'success',
          });
        }}
      />

      {/* Image-to-Text (AI OCR) Modal */}
      {activePage && (
        <ImageOcrModal
          key={imageOcrOpen ? `imgocr-${selectedImage?.id ?? 'none'}` : 'imgocr-closed'}
          open={imageOcrOpen}
          onClose={() => setImageOcrOpen(false)}
          pageId={activePage.id}
          initialImage={selectedImage}
          onInsertText={handleInsertImageOcrText}
        />
      )}

      {/* Confirm Clear Entire Page */}
      <Modal
        open={clearPageModalOpen}
        onClose={() => setClearPageModalOpen(false)}
        title="Clear Entire Page?"
        description="Removes all ink strokes and shape objects from the current page."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClearPageModalOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClearPage}
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Clear Page
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">
          You can still press <strong className="text-fg">Ctrl/Cmd + Z</strong>{' '}
          right after clearing to bring your ink back.
        </p>
      </Modal>
    </div>
  );
}
