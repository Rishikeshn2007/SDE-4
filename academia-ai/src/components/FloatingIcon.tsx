import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

interface Props {
  onOpen: () => void;
  shortcutLabel?: string | null;
}

const DRAG_THRESHOLD_PX = 5;

export function FloatingIcon({ onOpen, shortcutLabel }: Props) {
  const gesture = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const lastPointerInteraction = useRef(0);
  const [dragging, setDragging] = useState(false);

  const finishDrag = () => {
    if (!gesture.current) return;
    gesture.current = null;
    setDragging(false);
    window.academia?.dragEnd();
  };

  useEffect(() => {
    const onBlur = () => finishDrag();
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    gesture.current = { pointerId: e.pointerId, startX: e.screenX, startY: e.screenY, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable on this input device.
    }
    window.academia?.dragPrepare();
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (e.buttons === 0) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      finishDrag();
      return;
    }
    if (!g.moved) {
      if (Math.hypot(e.screenX - g.startX, e.screenY - g.startY) < DRAG_THRESHOLD_PX) return;
      g.moved = true;
      setDragging(true);
      window.academia?.dragStart();
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasClick = !g.moved;
    lastPointerInteraction.current = Date.now();
    finishDrag();
    if (wasClick) onOpen();
  };

  const handlePointerCancel = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    lastPointerInteraction.current = Date.now();
    finishDrag();
  };

  const handleClick = () => {
    // Fallback for keyboard (Enter/Space) or tap-to-click drivers if pointerup didn't handle it.
    if (Date.now() - lastPointerInteraction.current < 350) return;
    onOpen();
  };

  const tooltip = shortcutLabel
    ? `Open Alexa (${shortcutLabel}) • Drag to move`
    : 'Open Alexa • Drag to move';

  return (
    <div className="floating-icon-shell">
      <button
        type="button"
        className={`floating-icon ${dragging ? 'dragging' : ''}`}
        aria-label="Open Alexa"
        title={tooltip}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={handleClick}
      >
        <span className="sparkle" aria-hidden="true">&#10022;</span>
      </button>
    </div>
  );
}
