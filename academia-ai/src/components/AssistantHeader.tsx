import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { StatusIndicator } from './StatusIndicator';
import type { StatusState } from './StatusIndicator';

interface Props {
  status: StatusState;
  statusLabel: string;
  pinned: boolean;
  onTogglePin: () => void;
  onMinimize: () => void;
  onClose: () => void;
}

const DRAG_THRESHOLD_PX = 4;

export function AssistantHeader({ status, statusLabel, pinned, onTogglePin, onMinimize, onClose }: Props) {
  const gesture = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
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

  const handlePointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !window.academia?.isElectron) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a')) return;
    gesture.current = { pointerId: e.pointerId, startX: e.screenX, startY: e.screenY, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable.
    }
    window.academia.dragPrepare();
  };

  const handlePointerMove = (e: PointerEvent<HTMLElement>) => {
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

  const handlePointerUpOrCancel = (e: PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    finishDrag();
  };

  return (
    <header
      className={`assistant-header ${dragging ? 'dragging' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      title={window.academia?.isElectron ? 'Drag to move window' : undefined}
    >
      <div className="brand">
        <div className="logo" aria-hidden="true">&#10022;</div>
        <div className="brand-text">
          <div className="brand-name">Alexa</div>
          <StatusIndicator state={status} label={statusLabel} />
        </div>
      </div>
      <div className="header-actions">
        <button
          type="button"
          className={`icon-btn ${pinned ? 'active' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          aria-label={pinned ? 'Unpin window' : 'Pin window on top'}
          title={pinned ? 'Pinned on top (click to unpin)' : 'Pin on top'}
        >
          &#128204;
        </button>
        <button type="button" className="icon-btn" onClick={onMinimize} aria-label="Minimize to icon" title="Minimize (Esc)">
          &#8211;
        </button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close Alexa" title="Close">
          &#10005;
        </button>
      </div>
    </header>
  );
}
