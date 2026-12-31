import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Kleines, verschiebbares Fenster über der laufenden Szene.
 *
 * Nicht modal: Der Kampf bleibt sichtbar und bedienbar. Das Fenster liegt nur
 * über dem, was es selbst verdeckt, und lässt sich am Kopfende frei über den
 * Bildschirm ziehen. Standardmäßig dockt es an einer Ecke an, damit es beim
 * Öffnen nicht mitten im Kampfgeschehen landet.
 */

function clampPosition(x: number, y: number, panel: HTMLElement | null): { x: number; y: number } {
  const width = panel?.offsetWidth ?? 360;
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - 48);
  return {
    x: Math.min(Math.max(8, x), maxX),
    y: Math.min(Math.max(8, y), maxY),
  };
}

export function FloatingWindow({
  open,
  title,
  subtitle,
  width = 380,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: ReactNode;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Nur beim Öffnen: Escape binden und den Fokus holen. Der Effekt darf nicht
  // bei jedem Render neu laufen, sonst stiehlt er alle 120 ms den Tasten­fokus.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      setPos((current) => (current ? clampPosition(current.x, current.y, panelRef.current) : current));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  if (!open) return null;

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    setPos({ x: rect.left, y: rect.top });
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setPos(clampPosition(event.clientX - drag.dx, event.clientY - drag.dy, panelRef.current));
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return createPortal(
    <div
      ref={panelRef}
      className={`floating-window ${pos ? '' : 'is-docked-right'} ${dragging ? 'is-dragging' : ''}`.trim()}
      style={{
        width: `min(${width}px, calc(100vw - 16px))`,
        ...(pos ? { left: pos.x, top: pos.y } : null),
      }}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <div
        className="floating-head"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title="Ziehen, um das Fenster zu verschieben"
      >
        <div className="floating-heading">
          <div className="floating-title" id={titleId}>
            {title}
          </div>
          {subtitle ? <div className="floating-sub">{subtitle}</div> : null}
        </div>
        <span className="floating-grip" aria-hidden="true">
          ⠿
        </span>
        <button type="button" className="floating-close" onClick={onClose} aria-label="Fenster schließen">
          ×
        </button>
      </div>
      <div className="floating-body">{children}</div>
    </div>,
    document.body,
  );
}
