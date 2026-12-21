import { useState } from 'react';
import { Crop } from 'lucide-react';
import type { ImageObject } from '../../types/canvas';
import { Modal } from '../ui';

interface ImageCropModalProps {
  open: boolean;
  image: ImageObject | null;
  onClose: () => void;
  onApplyCrop: (
    croppedDataUrl: string,
    width: number,
    height: number,
  ) => void;
}

export function ImageCropModal({
  open,
  image,
  onClose,
  onApplyCrop,
}: ImageCropModalProps) {
  // Crop edges in percentages (0–45%)
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(0);
  const [top, setTop] = useState(0);
  const [bottom, setBottom] = useState(0);

  if (!image) return null;

  const cropWidthPct = Math.max(10, 100 - left - right);
  const cropHeightPct = Math.max(10, 100 - top - bottom);

  const handleApply = () => {
    const img = new Image();
    img.onload = () => {
      const sx = (left / 100) * img.naturalWidth;
      const sy = (top / 100) * img.naturalHeight;
      const sw = Math.max(16, (cropWidthPct / 100) * img.naturalWidth);
      const sh = Math.max(16, (cropHeightPct / 100) * img.naturalHeight);

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(sw);
      canvas.height = Math.round(sh);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      onApplyCrop(canvas.toDataURL('image/png'), canvas.width, canvas.height);
      onClose();
    };
    img.src = image.src;
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Crop Image"
      description="Trim edges using the sliders — preview updates live."
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              setLeft(0);
              setRight(0);
              setTop(0);
              setBottom(0);
            }}
            className="mr-auto cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg-muted hover:text-fg"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover"
          >
            <Crop className="h-4 w-4" />
            Apply Crop
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="relative mx-auto flex max-h-72 items-center justify-center overflow-hidden rounded-xl border border-border bg-slate-950/90 p-2">
          <div className="relative inline-block max-h-64 max-w-full">
            <img
              src={image.src}
              alt={image.alt ?? 'Crop preview'}
              className="block max-h-64 max-w-full object-contain opacity-45"
            />
            <div
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: `${cropWidthPct}%`,
                height: `${cropHeightPct}%`,
              }}
              className="pointer-events-none absolute overflow-hidden border-2 border-accent shadow-lg"
            >
              <img
                src={image.src}
                alt=""
                style={{
                  position: 'absolute',
                  left: `-${(left / cropWidthPct) * 100}%`,
                  top: `-${(top / cropHeightPct) * 100}%`,
                  width: `${(100 / cropWidthPct) * 100}%`,
                  height: `${(100 / cropHeightPct) * 100}%`,
                  maxWidth: 'none',
                }}
              />
            </div>
          </div>
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-12">Left</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, 90 - right)}
              value={left}
              onChange={(e) => setLeft(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-fg">{left}%</span>
          </label>
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-12">Right</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, 90 - left)}
              value={right}
              onChange={(e) => setRight(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-fg">{right}%</span>
          </label>
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-12">Top</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, 90 - bottom)}
              value={top}
              onChange={(e) => setTop(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-fg">{top}%</span>
          </label>
          <label className="flex items-center gap-2 text-fg-muted">
            <span className="w-12">Bottom</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, 90 - top)}
              value={bottom}
              onChange={(e) => setBottom(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-accent"
            />
            <span className="w-8 text-right font-mono text-fg">{bottom}%</span>
          </label>
        </div>
      </div>
    </Modal>
  );
}
