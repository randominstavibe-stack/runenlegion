import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { CLASSES, maxTier } from '../game/data/classes';
import type { ClassId, UnitInstance } from '../game/types';
import { UnitSprite } from './Sprites';
import { Tooltip } from './Tooltip';

type Filter = 'all' | 'active' | 'reserve';
type Sort = 'level' | 'tier' | 'name' | 'new';

const SORT_LABEL: Record<Sort, string> = {
  level: 'Level ↓',
  tier: 'Stufe ↓',
  name: 'Name A–Z',
  new: 'Neu zuerst',
};

/**
 * Gemeinsame Einheitenauswahl für Inventar, Lagerfeuer, Schmiede, Absorption
 * und Aufstellung. Suche, Filter und Sortierung skalieren mit dem Run; die
 * Auswahl-API bleibt für alle bestehenden Screens kompatibel.
 */
export function UnitPicker({
  units,
  value,
  onChange,
  label,
  meta,
  badge,
  teamIds,
  disabledReason,
  controls,
  renderTip,
  onPreview,
  autoFocus,
  previewAction,
}: {
  units: UnitInstance[];
  value: string | null;
  onChange: (unitId: string) => void;
  label: string;
  meta?: (unit: UnitInstance) => string;
  badge?: (unit: UnitInstance) => ReactNode;
  /** Aktive Einheiten für Status-Badges und den Aktiv/Reserve-Filter. */
  teamIds?: string[];
  /** Grund, warum eine Zeile nicht wählbar ist (wird direkt angezeigt). */
  disabledReason?: (unit: UnitInstance) => string | undefined;
  /** Werkzeugleiste ein-/ausschalten; Standard: ab sechs Einheiten an. */
  controls?: boolean;
  /** Optionale Detailansicht pro Zeile, ohne den Picker an `run` zu koppeln. */
  renderTip?: (unit: UnitInstance) => ReactNode;
  /** Hover/Tastaturfokus meldet die Einheit für eine Live-Vorschau. */
  onPreview?: (unit: UnitInstance) => void;
  /** Erste Zeile beim Öffnen eines Dialogs fokussieren. */
  autoFocus?: boolean;
  /** Zusätzlicher Vorschau-Button pro Zeile (für Touch). */
  previewAction?: boolean;
}) {
  const showControls = controls ?? units.length >= 6;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [classFilter, setClassFilter] = useState<ClassId | 'all'>('all');
  const [sort, setSort] = useState<Sort>('level');
  const [activeIndex, setActiveIndex] = useState(0);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());

  const teamSet = useMemo(() => new Set(teamIds ?? []), [teamIds]);
  const hasBothStatuses = useMemo(
    () => !!teamIds && units.some((u) => teamSet.has(u.id)) && units.some((u) => !teamSet.has(u.id)),
    [teamIds, units, teamSet],
  );
  const classes = useMemo(() => {
    const set = new Set<ClassId>();
    units.forEach((u) => set.add(u.classId));
    return [...set].sort((a, b) => CLASSES[a].name.localeCompare(CLASSES[b].name));
  }, [units]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const order = new Map(units.map((u, i) => [u.id, i]));
    const list = units.filter((unit) => {
      const cls = CLASSES[unit.classId];
      if (classFilter !== 'all' && unit.classId !== classFilter) return false;
      if (filter === 'active' && !teamSet.has(unit.id)) return false;
      if (filter === 'reserve' && teamSet.has(unit.id)) return false;
      if (!needle) return true;
      const evolution = cls.evolutions[unit.tier - 1]?.name ?? '';
      return `${evolution} ${cls.name} ${cls.role}`.toLowerCase().includes(needle);
    });
    return [...list].sort((a, b) => {
      switch (sort) {
        case 'tier':
          return b.tier - a.tier || b.level - a.level || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
        case 'name':
          return CLASSES[a.classId].evolutions[a.tier - 1].name.localeCompare(
            CLASSES[b.classId].evolutions[b.tier - 1].name,
          );
        case 'new':
          return (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0);
        default:
          return b.level - a.level || b.tier - a.tier || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
      }
    });
  }, [units, query, filter, classFilter, sort, teamSet]);

  const selectedUnit = value ? units.find((u) => u.id === value) ?? null : null;
  const selectedHidden = !!selectedUnit && !filtered.some((u) => u.id === selectedUnit.id);
  const filtersActive = filter !== 'all' || classFilter !== 'all' || !!query.trim();

  useEffect(() => {
    setActiveIndex((index) => Math.max(0, Math.min(filtered.length - 1, index)));
  }, [filtered.length]);

  const hasEnabledRows = filtered.some((u) => !disabledReason?.(u));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!filtered.length) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const current = Math.max(0, Math.min(filtered.length - 1, activeIndex));
    let next = current;
    if (e.key === 'ArrowDown') next = Math.min(filtered.length - 1, current + 1);
    if (e.key === 'ArrowUp') next = Math.max(0, current - 1);
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = filtered.length - 1;
    setActiveIndex(next);
    const unit = filtered[next];
    rowRefs.current.get(unit.id)?.focus();
    onPreview?.(unit);
  };

  const resetFilters = () => {
    setQuery('');
    setFilter('all');
    setClassFilter('all');
    setSort('level');
  };

  return (
    <div className="picker-wrap">
      {showControls ? (
        <div className="picker-tools">
          <input
            className="picker-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Einheit oder Klasse suchen …"
            aria-label={`${label}: suchen`}
            data-picker-search
          />
          <div className="picker-filters">
            {hasBothStatuses ? (
              <div className="picker-segment" role="group" aria-label="Aktiv oder Reserve">
                {(['all', 'active', 'reserve'] as Filter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={filter === f ? 'active' : ''}
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                  >
                    {f === 'all' ? 'Alle' : f === 'active' ? 'Aktiv' : 'Reserve'}
                  </button>
                ))}
              </div>
            ) : null}
            <select
              className="picker-select"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as ClassId | 'all')}
              aria-label="Klasse filtern"
            >
              <option value="all">Alle Klassen</option>
              {classes.map((id) => (
                <option key={id} value={id}>
                  {CLASSES[id].name}
                </option>
              ))}
            </select>
            <select
              className="picker-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              aria-label="Sortierung"
            >
              {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
                <option key={s} value={s}>
                  {SORT_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {selectedHidden ? (
        <div className="picker-pinned">
          <span className="tiny dim">Ausgewählt, aber ausgeblendet:</span>
          <button
            type="button"
            className="pick-pinned-main"
            onClick={() => {
              if (!selectedUnit) return;
              resetFilters();
              onPreview?.(selectedUnit);
            }}
          >
            <UnitSprite classId={selectedUnit.classId} tier={selectedUnit.tier} size={26} animate={false} />
            <span>{CLASSES[selectedUnit.classId].evolutions[selectedUnit.tier - 1].name}</span>
          </button>
        </div>
      ) : null}

      <div
        className="picker"
        role="group"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {filtered.length === 0 ? (
          <div className="picker-empty">
            <div className="small muted">Keine Einheit passt zu diesem Filter.</div>
            {filtersActive ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={resetFilters}>
                Filter zurücksetzen
              </button>
            ) : null}
          </div>
        ) : null}
        {filtered.map((unit, index) => {
          const selected = unit.id === value;
          const evolution = CLASSES[unit.classId].evolutions[unit.tier - 1];
          const reason = disabledReason?.(unit);
          const active = teamSet.has(unit.id);
          const atMax = unit.tier >= maxTier(unit.classId);
          const status: ReactNode[] = [];
          if (teamIds) status.push(<span key="team" className={`tag ${active ? 'gold' : ''}`}>{active ? 'Aktiv' : 'Reserve'}</span>);
          if (atMax) status.push(<span key="max" className="tag good">Max</span>);
          if (badge) status.push(<span key="badge" className="pick-badge">{badge(unit)}</span>);
          return (
            <div key={unit.id} className={`pick-row ${selected ? 'active' : ''} ${reason ? 'is-disabled' : ''}`}>
              <button
                type="button"
                ref={(element) => {
                  if (element) rowRefs.current.set(unit.id, element);
                  else rowRefs.current.delete(unit.id);
                }}
                className="pick-main"
                data-autofocus={autoFocus && index === 0 ? 'true' : undefined}
                tabIndex={index === activeIndex ? 0 : -1}
                aria-pressed={selected}
                aria-disabled={!!reason}
                disabled={!!reason}
                onFocus={() => {
                  setActiveIndex(index);
                  onPreview?.(unit);
                }}
                onPointerEnter={() => onPreview?.(unit)}
                onClick={() => {
                  if (!reason) onChange(unit.id);
                }}
              >
                <UnitSprite classId={unit.classId} tier={unit.tier} size={36} animate={false} />
                <div className="pick-body">
                  <div className="pick-name-row">
                    <span className="pick-name">{evolution.name}</span>
                    {status.length ? <span className="pick-status">{status}</span> : null}
                    {selected ? <span className="gold pick-check" aria-hidden="true">✓</span> : null}
                  </div>
                  <div className="tiny dim pick-meta">
                    Lv. {unit.level} · {CLASSES[unit.classId].name} · Stufe {unit.tier}
                    {meta ? ` · ${meta(unit)}` : ''}
                  </div>
                  {reason ? <div className="tiny bad pick-reason">{reason}</div> : null}
                </div>
              </button>
              {onPreview && previewAction ? (
                <button
                  type="button"
                  className="pick-preview"
                  aria-label={`Vorschau für ${evolution.name}`}
                  onFocus={() => setActiveIndex(index)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(index);
                    onPreview(unit);
                  }}
                >
                  Vorschau
                </button>
              ) : null}
              {renderTip ? (
                <Tooltip content={renderTip(unit)} tapToOpen>
                  <button
                    type="button"
                    className="pick-info"
                    aria-label={`Details zu ${evolution.name}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    i
                  </button>
                </Tooltip>
              ) : null}
            </div>
          );
        })}
      </div>
      {showControls && hasEnabledRows ? (
        <div className="tiny dim picker-foot">
          {filtered.length} von {units.length} · Pfeiltasten bewegen die Auswahl
        </div>
      ) : null}
    </div>
  );
}
