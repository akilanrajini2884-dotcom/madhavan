import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Eraser, PenTool, Trash2 } from 'lucide-react';
import { db } from '../../lib/db';
import { generateId } from '../../lib/format';
import type { SignatureRecord } from '../../types/pdf';
import { Modal } from '../ui';

interface SignatureDrawerModalProps {
  open: boolean;
  onClose: () => void;
  onPlaceSignature: (signature: SignatureRecord) => void;
}

const SIG_COLORS = ['#0f172a', '#1e3a8a', '#4f46e5', '#dc2626'];

export function SignatureDrawerModal({
  open,
  onClose,
  onPlaceSignature,
}: SignatureDrawerModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [sigName, setSigName] = useState('');
  const [sigColor, setSigColor] = useState('#0f172a');
  const [sigSize, setSigSize] = useState(3);
  const [saved, setSaved] = useState<SignatureRecord[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function load() {
      const records = await db.signatures.orderBy('createdAt').reverse().toArray();
      if (!cancelled) setSaved(records);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const getPos = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    drawingRef.current = true;
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = sigSize * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    setHasInk(true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  const handleSaveAndPlace = async (placeImmediately: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    const dataUrl = canvas.toDataURL('image/png');
    const record: SignatureRecord = {
      id: generateId(),
      name: sigName.trim() || `Signature ${saved.length + 1}`,
      dataUrl,
      width: 240,
      height: 88,
      createdAt: new Date().toISOString(),
    };
    await db.signatures.put(record);
    setSaved((prev) => [record, ...prev]);
    setSigName('');
    clearCanvas();

    if (placeImmediately) {
      onPlaceSignature(record);
      onClose();
    }
  };

  const handleDeleteSaved = async (id: string) => {
    await db.signatures.delete(id);
    setSaved((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Signature Drawer"
      description="Draw a reusable signature saved locally in IndexedDB, then place it on any PDF or notebook page."
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!hasInk}
            onClick={() => void handleSaveAndPlace(false)}
            className="cursor-pointer rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
          >
            Save Only
          </button>
          <button
            type="button"
            disabled={!hasInk}
            onClick={() => void handleSaveAndPlace(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            Save &amp; Place
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Drawing Pad */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {SIG_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Signature color ${color}`}
                  onClick={() => setSigColor(color)}
                  style={{ backgroundColor: color }}
                  className={`h-5 w-5 cursor-pointer rounded-full border border-black/15 ${
                    sigColor === color ? 'ring-2 ring-accent ring-offset-1 ring-offset-surface' : ''
                  }`}
                />
              ))}
              <label className="ml-2 flex items-center gap-1.5 text-fg-muted">
                <span>Stroke</span>
                <input
                  type="range"
                  min={1.5}
                  max={6}
                  step={0.5}
                  value={sigSize}
                  onChange={(e) => setSigSize(Number(e.target.value))}
                  className="h-1.5 w-16 cursor-pointer accent-accent"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs text-fg-muted hover:bg-surface-muted hover:text-fg"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border-2 border-dashed border-border-strong bg-white">
            <canvas
              ref={canvasRef}
              width={900}
              height={320}
              onPointerDown={handleDown}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
              className="h-40 w-full touch-none cursor-crosshair"
            />
          </div>

          <input
            type="text"
            value={sigName}
            onChange={(e) => setSigName(e.target.value)}
            placeholder="Label (optional, e.g., Full Signature / Initials)"
            className="h-9 w-full rounded-lg border border-border bg-bg px-3 text-xs text-fg placeholder:text-fg-subtle focus:border-accent focus:outline-none"
          />
        </div>

        {/* Saved Signatures */}
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
            <PenTool className="h-3.5 w-3.5 text-accent" />
            <span>Saved Signatures ({saved.length})</span>
          </div>

          {saved.length === 0 ? (
            <p className="text-xs text-fg-subtle">
              Draw your signature above to reuse it across any document.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {saved.map((sig) => (
                <div
                  key={sig.id}
                  className="group flex items-center justify-between gap-2 rounded-xl border border-border bg-white p-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPlaceSignature(sig);
                      onClose();
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    title="Click to place signature on current page"
                  >
                    <img
                      src={sig.dataUrl}
                      alt={sig.name}
                      className="h-10 w-24 shrink-0 object-contain"
                    />
                    <span className="truncate text-xs font-medium text-slate-800 group-hover:text-indigo-600">
                      {sig.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sig.name}`}
                    onClick={() => void handleDeleteSaved(sig.id)}
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
