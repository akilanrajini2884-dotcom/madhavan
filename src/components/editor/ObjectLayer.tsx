import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Copy, Download, PenTool, Trash2 } from 'lucide-react';
import type { ImageObject } from '../../types/canvas';

interface ObjectLayerProps {
  images: ImageObject[];
  selectedImageId: string | null;
  interactive: boolean;
  zoom: number;
  stageOriginX: number;
  stageOriginY: number;
  onSelectImage: (id: string | null) => void;
  onUpdateImage: (image: ImageObject, persist?: boolean) => void;
  onOpenMarkup: (image: ImageObject) => void;
  onExportImage?: (image: ImageObject) => void;
  onDuplicateImage?: (image: ImageObject) => void;
  onDeleteImage?: (image: ImageObject) => void;
}

type DragMode =
  | 'move'
  | 'resize-nw'
  | 'resize-ne'
  | 'resize-sw'
  | 'resize-se'
  | 'rotate';

export function ObjectLayer({
  images,
  selectedImageId,
  interactive,
  zoom,
  stageOriginX,
  stageOriginY,
  onSelectImage,
  onUpdateImage,
  onOpenMarkup,
  onExportImage,
  onDuplicateImage,
  onDeleteImage,
}: ObjectLayerProps) {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    image: ImageObject;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [contextMenu]);

  const dragRef = useRef<{
    mode: DragMode;
    image: ImageObject;
    startClientX: number;
    startClientY: number;
    startAngle: number;
    centerClientX: number;
    centerClientY: number;
  } | null>(null);

  if (images.length === 0) return null;

  const sorted = [...images].sort((a, b) => a.zIndex - b.zIndex);

  const beginDrag = (
    event: ReactPointerEvent,
    image: ImageObject,
    mode: DragMode,
  ) => {
    if (!interactive) return;
    event.stopPropagation();
    onSelectImage(image.id);

    const parentRect = event.currentTarget
      .closest('[data-canvas-root="true"]')
      ?.getBoundingClientRect();
    const cx =
      (parentRect?.left ?? 0) +
      stageOriginX +
      (image.x + image.width / 2) * zoom;
    const cy =
      (parentRect?.top ?? 0) +
      stageOriginY +
      (image.y + image.height / 2) * zoom;

    dragRef.current = {
      mode,
      image: { ...image },
      startClientX: event.clientX,
      startClientY: event.clientY,
      startAngle: Math.atan2(event.clientY - cy, event.clientX - cx),
      centerClientX: cx,
      centerClientY: cy,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleMove = (event: ReactPointerEvent) => {
    const session = dragRef.current;
    if (!session) return;
    event.stopPropagation();

    const dx = (event.clientX - session.startClientX) / zoom;
    const dy = (event.clientY - session.startClientY) / zoom;
    const orig = session.image;

    if (session.mode === 'move') {
      onUpdateImage({ ...orig, x: orig.x + dx, y: orig.y + dy }, false);
      return;
    }

    if (session.mode === 'rotate') {
      const currentAngle = Math.atan2(
        event.clientY - session.centerClientY,
        event.clientX - session.centerClientX,
      );
      const degDelta = ((currentAngle - session.startAngle) * 180) / Math.PI;
      onUpdateImage(
        { ...orig, rotation: Math.round(orig.rotation + degDelta) },
        false,
      );
      return;
    }

    // Corner resize handles
    let nextX = orig.x;
    let nextY = orig.y;
    let nextW = orig.width;
    let nextH = orig.height;

    if (session.mode === 'resize-se') {
      nextW = Math.max(48, orig.width + dx);
      nextH = Math.max(48, orig.height + dy);
    } else if (session.mode === 'resize-sw') {
      nextW = Math.max(48, orig.width - dx);
      nextX = orig.x + (orig.width - nextW);
      nextH = Math.max(48, orig.height + dy);
    } else if (session.mode === 'resize-ne') {
      nextW = Math.max(48, orig.width + dx);
      nextH = Math.max(48, orig.height - dy);
      nextY = orig.y + (orig.height - nextH);
    } else if (session.mode === 'resize-nw') {
      nextW = Math.max(48, orig.width - dx);
      nextX = orig.x + (orig.width - nextW);
      nextH = Math.max(48, orig.height - dy);
      nextY = orig.y + (orig.height - nextH);
    }

    onUpdateImage(
      { ...orig, x: nextX, y: nextY, width: nextW, height: nextH },
      false,
    );
  };

  const endDrag = (event: ReactPointerEvent) => {
    const session = dragRef.current;
    if (!session) return;
    event.stopPropagation();
    dragRef.current = null;
    const latest = images.find((img) => img.id === session.image.id);
    if (latest) {
      onUpdateImage({ ...latest, updatedAt: new Date().toISOString() }, true);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className={`absolute inset-0 overflow-hidden ${
        interactive ? 'pointer-events-none z-[15]' : 'pointer-events-none z-[1]'
      }`}
    >
      {sorted.map((img) => {
        const isSelected = interactive && selectedImageId === img.id;
        const borderWidth = img.borderWidth ?? 0;
        const borderColor = img.borderColor ?? '#0f172a';
        const scaleX = img.flipX ? -1 : 1;
        const scaleY = img.flipY ? -1 : 1;

        return (
          <div
            key={img.id}
            style={{
              left: `${stageOriginX + img.x * zoom}px`,
              top: `${stageOriginY + img.y * zoom}px`,
              width: `${img.width * zoom}px`,
              height: `${img.height * zoom}px`,
              transform: `rotate(${img.rotation}deg)`,
              transformOrigin: 'center center',
            }}
            onPointerDown={(e) => beginDrag(e, img, 'move')}
            onPointerMove={handleMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onContextMenu={(e) => {
              if (!interactive) return;
              e.preventDefault();
              e.stopPropagation();
              onSelectImage(img.id);
              setContextMenu({ x: e.clientX, y: e.clientY, image: img });
            }}
            className={`absolute ${
              interactive
                ? 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            } ${isSelected ? 'ring-2 ring-accent ring-offset-2 ring-offset-transparent' : ''}`}
          >
            <img
              src={img.src}
              alt={img.alt ?? 'Canvas image'}
              draggable={false}
              style={{
                opacity: Math.max(0.05, Math.min(1, img.opacity)),
                transform: `scale(${scaleX}, ${scaleY})`,
                borderWidth: `${borderWidth * zoom}px`,
                borderStyle: borderWidth > 0 ? 'solid' : 'none',
                borderColor,
              }}
              className="h-full w-full rounded-sm object-fill select-none"
            />

            {isSelected && (
              <>
                {/* Apple Notes-style floating Mark Up pill right on selected image */}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMarkup(img);
                  }}
                  title="Mark Up image"
                  className="absolute right-2 bottom-2 z-20 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-xs transition hover:bg-slate-950"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>Mark Up</span>
                </button>

                <div className="pointer-events-none absolute -top-4 left-1/2 h-4 w-px -translate-x-1/2 bg-accent" />
                <button
                  type="button"
                  title="Drag to rotate"
                  aria-label="Rotate image"
                  onPointerDown={(e) => beginDrag(e, img, 'rotate')}
                  onPointerMove={handleMove}
                  onPointerUp={endDrag}
                  className="absolute -top-8 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border-2 border-accent bg-surface shadow-sm"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                </button>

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
                    onPointerDown={(e) => beginDrag(e, img, handle.id)}
                    onPointerMove={handleMove}
                    onPointerUp={endDrag}
                    className={`absolute h-3 w-3 rounded-sm border-2 border-accent bg-surface shadow-xs ${handle.cls}`}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}

      {/* Right-click context menu on selected image */}
      {contextMenu && (
        <div
          style={{
            left: `${Math.min(contextMenu.x, window.innerWidth - 190)}px`,
            top: `${Math.min(contextMenu.y, window.innerHeight - 180)}px`,
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="pointer-events-auto fixed z-[80] w-44 rounded-xl border border-border bg-surface p-1.5 text-xs shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              onOpenMarkup(contextMenu.image);
              setContextMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-fg hover:bg-surface-muted"
          >
            <PenTool className="h-3.5 w-3.5 text-amber-500" />
            Mark Up
          </button>
          {onExportImage && (
            <button
              type="button"
              onClick={() => {
                onExportImage(contextMenu.image);
                setContextMenu(null);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-fg hover:bg-surface-muted"
            >
              <Download className="h-3.5 w-3.5 text-accent" />
              Export Image…
            </button>
          )}
          {onDuplicateImage && (
            <button
              type="button"
              onClick={() => {
                onDuplicateImage(contextMenu.image);
                setContextMenu(null);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-fg hover:bg-surface-muted"
            >
              <Copy className="h-3.5 w-3.5 text-fg-muted" />
              Duplicate
            </button>
          )}
          {onDeleteImage && (
            <button
              type="button"
              onClick={() => {
                onDeleteImage(contextMenu.image);
                setContextMenu(null);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}
