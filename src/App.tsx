import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileText,
  Folder as FolderIcon,
  Loader2,
  Search,
  Upload,
} from 'lucide-react';
import { CameraCaptureModal } from './components/editor/CameraCaptureModal';
import {
  ImageImportModal,
  type ImageImportTarget,
} from './components/editor/ImageImportModal';
import { AppShell } from './components/layout/AppShell';
import {
  ErrorBoundary,
  Modal,
  PwaUpdateBanner,
  ToastProvider,
  useToast,
} from './components/ui';
import { db } from './lib/db';
import { generateId } from './lib/format';
import { DashboardPage } from './pages/DashboardPage';
import { EditorPage } from './pages/EditorPage';
import {
  loadHtmlImage,
  readFileAsDataUrl,
  validateImageFile,
} from './services/exportService';
import { importPdfFile } from './services/pdfService';
import type { ImageObject } from './types/canvas';
import { useLibraryStore } from './store/useLibraryStore';
import {
  parseRouteFromHash,
  usePreferencesStore,
  type NavRoute,
} from './store/usePreferencesStore';
import type { Folder, Notebook, PaperTemplate } from './types/notebook';
import type { PdfProgress } from './types/pdf';

const COVER_COLOR_CHOICES = [
  '#4f46e5',
  '#059669',
  '#e11d48',
  '#d97706',
  '#0284c7',
  '#7c3aed',
  '#0f766e',
  '#334155',
];

const TEMPLATE_CHOICES: Array<{ id: PaperTemplate; label: string }> = [
  { id: 'blank', label: 'Blank Paper' },
  { id: 'ruled', label: 'Ruled Paper' },
  { id: 'college-ruled', label: 'College Ruled' },
  { id: 'grid', label: 'Grid Paper' },
  { id: 'dotted', label: 'Dotted Paper' },
  { id: 'cornell', label: 'Cornell Notes' },
  { id: 'meeting', label: 'Meeting Notes' },
  { id: 'daily-planner', label: 'Daily Planner' },
  { id: 'weekly-planner', label: 'Weekly Planner' },
  { id: 'monthly-planner', label: 'Monthly Planner' },
  { id: 'study-notes', label: 'Study Notes' },
  { id: 'exam-prep', label: 'Exam Preparation' },
  { id: 'project-plan', label: 'Project Planning' },
  { id: 'todo-list', label: 'To-Do List' },
  { id: 'music', label: 'Music Notation' },
  { id: 'custom', label: 'Custom Background' },
];

const PATTERN_CHOICES: Array<{
  id: Notebook['coverPattern'];
  label: string;
}> = [
  { id: 'gradient', label: 'Gradient' },
  { id: 'grid', label: 'Grid' },
  { id: 'lined', label: 'Lined' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'solid', label: 'Solid' },
];

