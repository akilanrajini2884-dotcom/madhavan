import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { MessageSquare, Trash2, X } from 'lucide-react';
import { generateId } from '../../lib/format';
import type { PdfDocumentProxy } from '../../services/pdfService';
import type {
  PdfAnnotation,
  PdfAnnotationKind,
} from '../../types/pdf';

interface PdfLayerProps {
  pageId: string;
  pdfDoc: PdfDocumentProxy | null;
  pdfPageNumber: number | null;
  pageWidth: number;
  pageHeight: number;
  zoom: number;
  stageOriginX: number;
  stageOriginY: number;
  annotations: PdfAnnotation[];
  interactive: boolean;
  activeAnnotationKind: PdfAnnotationKind;
  activeColor: string;
  activeOpacity: number;
  onAddAnnotation: (ann: PdfAnnotation) => void;
  onUpdateAnnotation: (ann: PdfAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
}

export function PdfLayer({
  pageId,
  pdfDoc,
  pdfPageNumber,
  pageWidth,
  pageHeight,
  zoom,
  stageOriginX,
  stageOriginY,
  annotations,
  interactive,
  activeAnnotationKind,
  activeColor,
  activeOpacity,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
}: PdfLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [draftBox, setDraftBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Render crisp PDF page bitmap whenever document, page number, or zoom bucket changes
  useEffect(() => {
    if (!pdfDoc || !pdfPageNumber || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      if (!pdfDoc || !pdfPageNumber || !canvasRef.current) return;
      const page = await pdfDoc.getPage(pdfPageNumber);
      if (cancelled || !canvasRef.current) return;

      // Render at capped crisp resolution scaled to current zoom
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = (pageWidth / Math.max(1, baseViewport.width)) * Math.min(2.2, Math.max(1, zoom));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: targetScale * dpr });

      const canvas = canvasRef.current;
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      renderTask = page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      });

      try {
        await renderTask.promise;
      } catch {
        // Expected when cancelled during rapid zoom/page switch
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pdfPageNumber, pageWidth, zoom]);

