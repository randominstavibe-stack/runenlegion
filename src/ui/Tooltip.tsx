import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/**
 * Wiederverwendbares Tooltip.
 * Positioniert sich an Maus/Fokus, wird an Bildschirmrändern automatisch
 * eingeklemmt und ist zusätzlich per Tap (Touch) erreichbar.
 */
export function Tooltip({
  content,
  children,
  disabled = false,
  className = '',
  tapToOpen = false,
}: {
  content: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Ein kurzer Touch-Tap öffnet den Tooltip (z. B. Info-Icon). */
  tapToOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const tooltipId = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const openedByTouch = useRef(false);
  const [adjusted, setAdjusted] = useState({ x: 0, y: 0 });

  const cancelTouch = () => {
    if (touchTimer.current) clearTimeout(touchTimer.current);
    touchTimer.current = null;
  };

  useEffect(() => cancelTouch, []);

  useEffect(() => {
    if (!open) openedByTouch.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || ref.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('scroll', closeOutside, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('scroll', closeOutside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 10;
    let x = pos.x + 16;
    let y = pos.y + 16;
    if (x + rect.width > window.innerWidth - margin) x = pos.x - rect.width - 16;
    if (x < margin) x = margin;
    if (y + rect.height > window.innerHeight - margin) y = window.innerHeight - rect.height - margin;
    if (y < margin) y = margin;
    setAdjusted({ x, y });
  }, [open, pos]);

  if (disabled) return <>{children}</>;

  // Das portaled Tooltip kann nur über eine ID mit dem sichtbaren Trigger
  // verknüpft werden; ein Wrapper mit display:contents reicht dafür nicht.
  const trigger = isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
        'aria-describedby': open ? tooltipId : undefined,
      })
    : children;

  return (
    <span
      ref={triggerRef}
      className={`tip-trigger ${className}`}
      style={{ display: 'contents' }}
      onMouseEnter={(e) => {
        setPos({ x: e.clientX, y: e.clientY });
        setOpen(true);
      }}
      onMouseMove={(e) => {
        if (open) setPos({ x: e.clientX, y: e.clientY });
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={(e) => {
        // Touch-Taps und Mausklicks fokussieren den Button ebenfalls. Nur
        // sichtbarer Tastaturfokus soll den Tooltip sofort öffnen; auf Touch
        // bleibt damit der kurze Tap dem darunterliegenden Dialog vorbehalten.
        const target = e.target as HTMLElement;
        if (!target.matches(':focus-visible')) {
          // Maus/Touch soll einen bereits per Hover/Tap geöffneten Tooltip
          // nicht wieder schließen.
          return;
        }
        const r = target.getBoundingClientRect();
        setPos({ x: r.left, y: r.bottom - 8 });
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        if (!touch) return;
        const point = { x: touch.clientX, y: touch.clientY };
        cancelTouch();
        longPressed.current = false;
        if (tapToOpen) {
          if (openedByTouch.current) {
            openedByTouch.current = false;
            setOpen(false);
            return;
          }
          openedByTouch.current = true;
          setPos(point);
          setOpen(true);
          return;
        }
        // Ein kurzer Tap gehört dem darunterliegenden Button (z. B. dem
        // Platz-Dialog). Nur langes Halten öffnet den Tooltip.
        touchTimer.current = setTimeout(() => {
          longPressed.current = true;
          setPos(point);
          setOpen(true);
        }, 450);
      }}
      onTouchMove={cancelTouch}
      onTouchCancel={() => {
        cancelTouch();
        longPressed.current = false;
      }}
      onTouchEnd={(e) => {
        cancelTouch();
        if (longPressed.current) {
          e.preventDefault();
          longPressed.current = false;
        }
      }}
    >
      {trigger}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={ref}
              id={tooltipId}
              className="tooltip-layer"
              style={{ left: adjusted.x || pos.x + 16, top: adjusted.y || pos.y + 16 }}
              role="tooltip"
            >
              <div className="tooltip">{content}</div>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