function parseEditorIdFromHash(hash: string): string | null {
  const match = hash.match(/^#\/editor\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : null;
}

function InkflowWorkspace() {
  const { toast } = useToast();
  const { theme, accent, setActiveRoute } = usePreferencesStore();
  const {
    notebooks,
    folders,
    tags,
    isLoading,
    hydrate,
    createNotebook,
    createNote,
    renameNotebook,
    duplicateNotebook,
    moveNotebookToFolder,
    toggleFavorite,
    toggleShared,
    toggleArchive,
    moveToTrash,
    restoreFromTrash,
    deletePermanently,
    emptyTrash,
    loadPages,
    createFolder,
    renameFolder,
    deleteFolder,
    getFolderPath,
    createTag,
    deleteTag,
    seedSampleWorkspace,
    clearAllData,
  } = useLibraryStore();

  const [editorNotebookId, setEditorNotebookId] = useState<string | null>(() =>
    typeof window !== 'undefined'
      ? parseEditorIdFromHash(window.location.hash)
      : null,
  );

  // Modal states
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [createNbOpen, setCreateNbOpen] = useState(() =>
    typeof window !== 'undefined'
      ? window.location.hash.includes('action=new-notebook')
      : false,
  );
  const [nbTitle, setNbTitle] = useState('');
  const [nbFolderId, setNbFolderId] = useState('');
  const [nbTemplate, setNbTemplate] = useState<PaperTemplate>('ruled');
  const [nbColor, setNbColor] = useState(COVER_COLOR_CHOICES[0]);
  const [nbPattern, setNbPattern] =
    useState<Notebook['coverPattern']>('gradient');
  const [nbTagIds, setNbTagIds] = useState<string[]>([]);

  const [createNoteOpen, setCreateNoteOpen] = useState(() =>
    typeof window !== 'undefined'
      ? window.location.hash.includes('action=new-note')
      : false,
  );
  const [noteTitle, setNoteTitle] = useState('');
  const [noteFolderId, setNoteFolderId] = useState('');

  const pdfUploadRef = useRef<HTMLInputElement>(null);
  const [importPdfOpen, setImportPdfOpen] = useState(false);
  const [importImageOpen, setImportImageOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pdfImportProgress, setPdfImportProgress] =
    useState<PdfProgress | null>(null);
  const [pdfImportError, setPdfImportError] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<Notebook | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [moveTarget, setMoveTarget] = useState<Notebook | null>(null);
  const [moveFolderId, setMoveFolderId] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Notebook | null>(null);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);

  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderParentId, setFolderParentId] = useState('');
  const [folderColor, setFolderColor] = useState(COVER_COLOR_CHOICES[0]);

  const [renameFolderTarget, setRenameFolderTarget] = useState<Folder | null>(
    null,
  );
  const [renameFolderValue, setRenameFolderValue] = useState('');

  // Sync theme & accent to DOM root & Phase 1 localStorage keys
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('inkflow-theme', theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-accent', accent);
    window.localStorage.setItem('inkflow-accent', accent);
  }, [accent]);

  // Sync browser hash navigation (library routes + editor route)
  useEffect(() => {
    const syncRoute = () => {
      const edId = parseEditorIdFromHash(window.location.hash);
      setEditorNotebookId(edId);
      if (!edId) {
        setActiveRoute(parseRouteFromHash(window.location.hash));
      }
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, [setActiveRoute]);

  // Clean manifest app shortcut query params from URL hash
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('action=new-notebook')) {
      window.history.replaceState(null, '', '#/notebooks');
    } else if (hash.includes('action=new-note')) {
      window.history.replaceState(null, '', '#/recent');
    }
  }, []);

  // Hydrate Dexie library on mount
  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const folderOptions = useMemo(() => {
    return folders
      .map((folder) => {
        const path = getFolderPath(folder.id);
        return {
          id: folder.id,
          label: path.map((f) => f.name).join(' / '),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [folders, getFolderPath]);

  const navCounts = useMemo<Partial<Record<NavRoute, number>>>(() => {
    const active = notebooks.filter((nb) => !nb.isArchived && !nb.isTrashed);
    return {
      recent: active.length,
      notebooks: active.filter((nb) => nb.kind !== 'note').length,
      folders: folders.length,
      favorites: active.filter((nb) => Boolean(nb.isFavorite ?? nb.isPinned))
        .length,
      shared: active.filter((nb) => Boolean(nb.isShared)).length,
      archive: notebooks.filter((nb) => nb.isArchived && !nb.isTrashed).length,
      trash: notebooks.filter((nb) => Boolean(nb.isTrashed)).length,
    };
  }, [notebooks, folders]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const active = notebooks.filter((nb) => !nb.isTrashed);
    if (!q) return active.slice(0, 6);
    const folderMap = new Map(folders.map((f) => [f.id, f.name.toLowerCase()]));
    const tagMap = new Map(tags.map((t) => [t.id, t.name.toLowerCase()]));
    return active
      .filter((nb) => {
        const inTitle = nb.title.toLowerCase().includes(q);
        const inFolder = nb.folderId
          ? (folderMap.get(nb.folderId)?.includes(q) ?? false)
          : false;
        const inTag = nb.tagIds.some((id) => tagMap.get(id)?.includes(q));
        return inTitle || inFolder || inTag;
      })
      .slice(0, 12);
  }, [notebooks, folders, tags, searchQuery]);

  const openEditor = (notebook: Notebook) => {
    if (notebook.isTrashed) {
      toast({
        title: 'Restore from Trash first',
        description: 'Trashed items must be restored before opening.',
        variant: 'warning',
      });
      return;
    }
    const targetHash = `#/editor/${encodeURIComponent(notebook.id)}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    setEditorNotebookId(notebook.id);
  };

  const closeEditor = () => {
    const currentRoute = usePreferencesStore.getState().activeRoute;
    const targetHash = currentRoute === 'home' ? '#/' : `#/${currentRoute}`;
    window.history.pushState(null, '', targetHash);
    setEditorNotebookId(null);
  };

  const handleOpenCreateNotebook = (folderId?: string | null) => {
    setNbTitle('');
    setNbFolderId(folderId ?? '');
    setNbTemplate('ruled');
    setNbColor(
      COVER_COLOR_CHOICES[notebooks.length % COVER_COLOR_CHOICES.length],
    );
    setNbPattern('gradient');
    setNbTagIds([]);
    setCreateNbOpen(true);
  };

  const handleOpenCreateNote = (folderId?: string | null) => {
    setNoteTitle('');
    setNoteFolderId(folderId ?? '');
    setCreateNoteOpen(true);
  };

  const submitCreateNotebook = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await createNotebook({
      title: nbTitle || 'Untitled Notebook',
      folderId: nbFolderId || null,
      defaultTemplate: nbTemplate,
      coverColor: nbColor,
      coverPattern: nbPattern,
      tagIds: nbTagIds,
      kind: 'notebook',
    });
    setCreateNbOpen(false);
    toast({
      title: 'Notebook created',
      description: `“${created.title}” saved to local IndexedDB.`,
      variant: 'success',
    });
  };

  const submitCreateNote = async (event: React.FormEvent) => {
    event.preventDefault();
    const created = await createNote(
      noteTitle || 'Quick Note',
      noteFolderId || null,
    );
    setCreateNoteOpen(false);
    setNoteTitle('');
    toast({
      title: 'Quick note created',
      description: `“${created.title}” saved to local IndexedDB.`,
      variant: 'success',
    });
  };

  const submitRename = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    await renameNotebook(renameTarget.id, renameValue);
    toast({
      title: 'Renamed successfully',
      description: `Updated to “${renameValue.trim()}”.`,
      variant: 'success',
    });
    setRenameTarget(null);
  };

  const submitMoveNotebook = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!moveTarget) return;
    const targetFolderId = moveFolderId || null;
    await moveNotebookToFolder(moveTarget.id, targetFolderId);
    const label = targetFolderId
      ? (folderOptions.find((f) => f.id === targetFolderId)?.label ?? 'folder')
      : 'Unfiled (Root)';
    toast({
      title: 'Moved successfully',
      description: `“${moveTarget.title}” → ${label}.`,
      variant: 'success',
    });
    setMoveTarget(null);
  };

  const submitCreateFolder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!folderName.trim()) return;
    const folder = await createFolder(
      folderName,
      folderParentId || null,
      folderColor,
    );
    setFolderName('');
    setCreateFolderOpen(false);
    toast({
      title: folderParentId ? 'Subfolder created' : 'Folder created',
      description: `Added “${folder.name}”.`,
      variant: 'success',
    });
  };

  const submitRenameFolder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!renameFolderTarget || !renameFolderValue.trim()) return;
    await renameFolder(renameFolderTarget.id, renameFolderValue);
    toast({
      title: 'Folder renamed',
      description: `Updated to “${renameFolderValue.trim()}”.`,
      variant: 'success',
    });
    setRenameFolderTarget(null);
  };

  const createNotebookFromImages = async (
    items: Array<{
      dataUrl: string;
      mimeType: string;
      width: number;
      height: number;
      name: string;
    }>,
    customTitle?: string,
  ) => {
    if (items.length === 0) return;
    const title =
      customTitle?.trim() ||
      items[0].name.replace(/\.[^.]+$/, '') ||
      'Image Notebook';
    const nb = await createNotebook({
      title,
      defaultTemplate: 'blank',
      coverColor: '#0284c7',
      coverPattern: 'minimal',
    });
    const nbPages = await loadPages(nb.id);
    const firstPage = nbPages[0];
    if (firstPage) {
      const now = new Date().toISOString();
      const imageRecords: ImageObject[] = items.map((item, idx) => {
        const maxW = Math.min(640, firstPage.width - 80);
        const scale = item.width > maxW ? maxW / item.width : 1;
        return {
          id: generateId(),
          pageId: firstPage.id,
          src: item.dataUrl,
          mimeType: item.mimeType,
          x: 40 + idx * 24,
          y: 40 + idx * 24,
          width: Math.max(80, Math.round(item.width * scale)),
          height: Math.max(60, Math.round(item.height * scale)),
          naturalWidth: item.width,
          naturalHeight: item.height,
          rotation: 0,
          opacity: 1,
          flipX: false,
          flipY: false,
          borderColor: '#0f172a',
          borderWidth: 0,
          alt: item.name,
          zIndex: idx + 1,
          createdAt: now,
          updatedAt: now,
        };
      });
      await db.images.bulkPut(imageRecords);
    }
    toast({
      title: 'Notebook created from image(s)',
      description: `Opened “${nb.title}” with ${items.length} image(s).`,
      variant: 'success',
    });
    openEditor(nb);
  };

  const handleDashboardImportImageFiles = async (
    files: File[],
    _target: ImageImportTarget,
    customTitle?: string,
  ) => {
    const prepared: Array<{
      dataUrl: string;
      mimeType: string;
      width: number;
      height: number;
      name: string;
    }> = [];
    for (const file of files) {
      const err = validateImageFile(file);
      if (err) {
        toast({ title: 'Image skipped', description: err, variant: 'warning' });
        continue;
      }
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadHtmlImage(dataUrl);
      prepared.push({
        dataUrl,
        mimeType: file.type || 'image/png',
        width: img.naturalWidth || 400,
        height: img.naturalHeight || 300,
        name: file.name,
      });
    }
    await createNotebookFromImages(prepared, customTitle);
  };

  // Dedicated Notebook/Page Workspace Shell when opened
  if (editorNotebookId && !isLoading) {
    return (
      <EditorPage notebookId={editorNotebookId} onBack={closeEditor} />
    );
  }

  return (
    <AppShell
      counts={navCounts}
      onOpenSearch={() => {
        setSearchQuery('');
        setSearchOpen(true);
      }}
      onCreateNotebook={() => handleOpenCreateNotebook()}
      onCreateNote={() => handleOpenCreateNote()}
      onImportPdf={() => setImportPdfOpen(true)}
    >
      <DashboardPage
        onCreateNotebook={handleOpenCreateNotebook}
        onCreateNote={handleOpenCreateNote}
        onImportPdf={() => setImportPdfOpen(true)}
        onImportImage={() => setImportImageOpen(true)}
        onDropImageFiles={(files) =>
          void handleDashboardImportImageFiles(files, 'new-notebook')
        }
        onOpenNotebook={openEditor}
        onRenameNotebook={(nb) => {
          setRenameTarget(nb);
          setRenameValue(nb.title);
        }}
        onDuplicateNotebook={async (nb) => {
          const copy = await duplicateNotebook(nb.id);
          if (copy) {
            toast({
              title: 'Duplicated',
              description: `Created “${copy.title}”.`,
              variant: 'success',
            });
          }
        }}
        onMoveNotebook={(nb) => {
          setMoveTarget(nb);
          setMoveFolderId(nb.folderId ?? '');
        }}
        onDropNotebookToFolder={async (notebookId, folderId) => {
          const nb = notebooks.find((item) => item.id === notebookId);
          if (!nb || nb.folderId === folderId) return;
          await moveNotebookToFolder(notebookId, folderId);
          const label = folderId
            ? (folderOptions.find((f) => f.id === folderId)?.label ?? 'folder')
            : 'Unfiled (Root)';
          toast({
            title: 'Moved item',
            description: `“${nb.title}” → ${label}.`,
            variant: 'success',
          });
        }}
        onToggleFavorite={async (nb) => {
          const willFav = !(nb.isFavorite ?? nb.isPinned);
          await toggleFavorite(nb.id);
          toast({
            title: willFav ? 'Added to Favorites' : 'Removed from Favorites',
            description: nb.title,
            variant: 'info',
          });
        }}
        onToggleShared={async (nb) => {
          const willShare = !nb.isShared;
          await toggleShared(nb.id);
          toast({
            title: willShare ? 'Marked as Shared' : 'Removed Shared flag',
            description: nb.title,
            variant: 'info',
          });
        }}
        onToggleArchive={async (nb) => {
          const willArchive = !nb.isArchived;
          await toggleArchive(nb.id);
          toast({
            title: willArchive ? 'Archived' : 'Restored from Archive',
            description: nb.title,
            variant: 'info',
          });
        }}
        onMoveToTrash={async (nb) => {
          await moveToTrash(nb.id);
          toast({
            title: 'Moved to Trash',
            description: `“${nb.title}” can be restored from Trash.`,
            variant: 'warning',
          });
        }}
        onRestoreNotebook={async (nb) => {
          await restoreFromTrash(nb.id);
          toast({
            title: 'Restored',
            description: `“${nb.title}” is back in your library.`,
            variant: 'success',
          });
        }}
        onRequestDeletePermanently={(nb) => setDeleteTarget(nb)}
        onRequestEmptyTrash={() => setEmptyTrashOpen(true)}
        onRequestCreateFolder={(parentId) => {
          setFolderName('');
          setFolderParentId(parentId ?? '');
          setFolderColor(
            COVER_COLOR_CHOICES[folders.length % COVER_COLOR_CHOICES.length],
          );
          setCreateFolderOpen(true);
        }}
        onRequestRenameFolder={(folder) => {
          setRenameFolderTarget(folder);
          setRenameFolderValue(folder.name);
        }}
        onDeleteFolder={async (folder) => {
          await deleteFolder(folder.id);
          toast({
            title: 'Folder deleted',
            description: `Child items inside “${folder.name}” were safely kept.`,
            variant: 'info',
          });
        }}
        onCreateTag={async (name) => {
          const color =
            COVER_COLOR_CHOICES[tags.length % COVER_COLOR_CHOICES.length];
          const created = await createTag(name, color);
          if (created) {
            toast({
              title: 'Tag saved',
              description: `#${created.name} is ready to use.`,
              variant: 'success',
            });
          }
        }}
        onDeleteTag={async (tag) => {
          await deleteTag(tag.id);
          toast({
            title: 'Tag removed',
            description: `Deleted #${tag.name}.`,
            variant: 'info',
          });
        }}
        onSeedSampleData={async () => {
          await seedSampleWorkspace();
          toast({
            title: 'Sample workspace loaded',
            description: 'Includes nested folders, tags, notebooks, and pages.',
            variant: 'success',
          });
        }}
        onClearAllData={async () => {
          await clearAllData();
          toast({
            title: 'Local data cleared',
            description: 'All IndexedDB tables have been reset.',
            variant: 'warning',
          });
        }}
      />

      {/* Global Search Modal */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Global Search"
        description="Search by notebook title, folder name, or tag."
        size="md"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
            <input
              autoFocus
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type title, folder, or tag…"
              className="h-10 w-full rounded-xl border border-border bg-bg pr-3 pl-9 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            {searchResults.length === 0 ? (
              <p className="py-6 text-center text-sm text-fg-subtle">
                No matching items found.
              </p>
            ) : (
              searchResults.map((nb) => (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    openEditor(nb);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-muted"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      style={{ backgroundColor: nb.coverColor }}
                      className="h-6 w-5 shrink-0 rounded-sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-fg">
                        {nb.title}
                      </div>
                      <div className="text-xs text-fg-subtle capitalize">
                        {nb.kind === 'note' ? 'Note' : 'Notebook'} ·{' '}
                        {nb.pageCount} {nb.pageCount === 1 ? 'page' : 'pages'}
                      </div>
                    </div>
                  </div>
                  <FileText className="h-4 w-4 shrink-0 text-fg-subtle" />
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Create Notebook Modal */}
      <Modal
        open={createNbOpen}
        onClose={() => setCreateNbOpen(false)}
        title="Create New Notebook"
        description="Configure cover style, paper template, folder, and tags."
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateNbOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-notebook-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Create Notebook
            </button>
          </>
        }
      >
        <form
          id="create-notebook-form"
          onSubmit={(e) => void submitCreateNotebook(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="nb-title"
              className="mb-1.5 block text-xs font-semibold text-fg-muted"
            >
              Title
            </label>
            <input
              id="nb-title"
              autoFocus
              type="text"
              value={nbTitle}
              onChange={(e) => setNbTitle(e.target.value)}
              placeholder="e.g., Physics Lecture Notes"
              className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="nb-template"
                className="mb-1.5 block text-xs font-semibold text-fg-muted"
              >
                Paper Template
              </label>
              <select
                id="nb-template"
                value={nbTemplate}
                onChange={(e) => setNbTemplate(e.target.value as PaperTemplate)}
                className="h-10 w-full cursor-pointer rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              >
                {TEMPLATE_CHOICES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="nb-folder"
                className="mb-1.5 block text-xs font-semibold text-fg-muted"
              >
                Folder (Optional)
              </label>
              <select
                id="nb-folder"
                value={nbFolderId}
                onChange={(e) => setNbFolderId(e.target.value)}
                className="h-10 w-full cursor-pointer rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
              >
                <option value="">Unfiled (Root)</option>
                {folderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
              Cover Color
            </span>
            <div className="flex flex-wrap gap-2">
              {COVER_COLOR_CHOICES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNbColor(color)}
                  style={{ backgroundColor: color }}
                  aria-label={`Select color ${color}`}
                  className={`h-7 w-7 cursor-pointer rounded-full transition hover:scale-110 ${
                    nbColor === color
                      ? 'scale-110 ring-2 ring-fg ring-offset-2 ring-offset-surface'
                      : ''
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
              Cover Pattern
            </span>
            <div className="flex flex-wrap gap-2">
              {PATTERN_CHOICES.map((pattern) => (
                <button
                  key={pattern.id}
                  type="button"
                  onClick={() => setNbPattern(pattern.id)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    nbPattern === pattern.id
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface text-fg-muted hover:border-border-strong'
                  }`}
                >
                  {pattern.label}
                </button>
              ))}
            </div>
          </div>

          {tags.length > 0 && (
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-fg-muted">
                Tags (Optional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => {
                  const selected = nbTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setNbTagIds((prev) =>
                          selected
                            ? prev.filter((id) => id !== tag.id)
                            : [...prev, tag.id],
                        )
                      }
                      style={
                        selected
                          ? { backgroundColor: tag.color, color: '#ffffff' }
                          : {
                              backgroundColor: `${tag.color}18`,
                              color: tag.color,
                            }
                      }
                      className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition"
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Create Quick Note Modal */}
      <Modal
        open={createNoteOpen}
        onClose={() => setCreateNoteOpen(false)}
        title="Create Quick Note"
        description="A standalone note stored persistently in IndexedDB."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateNoteOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-note-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Create Note
            </button>
          </>
        }
      >
        <form
          id="create-note-form"
          onSubmit={(e) => void submitCreateNote(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="note-title"
              className="mb-1.5 block text-xs font-semibold text-fg-muted"
            >
              Note Title
            </label>
            <input
              id="note-title"
              autoFocus
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="e.g., Meeting Action Items"
              className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="note-folder"
              className="mb-1.5 block text-xs font-semibold text-fg-muted"
            >
              Folder (Optional)
            </label>
            <select
              id="note-folder"
              value={noteFolderId}
              onChange={(e) => setNoteFolderId(e.target.value)}
              className="h-10 w-full cursor-pointer rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
            >
              <option value="">Unfiled (Root)</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      {/* Move to Folder Modal */}
      <Modal
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title="Move to Folder"
        description={`Select a destination for “${moveTarget?.title ?? ''}”.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMoveTarget(null)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="move-notebook-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Move Here
            </button>
          </>
        }
      >
        <form
          id="move-notebook-form"
          onSubmit={(e) => void submitMoveNotebook(e)}
        >
          <label
            htmlFor="move-folder-select"
            className="mb-1.5 block text-xs font-semibold text-fg-muted"
          >
            Destination Folder
          </label>
          <select
            id="move-folder-select"
            value={moveFolderId}
            onChange={(e) => setMoveFolderId(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
          >
            <option value="">Unfiled (Root)</option>
            {folderOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </form>
      </Modal>

      {/* Dashboard Import Image Modal (Creates a new Notebook with image on Page 1) */}
      <ImageImportModal
        open={importImageOpen}
        onClose={() => setImportImageOpen(false)}
        allowCurrentPage={false}
        allowNewPage={false}
        defaultTarget="new-notebook"
        onImportFiles={handleDashboardImportImageFiles}
        onOpenCamera={() => setCameraOpen(true)}
      />

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl, w, h) => {
          void createNotebookFromImages([
            {
              dataUrl,
              mimeType: 'image/png',
              width: w,
              height: h,
              name: 'Camera Note',
            },
          ]);
        }}
      />

      {/* Import PDF Modal (Offline-First Dexie Importer) */}
      <Modal
        open={importPdfOpen}
        onClose={() => {
          if (pdfImportProgress) return;
          setImportPdfOpen(false);
          setPdfImportError(null);
        }}
        title="Import PDF"
        description="PDF bytes are stored safely in IndexedDB for offline annotation and lossless export."
        size="sm"
        footer={
          !pdfImportProgress ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportPdfOpen(false);
                  setPdfImportError(null);
                }}
                className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => pdfUploadRef.current?.click()}
                className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
              >
                Choose PDF File
              </button>
            </>
          ) : undefined
        }
      >
        <input
          ref={pdfUploadRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setPdfImportError(null);
            setPdfImportProgress({
              stage: 'reading',
              current: 0,
              total: 100,
              message: `Reading “${file.name}”…`,
            });
            try {
              const result = await importPdfFile(file, {
                onProgress: setPdfImportProgress,
              });
              await hydrate();
              setPdfImportProgress(null);
              setImportPdfOpen(false);
              toast({
                title: 'PDF imported',
                description: `Created “${result.notebook.title}” (${result.pages.length} pages).`,
                variant: 'success',
              });
              openEditor(result.notebook);
            } catch (err) {
              setPdfImportProgress(null);
              setPdfImportError(
                err instanceof Error ? err.message : 'Unable to import PDF.',
              );
            }
          }}
        />

        {pdfImportProgress ? (
          <div className="space-y-3 py-6 text-center">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-accent" />
            <p className="text-sm font-medium text-fg">
              {pdfImportProgress.message}
            </p>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full bg-accent transition-all duration-200"
                style={{
                  width: `${Math.round(
                    (pdfImportProgress.current /
                      Math.max(1, pdfImportProgress.total)) *
                      100,
                  )}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {pdfImportError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-fg">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>{pdfImportError}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => pdfUploadRef.current?.click()}
              className="flex w-full cursor-pointer flex-col items-center rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center transition hover:border-accent hover:bg-accent-soft/30"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-fg">
                Click to select a PDF document
              </p>
              <p className="mt-1 text-xs text-fg-muted">
                Supports multi-page PDFs with offline ink, highlights, comments
                &amp; signatures.
              </p>
            </button>
          </div>
        )}
      </Modal>

      {/* Rename Notebook/Note Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename Item"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Save Name
            </button>
          </>
        }
      >
        <form id="rename-form" onSubmit={(e) => void submitRename(e)}>
          <label
            htmlFor="rename-input"
            className="mb-1.5 block text-xs font-semibold text-fg-muted"
          >
            New Title
          </label>
          <input
            id="rename-input"
            autoFocus
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
          />
        </form>
      </Modal>

      {/* Create Folder / Subfolder Modal */}
      <Modal
        open={createFolderOpen}
        onClose={() => setCreateFolderOpen(false)}
        title={folderParentId ? 'Create Subfolder' : 'Create Folder'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateFolderOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-folder-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              {folderParentId ? 'Create Subfolder' : 'Create Folder'}
            </button>
          </>
        }
      >
        <form
          id="create-folder-form"
          onSubmit={(e) => void submitCreateFolder(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="folder-name"
              className="mb-1.5 block text-xs font-semibold text-fg-muted"
            >
              Folder Name
            </label>
            <input
              id="folder-name"
              autoFocus
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="e.g., Semester 4"
              className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="folder-parent"
              className="mb-1.5 block text-xs font-semibold text-fg-muted"
            >
              Parent Folder (Optional)
            </label>
            <select
              id="folder-parent"
              value={folderParentId}
              onChange={(e) => setFolderParentId(e.target.value)}
              className="h-10 w-full cursor-pointer rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:outline-none"
            >
              <option value="">None (Top-level folder)</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
              <FolderIcon className="h-3.5 w-3.5" />
              Folder Color
            </span>
            <div className="flex flex-wrap gap-2">
              {COVER_COLOR_CHOICES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setFolderColor(color)}
                  style={{ backgroundColor: color }}
                  aria-label={`Select folder color ${color}`}
                  className={`h-7 w-7 cursor-pointer rounded-full transition hover:scale-110 ${
                    folderColor === color
                      ? 'scale-110 ring-2 ring-fg ring-offset-2 ring-offset-surface'
                      : ''
                  }`}
                />
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* Rename Folder Modal */}
      <Modal
        open={Boolean(renameFolderTarget)}
        onClose={() => setRenameFolderTarget(null)}
        title="Rename Folder"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameFolderTarget(null)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-folder-form"
              className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
            >
              Save Name
            </button>
          </>
        }
      >
        <form
          id="rename-folder-form"
          onSubmit={(e) => void submitRenameFolder(e)}
        >
          <label
            htmlFor="rename-folder-input"
            className="mb-1.5 block text-xs font-semibold text-fg-muted"
          >
            Folder Name
          </label>
          <input
            id="rename-folder-input"
            autoFocus
            type="text"
            value={renameFolderValue}
            onChange={(e) => setRenameFolderValue(e.target.value)}
            className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:border-accent focus:ring-2 focus:ring-ring/30 focus:outline-none"
          />
        </form>
      </Modal>

      {/* Confirm Permanent Delete */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Permanently?"
        description="This action cannot be undone and removes all indexed pages and canvas items."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget) return;
                const name = deleteTarget.title;
                await deletePermanently(deleteTarget.id);
                setDeleteTarget(null);
                toast({
                  title: 'Deleted permanently',
                  description: `Removed “${name}”.`,
                  variant: 'warning',
                });
              }}
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Delete Forever
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">
          You are about to permanently delete{' '}
          <strong className="text-fg">“{deleteTarget?.title}”</strong> from
          your local IndexedDB storage.
        </p>
      </Modal>

      {/* Confirm Empty Trash */}
      <Modal
        open={emptyTrashOpen}
        onClose={() => setEmptyTrashOpen(false)}
        title="Empty Trash?"
        description="All items in Trash will be permanently deleted from this device."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEmptyTrashOpen(false)}
              className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                const count = await emptyTrash();
                setEmptyTrashOpen(false);
                toast({
                  title: 'Trash emptied',
                  description: `Permanently removed ${count} ${count === 1 ? 'item' : 'items'}.`,
                  variant: 'warning',
                });
              }}
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Empty Trash
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">
          This will permanently delete all {navCounts.trash ?? 0} trashed items
          and free up local storage.
        </p>
      </Modal>
    </AppShell>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <InkflowWorkspace />
        <PwaUpdateBanner />
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