  const toLocal = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / zoom,
      y: (event.clientY - rect.top) / zoom,
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive || event.button !== 0) return;
    event.stopPropagation();
    const pt = toLocal(event);

    if (activeAnnotationKind === 'comment') {
      const now = new Date().toISOString();
      const ann: PdfAnnotation = {
        id: generateId(),
        pageId,
        kind: 'comment',
        x: pt.x - 12,
        y: pt.y - 12,
        width: 24,
        height: 24,
        color: activeColor,
        opacity: 1,
        text: '',
        createdAt: now,
        updatedAt: now,
      };
      onAddAnnotation(ann);
      setOpenCommentId(ann.id);
      return;
    }

    dragStartRef.current = pt;
    setDraftBox({ x: pt.x, y: pt.y, width: 0, height: 0 });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    event.stopPropagation();
    const pt = toLocal(event);
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    setDraftBox({
      x: Math.min(sx, pt.x),
      y: Math.min(sy, pt.y),
      width: Math.abs(pt.x - sx),
      height: Math.abs(pt.y - sy),
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    event.stopPropagation();
    const box = draftBox;
    dragStartRef.current = null;
    setDraftBox(null);

    if (box && box.width >= 10 && box.height >= 4) {
      const now = new Date().toISOString();
      const ann: PdfAnnotation = {
        id: generateId(),
        pageId,
        kind: activeAnnotationKind,
        x: box.x,
        y: box.y,
        width: box.width,
        height: Math.max(activeAnnotationKind === 'highlight' ? 14 : 6, box.height),
        color: activeColor,
        opacity: activeOpacity,
        createdAt: now,
        updatedAt: now,
      };
      onAddAnnotation(ann);
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <>
      {/* PDF Rendered Background Canvas */}
      {pdfDoc && pdfPageNumber && (
        <div
          style={{
            transform: `translate(${stageOriginX}px, ${stageOriginY}px) scale(${zoom})`,
            transformOrigin: '0 0',
            width: `${pageWidth}px`,
            height: `${pageHeight}px`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-[0] overflow-hidden rounded-lg bg-white shadow-md"
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
          />
        </div>
      )}

      {/* PDF Annotation Overlays (Highlight / Underline / Strikethrough / Comment Pins) */}
      <div
        style={{
          left: `${stageOriginX}px`,
          top: `${stageOriginY}px`,
          width: `${pageWidth * zoom}px`,
          height: `${pageHeight * zoom}px`,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`absolute ${
          interactive
            ? 'pointer-events-auto z-[14] cursor-crosshair'
            : 'pointer-events-none z-[4]'
        }`}
      >
        {annotations.map((ann) => {
          if (ann.kind === 'comment') {
            const isOpen = openCommentId === ann.id;
            return (
              <div
                key={ann.id}
                style={{
                  left: `${ann.x * zoom}px`,
                  top: `${ann.y * zoom}px`,
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute z-20"
              >
                <button
                  type="button"
                  title={ann.text || 'Sticky comment (click to edit)'}
                  onClick={() => setOpenCommentId(isOpen ? null : ann.id)}
                  style={{ backgroundColor: ann.color || '#f59e0b' }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white text-white shadow-md transition hover:scale-110"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                </button>

                {isOpen && (
                  <div className="mt-1.5 w-60 rounded-xl border border-border bg-surface p-2.5 shadow-xl">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-fg">
                      <span>Comment Note</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Delete comment"
                          onClick={() => {
                            setOpenCommentId(null);
                            onDeleteAnnotation(ann.id);
                          }}
                          className="cursor-pointer rounded p-0.5 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Close comment"
                          onClick={() => setOpenCommentId(null)}
                          className="cursor-pointer rounded p-0.5 text-fg-subtle hover:bg-surface-muted"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      autoFocus
                      rows={3}
                      value={ann.text ?? ''}
                      onChange={(e) =>
                        onUpdateAnnotation({
                          ...ann,
                          text: e.target.value,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      placeholder="Write a review comment…"
                      className="w-full rounded-lg border border-border bg-bg p-2 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
                    />
                  </div>
                )}
              </div>
            );
          }

          if (ann.kind === 'highlight') {
            return (
              <div
                key={ann.id}
                style={{
                  left: `${ann.x * zoom}px`,
                  top: `${ann.y * zoom}px`,
                  width: `${ann.width * zoom}px`,
                  height: `${ann.height * zoom}px`,
                  backgroundColor: ann.color,
                  opacity: ann.opacity,
                }}
                onClick={(e) => {
                  if (!interactive) return;
                  e.stopPropagation();
                  onDeleteAnnotation(ann.id);
                }}
                title={interactive ? 'Click to remove highlight' : undefined}
                className={`absolute rounded-xs mix-blend-multiply ${
                  interactive ? 'pointer-events-auto cursor-pointer hover:ring-1 hover:ring-rose-500' : ''
                }`}
              />
            );
          }

          if (ann.kind === 'underline') {
            return (
              <div
                key={ann.id}
                style={{
                  left: `${ann.x * zoom}px`,
                  top: `${(ann.y + ann.height) * zoom}px`,
                  width: `${ann.width * zoom}px`,
                  height: `${Math.max(2, 2.5 * zoom)}px`,
                  backgroundColor: ann.color,
                  opacity: ann.opacity,
                }}
                onClick={(e) => {
                  if (!interactive) return;
                  e.stopPropagation();
                  onDeleteAnnotation(ann.id);
                }}
                title={interactive ? 'Click to remove underline' : undefined}
                className={`absolute ${
                  interactive ? 'pointer-events-auto cursor-pointer hover:ring-1 hover:ring-rose-500' : ''
                }`}
              />
            );
          }

          // Strikethrough
          return (
            <div
              key={ann.id}
              style={{
                left: `${ann.x * zoom}px`,
                top: `${(ann.y + ann.height / 2) * zoom}px`,
                width: `${ann.width * zoom}px`,
                height: `${Math.max(2, 2.5 * zoom)}px`,
                backgroundColor: ann.color,
                opacity: ann.opacity,
              }}
              onClick={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                onDeleteAnnotation(ann.id);
              }}
              title={interactive ? 'Click to remove strikethrough' : undefined}
              className={`absolute ${
                interactive ? 'pointer-events-auto cursor-pointer hover:ring-1 hover:ring-rose-500' : ''
              }`}
            />
          );
        })}

        {/* Live drag-box preview */}
        {draftBox && (
          <div
            style={{
              left: `${draftBox.x * zoom}px`,
              top: `${draftBox.y * zoom}px`,
              width: `${draftBox.width * zoom}px`,
              height: `${Math.max(4, draftBox.height) * zoom}px`,
              backgroundColor:
                activeAnnotationKind === 'highlight'
                  ? activeColor
                  : 'transparent',
              opacity: activeAnnotationKind === 'highlight' ? activeOpacity : 1,
              borderBottom:
                activeAnnotationKind === 'underline'
                  ? `2.5px solid ${activeColor}`
                  : undefined,
              borderTop:
                activeAnnotationKind === 'strikethrough'
                  ? `2.5px dashed ${activeColor}`
                  : undefined,
            }}
            className="pointer-events-none absolute rounded-xs border border-accent/60"
          />
        )}
      </div>
    </>
  );
}
