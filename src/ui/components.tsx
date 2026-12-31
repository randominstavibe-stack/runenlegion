import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { RARITY, type Rarity } from '../game/types';
import { rarityLabel } from './format';

export function HpBar({
  value,
  max,
  label,
  thin = false,
  showNumbers = true,
}: {
  value: number;
  max: number;
  label?: string;
  thin?: boolean;
  showNumbers?: boolean;
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div>
      {label || showNumbers ? (
        <div className="bar-label">
          <span>{label ?? 'Leben'}</span>
          {showNumbers ? (
            <span>
              {Math.max(0, Math.round(value))} / {Math.round(max)}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className={`bar hp ${thin ? 'thin' : ''} ${ratio < 0.35 ? 'low' : ''}`}>
        <i style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

export function RarityTag({ rarity, children }: { rarity: Rarity; children?: ReactNode }) {
  return (
    <span
      className="tag"
      style={{
        color: RARITY[rarity].color,
        borderColor: `color-mix(in srgb, ${RARITY[rarity].color} 45%, transparent)`,
        background: `color-mix(in srgb, ${RARITY[rarity].color} 12%, transparent)`,
      }}
    >
      {children ?? rarityLabel(rarity)}
    </span>
  );
}

export function Panel({
  title,
  children,
  className = '',
  actions,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={`panel ${className}`}>
      {title || actions ? (
        <div className="row-between" style={{ marginBottom: 12 }}>
          {title ? <div className="panel-title" style={{ marginBottom: 0 }}>{title}</div> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Modal({
  open,
  title,
  children,
  onClose,
  actions,
  wide = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
  wide?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const root = document.getElementById('root');
    const previousAriaHidden = root?.getAttribute('aria-hidden') ?? null;
    const previousInert = root?.hasAttribute('inert') ?? false;
    const previousOverflow = document.body.style.overflow;
    if (root) {
      root.setAttribute('inert', '');
      root.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = 'hidden';
    const focusables = () =>
      [...dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )].filter((el) => el.offsetParent !== null || el === document.activeElement);
    const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]');
    const initial = preferred ?? focusables()[0] ?? dialog;
    // Direkt fokussieren: requestAnimationFrame wird in Hintergrund-Tabs
    // gedrosselt, wodurch der Fokus sonst auf dem auslösenden Slot bliebe.
    initial.focus();
    const focusTimer = window.setTimeout(() => initial.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
        return;
      }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (root) {
        if (previousInert) root.setAttribute('inert', '');
        else root.removeAttribute('inert');
        if (previousAriaHidden === null) root.removeAttribute('aria-hidden');
        else root.setAttribute('aria-hidden', previousAriaHidden);
      }
      previous?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className="modal"
        style={wide ? { width: 'min(880px, 100%)' } : undefined}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h3 id={titleId}>{title}</h3>
        {children}
        <div className="modal-actions">
          {actions ?? (
            <button className="btn btn-ghost" onClick={onClose}>
              Schließen
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="row" style={{ gap: 4 }}>
      {label ? <span className="tiny dim">{label}</span> : null}
      {options.map((o) => (
        <button
          key={String(o.value)}
          className={`btn btn-sm ${value === o.value ? 'btn-gold' : 'btn-ghost'}`}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, text }: { icon?: ReactNode; title: string; text?: string }) {
  return (
    <div className="center" style={{ padding: '28px 10px', color: 'var(--muted)' }}>
      {icon ? <div style={{ display: 'grid', placeItems: 'center', marginBottom: 8, opacity: 0.6 }}>{icon}</div> : null}
      <b style={{ color: 'var(--text)' }}>{title}</b>
      {text ? <div className="small" style={{ marginTop: 4 }}>{text}</div> : null}
    </div>
  );
}

export function RuneDivider() {
  return <hr className="hr" />;
}

export function ResourcePill({ label, value, tone }: { label: string; value: ReactNode; tone?: 'gold' | 'arcane' }) {
  return (
    <span className={`pill ${tone === 'gold' ? 'goldpill' : ''}`}>
      <span className="pill-label">{label}</span>
      <span style={{ color: tone === 'arcane' ? 'var(--ice)' : undefined }}>{value}</span>
    </span>
  );
}
