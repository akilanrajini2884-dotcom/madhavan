import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, RefreshCw } from 'lucide-react';
import { Modal } from '../ui';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string, width: number, height: number) => void;
}

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [ready, setReady] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment',
  );
  const [retryCount, setRetryCount] = useState(0);

  const releaseTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      releaseTracks();
      return;
    }

    let cancelled = false;

    async function connectCamera() {
      releaseTracks();
      await Promise.resolve();
      if (cancelled) return;

      setError(null);
      setReady(false);
      setStarting(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setStarting(false);
          setError(
            'Camera capture is not supported in this browser or context (HTTPS or localhost is required). Use “Upload Images” instead.',
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (!cancelled) {
          setReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera permission was denied. Allow camera access in your browser settings or upload an image file instead.'
              : err instanceof DOMException && err.name === 'NotFoundError'
                ? 'No camera device was detected on this system.'
                : err instanceof Error
                  ? `Could not access camera: ${err.message}`
                  : 'Camera could not be started.';
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setStarting(false);
        }
      }
    }

    void connectCamera();

    return () => {
      cancelled = true;
      releaseTracks();
    };
  }, [open, facingMode, retryCount, releaseTracks]);

  const handleClose = () => {
    releaseTracks();
    setReady(false);
    onClose();
  };

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    releaseTracks();
    setReady(false);
    onCapture(dataUrl, width, height);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Capture from Camera"
      description="Take a photo of handwritten notes, whiteboards, or documents."
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) =>
                prev === 'environment' ? 'user' : 'environment',
              )
            }
            disabled={starting || Boolean(error)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Switch Camera
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={handleCapture}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Camera className="h-4 w-4" />
            Capture Photo
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-fg">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <div className="space-y-2">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1 text-xs font-semibold text-fg hover:bg-surface-muted"
              >
                Retry Camera
              </button>
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full object-cover"
            />
            {starting && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-xs font-medium text-white">
                Requesting camera access…
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
