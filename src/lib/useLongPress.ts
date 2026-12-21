import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface UseLongPressOptions {
  delayMs?: number;
  moveThresholdPx?: number;
  onShortPress: () => void;
  onLongPress: () => void;
}

/**
 * Reliable cross-device long-press hook (touch, stylus, mouse).
 * - Short tap fires `onShortPress`.
 * - Holding ~500ms without moving >10px fires `onLongPress` and suppresses the tap.
 * - Cancels cleanly on pointer move, cancel, or leave so scrolling never triggers it.
 */
export function useLongPress({
  delayMs = 500,
  moveThresholdPx = 10,
  onShortPress,
  onLongPress,
}: UseLongPressOptions) {
  const [isPressing, setIsPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPressing(false);
    startPosRef.current = null;
    activePointerIdRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      clearTimer();
      longPressedRef.current = false;
      activePointerIdRef.current = event.pointerId;
      startPosRef.current = { x: event.clientX, y: event.clientY };
      setIsPressing(true);

      timerRef.current = window.setTimeout(() => {
        longPressedRef.current = true;
        timerRef.current = null;
        setIsPressing(false);
        onLongPress();
      }, delayMs);
    },
    [clearTimer, delayMs, onLongPress],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (activePointerIdRef.current !== event.pointerId || !startPosRef.current) {
        return;
      }
      const dist = Math.hypot(
        event.clientX - startPosRef.current.x,
        event.clientY - startPosRef.current.y,
      );
      if (dist > moveThresholdPx) {
        clearTimer();
      }
    },
    [clearTimer, moveThresholdPx],
  );

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (activePointerIdRef.current !== event.pointerId) return;
      const wasLongPress = longPressedRef.current;
      clearTimer();
      if (!wasLongPress) {
        onShortPress();
      }
    },
    [clearTimer, onShortPress],
  );

  const onPointerCancel = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onPointerLeave = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onContextMenu = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    // Prevent native OS context menu when holding Live Text icon on touch devices
    event.preventDefault();
  }, []);

  return {
    isPressing,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
      onContextMenu,
    },
  };
}
