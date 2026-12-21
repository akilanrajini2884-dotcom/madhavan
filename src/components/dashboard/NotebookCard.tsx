import { type CSSProperties, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Archive,
  ArchiveRestore,
  Copy,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { formatRelativeTime } from '../../lib/format';
import type { Notebook, Tag } from '../../types/notebook';

interface NotebookCardProps {
  notebook: Notebook;
  folderName?: string;
  tags?: Tag[];
  viewMode?: 'grid' | 'list';
  draggable?: boolean;
  onOpen: (notebook: Notebook) => void;
  onToggleFavorite: (notebook: Notebook) => void;
  onToggleShared?: (notebook: Notebook) => void;
  onRename: (notebook: Notebook) => void;
  onDuplicate: (notebook: Notebook) => void;
  onMove?: (notebook: Notebook) => void;
  onToggleArchive: (notebook: Notebook) => void;
  onMoveToTrash: (notebook: Notebook) => void;
  onRestore?: (notebook: Notebook) => void;
  onDeletePermanently?: (notebook: Notebook) => void;
}

function getCoverStyle(notebook: Notebook): CSSProperties {
  const base = notebook.coverColor || '#4f46e5';

  switch (notebook.coverPattern) {
    case 'gradient':
      return {
        background: `linear-gradient(135deg, ${base} 0%, color-mix(in srgb, ${base} 65%, #0f172a) 100%)`,
      };
    case 'grid':
      return {
        backgroundColor: base,
        backgroundImage:
          'linear-gradient(rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.16) 1px, transparent 1px)',
        backgroundSize: '18px 18px',
      };
    case 'lined':
      return {
        backgroundColor: base,
        backgroundImage:
          'repeating-linear-gradient(to bottom, transparent 0px, transparent 19px, rgba(255,255,255,0.2) 20px)',
      };
    case 'minimal':
      return {
        backgroundColor: base,
        backgroundImage:
          'radial-gradient(circle at 82% 24%, rgba(255,255,255,0.22) 0%, transparent 45%)',
      };
    case 'solid':
    default:
      return { backgroundColor: base };
  }
}

export function NotebookCard({
  notebook,
  folderName,
  tags = [],
  viewMode = 'grid',
  draggable = true,
  onOpen,
  onToggleFavorite,
  onToggleShared,
  onRename,
  onDuplicate,
  onMove,
  onToggleArchive,
  onMoveToTrash,
  onRestore,
  onDeletePermanently,
}: NotebookCardProps) {
  const isFavorite = Boolean(notebook.isFavorite ?? notebook.isPinned);
  const isNote = notebook.kind === 'note';
  const isTrashed = Boolean(notebook.isTrashed);
  const timestamp = notebook.lastOpenedAt ?? notebook.updatedAt;

  const stopAndRun = (event: React.MouseEvent, callback: () => void) => {
    event.stopPropagation();
    callback();
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    if (isTrashed) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData('application/x-inkflow-notebook', notebook.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const renderTags = () => {
    if (tags.length === 0) return null;
    return (
      <div className="mt-2 flex flex-wrap gap-1">
        {tags.slice(0, 3).map((tag) => (
          <span
            key={tag.id}
            style={{
              backgroundColor: `${tag.color}1c`,
              color: tag.color,
            }}
            className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold"
          >
            {tag.name}
          </span>
        ))}
        {tags.length > 3 && (
          <span className="rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle">
            +{tags.length - 3}
          </span>
        )}
      </div>
    );
  };

  if (viewMode === 'list') {
    return (
      <div
        draggable={draggable && !isTrashed}
        onDragStart={handleDragStart}
      >
        <motion.div
          layout
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.18 }}
          onClick={() => onOpen(notebook)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpen(notebook);
            }
          }}
          className="group flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/92 px-4 py-3 backdrop-blur-md transition hover:border-border-strong hover:bg-surface focus:ring-2 focus:ring-ring focus:outline-none"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div
              style={getCoverStyle(notebook)}
              className="flex h-10 w-8 shrink-0 items-center justify-center rounded-md border border-black/10 text-white shadow-xs"
            >
              {isNote && <FileText className="h-3.5 w-3.5 opacity-90" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-fg">
                  {notebook.title}
                </p>
                {isFavorite && !isTrashed && (
                  <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                )}
                {notebook.isShared && !isTrashed && (
                  <Users className="h-3.5 w-3.5 shrink-0 text-accent" />
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
                <span className="capitalize">{notebook.defaultTemplate}</span>
                <span>·</span>
                <span>
                  {notebook.pageCount}{' '}
                  {notebook.pageCount === 1 ? 'page' : 'pages'}
                </span>
                {folderName && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <FolderIcon className="h-3 w-3" />
                      {folderName}
                    </span>
                  </>
                )}
                <span>·</span>
                <span>{formatRelativeTime(timestamp)}</span>
              </div>
              {renderTags()}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            {isTrashed ? (
              <>
                <button
                  type="button"
                  title="Restore"
                  aria-label={`Restore ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onRestore?.(notebook))}
                  className="cursor-pointer rounded-lg p-1.5 text-fg-muted transition hover:bg-accent-soft hover:text-accent"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Delete permanently"
                  aria-label={`Delete ${notebook.title} permanently`}
                  onClick={(e) =>
                    stopAndRun(e, () => onDeletePermanently?.(notebook))
                  }
                  className="cursor-pointer rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  title={isFavorite ? 'Remove favorite' : 'Add to favorites'}
                  aria-label={`Toggle favorite for ${notebook.title}`}
                  onClick={(e) =>
                    stopAndRun(e, () => onToggleFavorite(notebook))
                  }
                  className={`cursor-pointer rounded-lg p-1.5 transition hover:bg-surface-muted ${
                    isFavorite
                      ? 'text-amber-400'
                      : 'text-fg-subtle hover:text-fg'
                  }`}
                >
                  <Star
                    className={`h-4 w-4 ${isFavorite ? 'fill-amber-400' : ''}`}
                  />
                </button>
                {onToggleShared && (
                  <button
                    type="button"
                    title={notebook.isShared ? 'Unshare' : 'Mark as shared'}
                    aria-label={`Toggle share for ${notebook.title}`}
                    onClick={(e) =>
                      stopAndRun(e, () => onToggleShared(notebook))
                    }
                    className={`cursor-pointer rounded-lg p-1.5 transition hover:bg-surface-muted ${
                      notebook.isShared
                        ? 'text-accent'
                        : 'text-fg-subtle hover:text-fg'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                  </button>
                )}
                {onMove && (
                  <button
                    type="button"
                    title="Move to folder"
                    aria-label={`Move ${notebook.title} to folder`}
                    onClick={(e) => stopAndRun(e, () => onMove(notebook))}
                    className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                  >
                    <FolderInput className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onRename(notebook))}
                  className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Duplicate"
                  aria-label={`Duplicate ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onDuplicate(notebook))}
                  className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title={notebook.isArchived ? 'Unarchive' : 'Archive'}
                  aria-label={`${notebook.isArchived ? 'Unarchive' : 'Archive'} ${notebook.title}`}
                  onClick={(e) =>
                    stopAndRun(e, () => onToggleArchive(notebook))
                  }
                  className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                >
                  {notebook.isArchived ? (
                    <ArchiveRestore className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  title="Move to Trash"
                  aria-label={`Move ${notebook.title} to trash`}
                  onClick={(e) => stopAndRun(e, () => onMoveToTrash(notebook))}
                  className="cursor-pointer rounded-lg p-1.5 text-fg-subtle transition hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div
      draggable={draggable && !isTrashed}
      onDragStart={handleDragStart}
      className="h-full"
    >
      <motion.article
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        whileHover={{ y: -3 }}
        transition={{ duration: 0.2 }}
        onClick={() => onOpen(notebook)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(notebook);
          }
        }}
        className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-surface/92 shadow-sm backdrop-blur-md transition hover:border-border-strong hover:bg-surface hover:shadow-md focus:ring-2 focus:ring-ring focus:outline-none"
      >
        <div
          style={getCoverStyle(notebook)}
          className="relative h-36 w-full overflow-hidden p-3.5 text-white"
        >
          {!isNote && (
            <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-black/15" />
          )}

          <div className="relative z-10 flex items-center justify-between gap-2 pl-2">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase backdrop-blur-xs">
                {isNote ? 'Note' : notebook.defaultTemplate}
              </span>
              {notebook.isShared && !isTrashed && (
                <span
                  title="Shared"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/25 backdrop-blur-xs"
                >
                  <Users className="h-3 w-3" />
                </span>
              )}
            </div>

            {!isTrashed && (
              <button
                type="button"
                title={isFavorite ? 'Remove favorite' : 'Add to favorites'}
                aria-label={`Toggle favorite for ${notebook.title}`}
                onClick={(e) => stopAndRun(e, () => onToggleFavorite(notebook))}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/25 backdrop-blur-xs transition hover:bg-black/40 ${
                  isFavorite
                    ? 'text-amber-300 opacity-100'
                    : 'text-white/85 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${isFavorite ? 'fill-amber-300' : ''}`}
                />
              </button>
            )}
          </div>

          {isNote && (
            <div className="relative z-10 mt-6 ml-2 flex items-center gap-2 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs backdrop-blur-xs">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-medium">Quick Note</span>
            </div>
          )}

          {/* Hover actions */}
          <div className="absolute right-2.5 bottom-2.5 left-4 z-10 flex items-center justify-end gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            {isTrashed ? (
              <>
                <button
                  type="button"
                  title="Restore"
                  aria-label={`Restore ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onRestore?.(notebook))}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/45 text-white backdrop-blur-xs transition hover:bg-emerald-600"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete permanently"
                  aria-label={`Delete ${notebook.title} permanently`}
                  onClick={(e) =>
                    stopAndRun(e, () => onDeletePermanently?.(notebook))
                  }
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/45 text-white backdrop-blur-xs transition hover:bg-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                {onMove && (
                  <button
                    type="button"
                    title="Move to folder"
                    aria-label={`Move ${notebook.title} to folder`}
                    onClick={(e) => stopAndRun(e, () => onMove(notebook))}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-xs transition hover:bg-black/65"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onRename(notebook))}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-xs transition hover:bg-black/65"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Duplicate"
                  aria-label={`Duplicate ${notebook.title}`}
                  onClick={(e) => stopAndRun(e, () => onDuplicate(notebook))}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-xs transition hover:bg-black/65"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={notebook.isArchived ? 'Unarchive' : 'Archive'}
                  aria-label={`${notebook.isArchived ? 'Unarchive' : 'Archive'} ${notebook.title}`}
                  onClick={(e) =>
                    stopAndRun(e, () => onToggleArchive(notebook))
                  }
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-xs transition hover:bg-black/65"
                >
                  {notebook.isArchived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  title="Move to Trash"
                  aria-label={`Move ${notebook.title} to trash`}
                  onClick={(e) => stopAndRun(e, () => onMoveToTrash(notebook))}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-xs transition hover:bg-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between p-3.5">
          <div>
            <h3 className="truncate text-sm font-semibold text-fg">
              {notebook.title}
            </h3>
            {folderName && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs text-fg-subtle">
                <FolderIcon className="h-3 w-3" />
                <span className="truncate">{folderName}</span>
              </div>
            )}
            {renderTags()}
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-fg-subtle">
            <span>
              {notebook.pageCount} {notebook.pageCount === 1 ? 'page' : 'pages'}
            </span>
            <span>{formatRelativeTime(timestamp)}</span>
          </div>
        </div>
      </motion.article>
    </div>
  );
}
