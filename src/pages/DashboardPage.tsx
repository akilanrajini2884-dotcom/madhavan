import { useMemo, useState, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Archive,
  BookOpen,
  ChevronRight,
  Clock,
  Cloud,
  Database,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  List,
  Moon,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  Tag as TagIcon,
  Trash2,
  Type,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { NotebookCard } from '../components/dashboard/NotebookCard';
import { StorageWidget } from '../components/dashboard/StorageWidget';
import { StorageManagerPanel } from '../components/settings/StorageManagerPanel';
import {
  DashboardSkeleton,
  EmptyState,
  InstallPromptBanner,
} from '../components/ui';
import { getEnvDiagnostics } from '../lib/supabase';
import {
  useLibraryStore,
  type SortOption,
} from '../store/useLibraryStore';
import {
  ACCENT_PRESETS,
  usePreferencesStore,
} from '../store/usePreferencesStore';
import type { Folder, Notebook, Tag } from '../types/notebook';

interface DashboardPageProps {
  onCreateNotebook: (folderId?: string | null) => void;
  onCreateNote: (folderId?: string | null) => void;
  onImportPdf: () => void;
  onImportImage: () => void;
  onDropImageFiles: (files: File[]) => void;
  onOpenNotebook: (notebook: Notebook) => void;
  onRenameNotebook: (notebook: Notebook) => void;
  onDuplicateNotebook: (notebook: Notebook) => void;
  onMoveNotebook: (notebook: Notebook) => void;
  onDropNotebookToFolder: (notebookId: string, folderId: string | null) => void;
  onToggleFavorite: (notebook: Notebook) => void;
  onToggleShared: (notebook: Notebook) => void;
  onToggleArchive: (notebook: Notebook) => void;
  onMoveToTrash: (notebook: Notebook) => void;
  onRestoreNotebook: (notebook: Notebook) => void;
  onRequestDeletePermanently: (notebook: Notebook) => void;
  onRequestEmptyTrash: () => void;
  onRequestCreateFolder: (parentId: string | null) => void;
  onRequestRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onCreateTag: (name: string) => void;
  onDeleteTag: (tag: Tag) => void;
  onSeedSampleData: () => void;
  onClearAllData: () => void;
}

const FONT_SAMPLES = [
  {
    name: 'Caveat',
    className: 'font-hand-caveat text-2xl',
    sample: 'Smooth handwriting notes flow naturally.',
  },
  {
    name: 'Patrick Hand',
    className: 'font-hand-patrick text-xl',
    sample: 'Clean classroom & journal notes.',
  },
  {
    name: 'Dancing Script',
    className: 'font-hand-dancing text-2xl',
    sample: 'Expressive calligraphic headings.',
  },
  {
    name: 'Kalam',
    className: 'font-hand-kalam text-xl',
    sample: 'Everyday pen & notebook style.',
  },
  {
    name: 'Shadows Into Light',
    className: 'font-hand-shadows text-xl',
    sample: 'Sketchy ideas and quick doodles.',
  },
  {
    name: 'Noto Sans Tamil',
    className: 'font-tamil text-lg',
    sample: 'இன்க்ஃப்ளோ தமிழ் கையெழுத்து குறிப்புகள்',
  },
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage({
  onCreateNotebook,
  onCreateNote,
  onImportPdf,
  onImportImage,
  onDropImageFiles,
  onOpenNotebook,
  onRenameNotebook,
  onDuplicateNotebook,
  onMoveNotebook,
  onDropNotebookToFolder,
  onToggleFavorite,
  onToggleShared,
  onToggleArchive,
  onMoveToTrash,
  onRestoreNotebook,
  onRequestDeletePermanently,
  onRequestEmptyTrash,
  onRequestCreateFolder,
  onRequestRenameFolder,
  onDeleteFolder,
  onCreateTag,
  onDeleteTag,
  onSeedSampleData,
  onClearAllData,
}: DashboardPageProps) {
  const { notebooks, folders, tags, isLoading, error, getFolderPath } =
    useLibraryStore();
  const {
    activeRoute,
    viewMode,
    theme,
    accent,
    setViewMode,
    setActiveRoute,
    setTheme,
    setAccent,
  } = usePreferencesStore();

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('updatedAt');
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [dragOverFolderKey, setDragOverFolderKey] = useState<string | null>(
    null,
  );
  const [dashboardDragOver, setDashboardDragOver] = useState(false);

  const folderMap = useMemo(() => {
    const map = new Map<string, Folder>();
    for (const folder of folders) map.set(folder.id, folder);
    return map;
  }, [folders]);

  const tagMap = useMemo(() => {
    const map = new Map<string, Tag>();
    for (const tag of tags) map.set(tag.id, tag);
    return map;
  }, [tags]);

  const applyFilterAndSort = (items: Notebook[]) => {
    const q = filterQuery.trim().toLowerCase();
    const filtered = items.filter((nb) => {
      if (selectedTagId && !nb.tagIds.includes(selectedTagId)) return false;
      if (!q) return true;
      const inTitle = nb.title.toLowerCase().includes(q);
      const inFolder = nb.folderId
        ? (folderMap.get(nb.folderId)?.name.toLowerCase().includes(q) ?? false)
        : false;
      const inTag = nb.tagIds.some((id) =>
        tagMap.get(id)?.name.toLowerCase().includes(q),
      );
      return inTitle || inFolder || inTag;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      return (
        Date.parse(b.lastOpenedAt ?? b.updatedAt) -
        Date.parse(a.lastOpenedAt ?? a.updatedAt)
      );
    });
    return filtered;
  };

  const activeItems = useMemo(
    () => notebooks.filter((nb) => !nb.isArchived && !nb.isTrashed),
    [notebooks],
  );
  const recentItems = useMemo(
    () =>
      [...activeItems].sort(
        (a, b) =>
          Date.parse(b.lastOpenedAt ?? b.updatedAt) -
          Date.parse(a.lastOpenedAt ?? a.updatedAt),
      ),
    [activeItems],
  );
  const activeNotebooks = useMemo(
    () => activeItems.filter((nb) => nb.kind !== 'note'),
    [activeItems],
  );
  const activeNotes = useMemo(
    () => activeItems.filter((nb) => nb.kind === 'note'),
    [activeItems],
  );
  const favoriteItems = useMemo(
    () => activeItems.filter((nb) => Boolean(nb.isFavorite ?? nb.isPinned)),
    [activeItems],
  );
  const sharedItems = useMemo(
    () => activeItems.filter((nb) => Boolean(nb.isShared)),
    [activeItems],
  );
  const archivedItems = useMemo(
    () => notebooks.filter((nb) => nb.isArchived && !nb.isTrashed),
    [notebooks],
  );
  const trashedItems = useMemo(
    () => notebooks.filter((nb) => Boolean(nb.isTrashed)),
    [notebooks],
  );

  const handleFolderDrop = (
    event: DragEvent<HTMLElement>,
    targetFolderId: string | null,
  ) => {
    event.preventDefault();
    setDragOverFolderKey(null);
    const notebookId = event.dataTransfer.getData('application/x-inkflow-notebook');
    if (notebookId) {
      onDropNotebookToFolder(notebookId, targetFolderId);
    }
  };

  const renderCollection = (items: Notebook[]) => (
    <div
      className={
        viewMode === 'grid'
          ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
          : 'space-y-2.5'
      }
    >
      {items.map((nb) => (
        <NotebookCard
          key={nb.id}
          notebook={nb}
          folderName={nb.folderId ? folderMap.get(nb.folderId)?.name : undefined}
          tags={nb.tagIds
            .map((id) => tagMap.get(id))
            .filter((t): t is Tag => Boolean(t))}
          viewMode={viewMode}
          onOpen={onOpenNotebook}
          onToggleFavorite={onToggleFavorite}
          onToggleShared={onToggleShared}
          onRename={onRenameNotebook}
          onDuplicate={onDuplicateNotebook}
          onMove={onMoveNotebook}
          onToggleArchive={onToggleArchive}
          onMoveToTrash={onMoveToTrash}
          onRestore={onRestoreNotebook}
          onDeletePermanently={onRequestDeletePermanently}
        />
      ))}
    </div>
  );

  const renderToolbar = (showFilters = true) => (
    <div className="flex flex-wrap items-center gap-2">
      {showFilters && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter by name, folder, tag…"
            className="h-9 w-48 rounded-lg border border-border bg-surface pr-7 pl-8 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none sm:w-56"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              aria-label="Clear filter"
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-fg-subtle hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <select
        value={sortBy}
        onChange={(e) => setSortBy(e.target.value as SortOption)}
        aria-label="Sort items"
        className="h-9 cursor-pointer rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-fg focus:ring-2 focus:ring-ring focus:outline-none"
      >
        <option value="updatedAt">Sort: Last updated</option>
        <option value="title">Sort: Name (A–Z)</option>
      </select>

      <div className="flex items-center rounded-lg border border-border bg-surface p-0.5">
        <button
          type="button"
          onClick={() => setViewMode('grid')}
          aria-label="Grid view"
          className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
            viewMode === 'grid'
              ? 'bg-accent-soft text-accent'
              : 'text-fg-subtle hover:text-fg'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setViewMode('list')}
          aria-label="List view"
          className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
            viewMode === 'list'
              ? 'bg-accent-soft text-accent'
              : 'text-fg-subtle hover:text-fg'
          }`}
        >
          <List className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  const renderTagFilterStrip = () => {
    if (tags.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-fg-subtle">
          <TagIcon className="h-3.5 w-3.5" />
          Tags:
        </span>
        <button
          type="button"
          onClick={() => setSelectedTagId(null)}
          className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium transition ${
            selectedTagId === null
              ? 'bg-accent text-accent-fg'
              : 'bg-surface-muted text-fg-muted hover:text-fg'
          }`}
        >
          All
        </button>
        {tags.map((tag) => {
          const isActive = selectedTagId === tag.id;
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => setSelectedTagId(isActive ? null : tag.id)}
              style={
                isActive
                  ? { backgroundColor: tag.color, color: '#ffffff' }
                  : { backgroundColor: `${tag.color}18`, color: tag.color }
              }
              className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition hover:opacity-90"
            >
              {tag.name}
            </button>
          );
        })}
      </div>
    );
  };

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <EmptyState
        icon={<Database className="h-6 w-6" />}
        title="Unable to load local workspace"
        description={error}
        actionLabel="Reload Page"
        onAction={() => window.location.reload()}
      />
    );
  }

  // ---- HOME VIEW ----
  if (activeRoute === 'home') {
    const filteredHome = applyFilterAndSort(activeItems);
    const recentlyOpened = applyFilterAndSort(recentItems).slice(0, 4);
    const recentNotebooks = filteredHome
      .filter((nb) => nb.kind !== 'note')
      .slice(0, 4);
    const recentNotes = filteredHome
      .filter((nb) => nb.kind === 'note')
      .slice(0, 4);

    return (
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            if (!dashboardDragOver) setDashboardDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDashboardDragOver(false);
        }}
        onDrop={(e) => {
          const files = Array.from(e.dataTransfer.files).filter((f) =>
            f.type.startsWith('image/'),
          );
          setDashboardDragOver(false);
          if (files.length > 0) {
            e.preventDefault();
            onDropImageFiles(files);
          }
        }}
        className="relative space-y-8"
      >
        {dashboardDragOver && (
          <div className="pointer-events-none fixed inset-4 z-50 flex items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-accent/15 text-base font-bold text-accent backdrop-blur-xs">
            Drop image(s) to create a new AKILAN NOTES notebook
          </div>
        )}
        <InstallPromptBanner variant="banner" />
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="rounded-2xl border border-white/10 bg-surface/85 p-5 shadow-2xl backdrop-blur-md sm:p-6 lg:p-7"
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
                <Sparkles className="h-3.5 w-3.5" />
                <span>AKILAN NOTES</span>
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                {getGreeting()} — ready to capture ideas?
              </h1>
              <p className="mt-1.5 text-sm text-fg-muted">
                Organize unlimited notebooks, nested folders, tags, PDFs, and
                pages locally in IndexedDB with cloud storage ready for 500
                GB+.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCreateNotebook()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lime px-4 py-2.5 text-sm font-bold text-lime-fg shadow-sm transition hover:bg-lime-hover"
                >
                  <Plus className="h-4 w-4" />
                  New Notebook
                </button>
                <button
                  type="button"
                  onClick={() => onCreateNote()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/90 px-4 py-2.5 text-sm font-medium text-fg transition hover:border-border-strong hover:bg-surface-muted"
                >
                  <FilePlus2 className="h-4 w-4" />
                  Quick Note
                </button>
                <button
                  type="button"
                  onClick={onImportPdf}
                  className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/90 px-4 py-2.5 text-sm font-medium text-fg transition hover:border-border-strong hover:bg-surface-muted"
                >
                  <Upload className="h-4 w-4" />
                  Import PDF
                </button>
                <button
                  type="button"
                  onClick={onImportImage}
                  className="inkflow-touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface/90 px-4 py-2.5 text-sm font-medium text-fg transition hover:border-border-strong hover:bg-surface-muted"
                >
                  <ImagePlus className="h-4 w-4 text-accent" />
                  Import Image
                </button>
                {notebooks.length === 0 && (
                  <button
                    type="button"
                    onClick={onSeedSampleData}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-accent-soft px-4 py-2.5 text-sm font-medium text-accent transition hover:opacity-90"
                  >
                    <Sparkles className="h-4 w-4" />
                    Load Sample Workspace
                  </button>
                )}
              </div>
            </div>

            <div className="w-full space-y-2.5 lg:max-w-sm">
              <StorageWidget compact />
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-white/10 bg-lime px-2.5 py-2 shadow-sm">
                  <div className="text-base font-extrabold text-lime-fg sm:text-lg">
                    {activeNotebooks.length}
                  </div>
                  <div className="text-[11px] font-semibold text-lime-fg/80">
                    Notebooks
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-surface-muted/90 px-2.5 py-2 backdrop-blur-sm">
                  <div className="text-base font-bold text-accent sm:text-lg">
                    {folders.length}
                  </div>
                  <div className="text-[11px] text-fg-subtle">Folders</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-surface-muted/90 px-2.5 py-2 backdrop-blur-sm">
                  <div className="text-base font-bold text-fg sm:text-lg">
                    {activeNotes.length}
                  </div>
                  <div className="text-[11px] text-fg-subtle">Notes</div>
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {activeItems.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="Your workspace is fresh and empty"
            description="Create your first notebook or quick note, or load a sample workspace with nested folders, tags, and pages."
            actionLabel="Create First Notebook"
            onAction={() => onCreateNotebook()}
            secondaryActionLabel="Load Sample Data"
            onSecondaryAction={onSeedSampleData}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/20 bg-surface/80 px-4 py-3 backdrop-blur-md">
              {renderTagFilterStrip()}
              {renderToolbar(true)}
            </div>

            <section className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 backdrop-blur-sm">
                  <Clock className="h-4 w-4 text-lime" />
                  <h2 className="text-sm font-semibold text-white">
                    Recently Opened
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRoute('recent')}
                  className="cursor-pointer rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/60"
                >
                  View all
                </button>
              </div>
              {recentlyOpened.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/30 bg-surface/80 p-6 text-center text-sm text-fg-subtle backdrop-blur-md">
                  No items match your current filter.
                </p>
              ) : (
                renderCollection(recentlyOpened)
              )}
            </section>

            {recentNotebooks.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 backdrop-blur-sm">
                    <BookOpen className="h-4 w-4 text-lime" />
                    <h2 className="text-sm font-semibold text-white">
                      Recent Notebooks
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('notebooks')}
                    className="cursor-pointer rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/60"
                  >
                    Browse notebooks
                  </button>
                </div>
                {renderCollection(recentNotebooks)}
              </section>
            )}

            {recentNotes.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 backdrop-blur-sm">
                    <FileText className="h-4 w-4 text-lime" />
                    <h2 className="text-sm font-semibold text-white">
                      Recent Notes
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateNote()}
                    className="cursor-pointer rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/60"
                  >
                    + New note
                  </button>
                </div>
                {renderCollection(recentNotes)}
              </section>
            )}
          </>
        )}
      </div>
    );
  }

  // ---- NESTED FOLDERS VIEW ----
  if (activeRoute === 'folders') {
    const breadcrumbPath = getFolderPath(currentFolderId);
    const childFolders = folders
      .filter((f) => f.parentId === currentFolderId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const itemsHere = applyFilterAndSort(
      activeItems.filter((nb) => nb.folderId === currentFolderId),
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-fg">
              Folders
            </h1>
            <p className="mt-1 text-sm text-fg-muted">
              Organize notebooks into nested folders &amp; subfolders. Drag any
              card onto a folder or breadcrumb to move it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateNotebook(currentFolderId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg transition hover:bg-surface-muted"
            >
              <Plus className="h-3.5 w-3.5" />
              Notebook Here
            </button>
            <button
              type="button"
              onClick={() => onCreateNote(currentFolderId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg transition hover:bg-surface-muted"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Note Here
            </button>
            <button
              type="button"
              onClick={() => onRequestCreateFolder(currentFolderId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover"
            >
              <FolderPlus className="h-4 w-4" />
              {currentFolderId ? 'New Subfolder' : 'New Folder'}
            </button>
          </div>
        </div>

        {/* Breadcrumb navigation (drop targets!) */}
        <nav
          aria-label="Folder breadcrumb"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm"
        >
          <button
            type="button"
            onClick={() => setCurrentFolderId(null)}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverFolderKey('__root__');
            }}
            onDragLeave={() => setDragOverFolderKey(null)}
            onDrop={(e) => handleFolderDrop(e, null)}
            className={`cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold transition ${
              currentFolderId === null
                ? 'bg-accent-soft text-accent'
                : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
            } ${
              dragOverFolderKey === '__root__'
                ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                : ''
            }`}
          >
            All Folders
          </button>

          {breadcrumbPath.map((crumb, idx) => {
            const isLast = idx === breadcrumbPath.length - 1;
            return (
              <div key={crumb.id} className="flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-fg-subtle" />
                <button
                  type="button"
                  onClick={() => setCurrentFolderId(crumb.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverFolderKey(crumb.id);
                  }}
                  onDragLeave={() => setDragOverFolderKey(null)}
                  onDrop={(e) => handleFolderDrop(e, crumb.id)}
                  className={`cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold transition ${
                    isLast
                      ? 'bg-accent-soft text-accent'
                      : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                  } ${
                    dragOverFolderKey === crumb.id
                      ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface'
                      : ''
                  }`}
                >
                  {crumb.name}
                </button>
              </div>
            );
          })}
        </nav>

        {/* Subfolders Grid */}
        {childFolders.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              {currentFolderId ? 'Subfolders' : 'Folders'}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {childFolders.map((folder) => {
                const subCount = folders.filter(
                  (f) => f.parentId === folder.id,
                ).length;
                const itemCount = activeItems.filter(
                  (nb) => nb.folderId === folder.id,
                ).length;
                const isDropTarget = dragOverFolderKey === folder.id;

                return (
                  <div
                    key={folder.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setCurrentFolderId(folder.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverFolderKey(folder.id);
                    }}
                    onDragLeave={() => setDragOverFolderKey(null)}
                    onDrop={(e) => handleFolderDrop(e, folder.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setCurrentFolderId(folder.id);
                      }
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-surface p-4 transition hover:border-border-strong ${
                      isDropTarget
                        ? 'border-accent bg-accent-soft/60 ring-2 ring-accent'
                        : 'border-border'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        style={{
                          backgroundColor: `${folder.color}20`,
                          color: folder.color,
                        }}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      >
                        <FolderIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-fg">
                          {folder.name}
                        </h3>
                        <p className="text-xs text-fg-subtle">
                          {itemCount} {itemCount === 1 ? 'item' : 'items'}
                          {subCount > 0 && ` · ${subCount} sub`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                      <button
                        type="button"
                        title="Rename folder"
                        aria-label={`Rename folder ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestRenameFolder(folder);
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete folder"
                        aria-label={`Delete folder ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFolder(folder);
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Items inside current folder (or root) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <h2 className="text-sm font-semibold text-fg">
              {currentFolderId
                ? `Items in “${folderMap.get(currentFolderId)?.name ?? 'Folder'}”`
                : 'Unfiled Items'}
            </h2>
            {renderToolbar(true)}
          </div>

          {renderTagFilterStrip()}

          {itemsHere.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title={
                childFolders.length === 0
                  ? 'This location is empty'
                  : 'No notebooks directly here'
              }
              description="Create a notebook or quick note here, or drag an existing item onto this folder."
              actionLabel="Create Notebook"
              onAction={() => onCreateNotebook(currentFolderId)}
              secondaryActionLabel={
                currentFolderId ? 'New Subfolder' : 'New Folder'
              }
              onSecondaryAction={() => onRequestCreateFolder(currentFolderId)}
            />
          ) : (
            renderCollection(itemsHere)
          )}
        </section>
      </div>
    );
  }

  // ---- SETTINGS VIEW ----
  if (activeRoute === 'settings') {
    const env = getEnvDiagnostics();
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">
            Settings
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            Customize appearance, manage tags, inspect IndexedDB storage, and
            install AKILAN NOTES as an offline app.
          </p>
        </div>

        <InstallPromptBanner variant="card" />

        <section className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-base font-semibold text-fg">Appearance</h2>
          <p className="mt-0.5 text-sm text-fg-subtle">
            Theme and accent preferences persist automatically in localStorage.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                theme === 'light'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-fg-muted hover:text-fg'
              }`}
            >
              <Sun className="h-4 w-4" />
              Light Mode
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                theme === 'dark'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-fg-muted hover:text-fg'
              }`}
            >
              <Moon className="h-4 w-4" />
              Dark Mode
            </button>
          </div>

          <div className="mt-5">
            <p className="mb-2.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              Accent Color
            </p>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const isActive = accent === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccent(preset.id)}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      isActive
                        ? 'border-accent bg-accent-soft text-fg'
                        : 'border-border bg-surface text-fg-muted hover:border-border-strong'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: preset.swatch }}
                      className="h-4 w-4 rounded-full"
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Tag Management */}
        <section className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2">
            <TagIcon className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-fg">Tags</h2>
          </div>
          <p className="mt-0.5 text-sm text-fg-subtle">
            Create reusable tags to organize notebooks and filter your library.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTagInput.trim()) return;
              onCreateTag(newTagInput.trim());
              setNewTagInput('');
            }}
            className="mt-4 flex max-w-md items-center gap-2"
          >
            <input
              type="text"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="New tag name (e.g., Physics)"
              className="h-9 flex-1 rounded-lg border border-border bg-bg px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Tag
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {tags.length === 0 ? (
              <p className="text-xs text-fg-subtle">No tags created yet.</p>
            ) : (
              tags.map((tag) => (
                <span
                  key={tag.id}
                  style={{
                    backgroundColor: `${tag.color}1c`,
                    color: tag.color,
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                >
                  {tag.name}
                  <button
                    type="button"
                    aria-label={`Delete tag ${tag.name}`}
                    onClick={() => onDeleteTag(tag)}
                    className="cursor-pointer rounded-full p-0.5 transition hover:bg-black/10"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            )}
          </div>
        </section>

        <section className="space-y-4">
          <StorageWidget />
          <StorageManagerPanel />
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onSeedSampleData}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-muted"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Load Sample Workspace
            </button>
            <button
              type="button"
              onClick={onClearAllData}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-rose-500/30 bg-surface px-4 py-2 text-xs font-medium text-rose-500 transition hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local IndexedDB Data
            </button>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Cloud className="h-4 w-4 text-accent" />
              <span>Supabase Cloud Sync</span>
            </div>
            <p className="mt-2 text-sm text-fg-muted">
              {env.supabaseConfigured
                ? 'Cloud credentials detected and client initialized.'
                : 'No .env keys found — running safely in local-only mode.'}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Sparkles className="h-4 w-4 text-accent" />
              <span>Gemini AI / OCR</span>
            </div>
            <p className="mt-2 text-sm text-fg-muted">
              {env.geminiConfigured
                ? 'VITE_GEMINI_API_KEY detected for upcoming AI phases.'
                : 'Optional key not set yet. Configure in .env when ready.'}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-6">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <Type className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-fg">
              Handwriting &amp; Tamil Fonts
            </h2>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {FONT_SAMPLES.map((font) => (
              <div
                key={font.name}
                className="rounded-xl border border-border bg-paper p-3.5"
              >
                <div className="text-xs font-medium text-fg-subtle">
                  {font.name}
                </div>
                <p className={`mt-1 text-fg ${font.className}`}>
                  {font.sample}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ---- FILTERED LIST VIEWS ----
  const viewConfigs: Record<
    Exclude<typeof activeRoute, 'home' | 'folders' | 'settings'>,
    {
      title: string;
      subtitle: string;
      items: Notebook[];
      emptyIcon: typeof BookOpen;
      emptyTitle: string;
      emptyDesc: string;
      emptyAction?: string;
      onEmptyAction?: () => void;
      extraHeader?: React.ReactNode;
    }
  > = {
    recent: {
      title: 'Recent',
      subtitle: 'Files you opened or updated most recently.',
      items: applyFilterAndSort(recentItems),
      emptyIcon: Clock,
      emptyTitle: 'No matching recent items',
      emptyDesc: 'Open or create a notebook to see it listed here.',
      emptyAction: 'New Notebook',
      onEmptyAction: () => onCreateNotebook(),
    },
    notebooks: {
      title: 'Notebooks',
      subtitle: 'All active notebooks in your local IndexedDB library.',
      items: applyFilterAndSort(activeNotebooks),
      emptyIcon: BookOpen,
      emptyTitle: 'No notebooks found',
      emptyDesc:
        'Start a fresh notebook with ruled, grid, dotted, cornell, or blank pages.',
      emptyAction: 'Create Notebook',
      onEmptyAction: () => onCreateNotebook(),
    },
    favorites: {
      title: 'Favorites',
      subtitle: 'Starred notebooks and notes pinned for quick access.',
      items: applyFilterAndSort(favoriteItems),
      emptyIcon: Star,
      emptyTitle: 'No favorites yet',
      emptyDesc: 'Click the star icon on any notebook card to pin it here.',
    },
    shared: {
      title: 'Shared Notes',
      subtitle: 'Notebooks and notes flagged as shared.',
      items: applyFilterAndSort(sharedItems),
      emptyIcon: Users,
      emptyTitle: 'No shared items yet',
      emptyDesc:
        'Use the share toggle in list view (or load sample data) to flag items as shared.',
    },
    archive: {
      title: 'Archive',
      subtitle: 'Completed notebooks tucked away without deleting them.',
      items: applyFilterAndSort(archivedItems),
      emptyIcon: Archive,
      emptyTitle: 'Archive is empty',
      emptyDesc:
        'Hover over any notebook card and click Archive to store it here.',
    },
    trash: {
      title: 'Trash',
      subtitle: 'Deleted items can be restored or removed permanently.',
      items: applyFilterAndSort(trashedItems),
      emptyIcon: Trash2,
      emptyTitle: 'Trash is empty',
      emptyDesc: 'Items moved to Trash appear here before permanent removal.',
      extraHeader:
        trashedItems.length > 0 ? (
          <button
            type="button"
            onClick={onRequestEmptyTrash}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/30 bg-surface px-3 py-2 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Empty Trash
          </button>
        ) : null,
    },
  };

  const config = viewConfigs[activeRoute];
  const EmptyIcon = config.emptyIcon;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">
            {config.title}
          </h1>
          <p className="mt-1 text-sm text-fg-muted">{config.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {config.extraHeader}
          {renderToolbar(true)}
        </div>
      </div>

      {activeRoute !== 'trash' && renderTagFilterStrip()}

      {config.items.length === 0 ? (
        <EmptyState
          icon={<EmptyIcon className="h-6 w-6" />}
          title={config.emptyTitle}
          description={config.emptyDesc}
          actionLabel={config.emptyAction}
          onAction={config.onEmptyAction}
        />
      ) : (
        renderCollection(config.items)
      )}
    </div>
  );
}
