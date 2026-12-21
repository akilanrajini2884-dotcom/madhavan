import { useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Copy,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Page, PaperTemplate } from '../../types/notebook';
import { getPaperTemplateStyle } from './paperTemplates';

interface PageThumbnailsProps {
  pages: Page[];
  activePageId: string | null;
  onSelectPage: (pageId: string) => void;
  onAddPage: (template?: PaperTemplate) => void;
  onDuplicatePage: (pageId: string) => void;
  onRenamePage: (pageId: string, title: string) => void;
  onToggleBookmark: (pageId: string) => void;
  onReorderPages: (orderedPageIds: string[]) => void;
  onDeletePage: (pageId: string) => void;
}

export function PageThumbnails({
  pages,
  activePageId,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onRenamePage,
  onToggleBookmark,
  onReorderPages,
  onDeletePage,
}: PageThumbnailsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const startRename = (page: Page) => {
    setEditingId(page.id);
    setEditingTitle(page.title);
  };

  const commitRename = () => {
    if (editingId && editingTitle.trim()) {
      onRenamePage(editingId, editingTitle.trim());
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const moveByOffset = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= pages.length) return;
    const ids = pages.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    onReorderPages(ids);
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, pageId: string) => {
    setDraggedId(pageId);
    event.dataTransfer.setData('text/plain', pageId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = draggedId ?? event.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDropTargetId(null);
    if (!sourceId || sourceId === targetId) return;

    const ids = pages.map((p) => p.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    onReorderPages(ids);
  };

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-3.5 py-3">
        <div>
          <h2 className="text-xs font-semibold tracking-wide text-fg uppercase">
            Pages
          </h2>
          <p className="text-[11px] text-fg-subtle">
            {pages.length} {pages.length === 1 ? 'page' : 'pages'} · drag to reorder
          </p>
        </div>
        <button
          type="button"
          onClick={() => onAddPage()}
          title="Add page"
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg shadow-xs transition hover:bg-accent-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {pages.map((page, index) => {
          const isActive = page.id === activePageId;
          const isDropTarget = dropTargetId === page.id && draggedId !== page.id;

          return (
            <div
              key={page.id}
              draggable={editingId !== page.id}
              onDragStart={(e) => handleDragStart(e, page.id)}
              onDragOver={(e) => {
                e.preventDefault();
                if (dropTargetId !== page.id) setDropTargetId(page.id);
              }}
              onDragLeave={() => {
                if (dropTargetId === page.id) setDropTargetId(null);
              }}
              onDrop={(e) => handleDrop(e, page.id)}
              onDragEnd={() => {
                setDraggedId(null);
                setDropTargetId(null);
              }}
              onClick={() => onSelectPage(page.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPage(page.id);
                }
              }}
              className={`group rounded-xl border p-2 transition focus:ring-2 focus:ring-ring focus:outline-none ${
                isActive
                  ? 'border-accent bg-accent-soft/50 shadow-xs'
                  : 'border-border bg-bg/50 hover:border-border-strong'
              } ${isDropTarget ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''} ${
                draggedId === page.id ? 'opacity-50' : ''
              }`}
            >
              {/* Page Preview */}
              <div
                style={getPaperTemplateStyle(page.template)}
                className="relative h-28 w-full overflow-hidden rounded-lg border border-border bg-paper"
              >
                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-surface/90 px-1.5 py-0.5 text-[10px] font-semibold text-fg shadow-xs">
                  <GripVertical className="h-2.5 w-2.5 text-fg-subtle" />
                  {index + 1}
                </span>

                <button
                  type="button"
                  title={page.isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
                  aria-label={`Bookmark ${page.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleBookmark(page.id);
                  }}
                  className={`absolute top-1.5 right-1.5 cursor-pointer rounded-md bg-surface/90 p-1 shadow-xs transition ${
                    page.isBookmarked
                      ? 'text-amber-500'
                      : 'text-fg-subtle opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <Bookmark
                    className={`h-3 w-3 ${page.isBookmarked ? 'fill-amber-400' : ''}`}
                  />
                </button>

                <span className="absolute right-1.5 bottom-1.5 rounded bg-surface/85 px-1.5 py-0.5 text-[9px] font-medium text-fg-subtle capitalize">
                  {page.pdfPageNumber ? `PDF p.${page.pdfPageNumber}` : page.template}
                </span>
              </div>

              {/* Title / Rename */}
              <div className="mt-2 flex items-center justify-between gap-1">
                {editingId === page.id ? (
                  <div
                    className="flex flex-1 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      autoFocus
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="h-6 min-w-0 flex-1 rounded border border-accent bg-surface px-1.5 text-xs text-fg focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={commitRename}
                      aria-label="Save page name"
                      className="cursor-pointer rounded p-0.5 text-emerald-600 hover:bg-emerald-500/10"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="cursor-pointer rounded p-0.5 text-fg-subtle hover:bg-surface-muted"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="truncate text-xs font-medium text-fg">
                    {page.title}
                  </span>
                )}
              </div>

              {/* Controls */}
              {editingId !== page.id && (
                <div className="mt-1.5 flex items-center justify-between border-t border-border/60 pt-1.5">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      title="Move up"
                      aria-label={`Move ${page.title} up`}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveByOffset(index, -1);
                      }}
                      className="cursor-pointer rounded p-1 text-fg-subtle transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={index === pages.length - 1}
                      title="Move down"
                      aria-label={`Move ${page.title} down`}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveByOffset(index, 1);
                      }}
                      className="cursor-pointer rounded p-1 text-fg-subtle transition hover:bg-surface-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title="Rename page"
                      aria-label={`Rename ${page.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        startRename(page);
                      }}
                      className="cursor-pointer rounded p-1 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate page"
                      aria-label={`Duplicate ${page.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicatePage(page.id);
                      }}
                      className="cursor-pointer rounded p-1 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={pages.length <= 1}
                      title={
                        pages.length <= 1
                          ? 'A notebook must keep at least one page'
                          : 'Delete page'
                      }
                      aria-label={`Delete ${page.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePage(page.id);
                      }}
                      className="cursor-pointer rounded p-1 text-fg-subtle transition hover:bg-rose-500/10 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
