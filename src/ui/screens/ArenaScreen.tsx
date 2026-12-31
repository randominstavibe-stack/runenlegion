import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLASSES } from '../../game/data/classes';
import { ENEMIES, REGION_MAP } from '../../game/data/enemies';
import { STATUSES } from '../../game/data/statuses';
import { ABILITIES } from '../../game/data/abilities';
import { abilityIdsFor, isUltimate } from '../../game/data/ultimates';
import { gameStore, useGame } from '../../game/store';
import { formationOf, teamUnits, maxHpOf } from '../../game/systems/run';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  PLAYER_ZONE,
  enemyProfile,
  enemyStartPosition,
  moveUnit,
  profileFor,
  rowFromX,
} from '../../game/systems/arena';
import type { ClassId, EnemySpriteKind, Vec2 } from '../../game/types';
import {
  buildArenaView,
  fightOutroMs,
  logLinesUntil,
  runningTotals,
  unitTotalsUntil,
  type ArenaUnitView,
  type ArenaView,
  type UnitTotals,
} from '../arena/timeline';
import { renderArena, themeFor, THEME_LABEL } from '../arena/renderer';
import { unitDisplayHeight } from '../arena/unitVisuals';
import { getSprite, preloadFrames, spriteSettled } from '../arena/assets';
import { enemyArtSettled, preloadAllEnemyArt, preloadEnemyStills } from '../arena/enemyAssets';
import { eliteIndexFor, enemyScale } from '../../game/systems/combat';
import { Icon } from '../icons';
import { Tooltip } from '../Tooltip';
import { Modal, Segmented } from '../components';
import { FloatingWindow } from '../FloatingWindow';
import { UnitSprite } from '../Sprites';
import { FormationEditor } from '../FormationEditor';
import { markPayoffAbilityIds } from '../../game/data/markRoles';
import { AbilityTip, EnemyTip, StatusTip } from '../Tooltips';
import { number } from '../format';

/**
 * Kampfarena: echte 2D-Auto-Battler-Ansicht.
 *
 * Phase 1 (Aufstellung): freie Platzierung der eigenen Einheiten per Drag & Drop
 * innerhalb des linken Aufstellungsbereichs, Gegner bereits sichtbar rechts.
 * Phase 2 (Kampf): Wiedergabe der Simulation auf der Arena – Figuren laufen,
 * greifen an, weichen aus und sterben mit passenden Animationen.
 */

type Phase = 'deploy' | 'fight' | 'done';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Notbremse: Länger als das wartet der Kampf nicht auf hängende Bildanfragen. */
const FIGURE_WAIT_MS = 8000;

/** Stehen die Grundbilder aller Kämpfer (Helden und Gegnerarten) bereit? */
function figuresReady(
  heroes: { classId: ClassId; tier: number }[],
  foes: EnemySpriteKind[],
): boolean {
  return (
    heroes.every((unit) => spriteSettled(unit.classId, unit.tier)) && enemyArtSettled(foes)
  );
}

function rangeLabel(classId: ClassId, tier: number): string {
  const profile = profileFor(classId, tier);
  const kind = profile.role === 'ranged' || profile.role === 'support' ? 'Fernkampf' : 'Nahkampf';
  return `${kind} (${profile.range})`;
}

export function ArenaScreen() {
  const { save, ui } = useGame();
  const run = save.run;
  const result = run?.combatLog ?? null;
  const setup = run?.activeCombat ?? null;
  const team = run ? teamUnits(run) : [];
  const speed = ui.battleSpeed;
  /** Gegnerarten der aktuellen Begegnung (für Vorladen und Sichtbarkeit). */
  const foeKinds = useMemo<EnemySpriteKind[]>(
    () =>
      Array.from(
        new Set(
          (setup?.enemyIds ?? [])
            .map((id) => ENEMIES[id]?.sprite)
            .filter((sprite): sprite is EnemySpriteKind => Boolean(sprite)),
        ),
      ),
    [setup?.enemyIds],
  );
  // Alte Combat-Logs kennen kein isElite im Snapshot; die Setup-UID zieht den
  // Marker beim Replay nach, ohne das Timeline-Modell mit Run-Daten zu füllen.
  const { eliteIndex, eliteUid } = useMemo(() => {
    const index = setup ? eliteIndexFor(setup.elite, setup.eliteIndex, setup.enemyIds.length) : -1;
    return {
      eliteIndex: index,
      eliteUid: setup && index >= 0 ? `e-${index}-${setup.enemyIds[index]}` : undefined,
    };
  }, [setup]);

  const [phase, setPhase] = useState<Phase>(result ? 'fight' : 'deploy');
  const [playing, setPlaying] = useState(true);
  const [hudTime, setHudTime] = useState(0);
  const [hover, setHover] = useState<{ uid: string; clientX: number; clientY: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [localFormation, setLocalFormation] = useState<Record<string, Vec2> | null>(null);
  const [formationOpen, setFormationOpen] = useState(false);
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalTab, setEvalTab] = useState<'log' | 'damage'>('log');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logBodyRef = useRef<HTMLDivElement | null>(null);
  const logPinnedRef = useRef(true);
  const autoOpenedRef = useRef<unknown>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef({ t: 0, playing: true, last: 0, ended: false });
  const artWaitRef = useRef(0);
  const dragRef = useRef<{ uid: string; moved: boolean } | null>(null);
  const lastViewRef = useRef<ArenaView | null>(null);
  const stateRef = useRef({
    phase,
    result,
    speed,
    localFormation,
    eliteUid,
    hoverUid: hover?.uid ?? null,
    selectedUid: selected,
    playing,
    heroes: team,
    foes: foeKinds,
  });
  stateRef.current = {
    phase,
    result,
    speed,
    localFormation,
    eliteUid,
    hoverUid: hover?.uid ?? null,
    selectedUid: selected,
    playing,
    heroes: team,
    foes: foeKinds,
  };

  const formation = useMemo(() => (run ? formationOf(run) : {}), [run, run?.formation]);
  const theme = useMemo(
    () => themeFor(setup?.regionId ?? 1, !!setup?.elite, !!setup?.boss, setup?.theme),
    [setup?.regionId, setup?.elite, setup?.boss, setup?.theme],
  );
  /** Einheiten der Aufstellungsphase (eigene Gruppe + sichtbare Gegner). */
  const deployUnits = useMemo<ArenaUnitView[]>(() => {
    if (!run || !setup) return [];
    const own: ArenaUnitView[] = team.map((unit) => {
      const pos = formation[unit.id] ?? { x: PLAYER_ZONE.x0 + 60, y: PLAYER_ZONE.y0 + 80 };
      return {
        uid: `p-${unit.id}`,
        name: CLASSES[unit.classId].evolutions[unit.tier - 1].name,
        side: 'player',
        classId: unit.classId,
        sprite: null,
        tier: unit.tier,
        isBoss: false,
        isElite: false,
        phase: 1,
        maxHp: maxHpOf(run, unit),
        hp: Math.min(unit.hp, maxHpOf(run, unit)),
        shield: 0,
        x: pos.x,
        y: pos.y,
        facing: 1,
        travel: 0,
        alive: true,
        statuses: [],
        action: 'idle',
        actionProgress: 0,
        hitFlash: 0,
        critFlash: false,
      };
    });
    // Alte Spielstände kennen noch keinen eliteIndex; derselbe Helper wie in
    // der Simulation füllt den Wert einheitlich auf.
    const foes: ArenaUnitView[] = setup.enemyIds.map((id, index) => {
      const def = ENEMIES[id];
      const profile = enemyProfile(def?.sprite ?? null, !!def?.boss);
      const pos = enemyStartPosition(index, setup.enemyIds.length, profile, !!def?.boss);
      return {
        uid: `e-${index}-${id}`,
        name: def?.name ?? 'Gegner',
        side: 'enemy',
        enemyId: id,
        sprite: (def?.sprite ?? null) as EnemySpriteKind | null,
        tier: 1,
        isBoss: !!def?.boss,
        isElite: index === eliteIndex && !def?.boss,
        phase: 1,
        maxHp: def?.hp ?? 100,
        hp: def?.hp ?? 100,
        shield: 0,
        x: pos.x,
        y: pos.y,
        facing: -1,
        travel: 0,
        alive: true,
        statuses: [],
        action: 'idle',
        actionProgress: 0,
        hitFlash: 0,
        critFlash: false,
      };
    });
    return [...own, ...foes];
  }, [run, setup, team, formation, eliteIndex]);

  const deployView = useMemo<ArenaView>(
    () => ({
      units: deployUnits,
      projectiles: [],
      texts: [],
      fx: [],
      alivePlayers: team.length,
      aliveEnemies: setup?.enemyIds.length ?? 0,
    }),
    [deployUnits, team.length, setup?.enemyIds.length],
  );

  /* ------------------------------ Wiedergabe ------------------------------ */

  // Frame-Sätze schon in der Aufstellung laden, damit der Kampfbeginn nicht
  // mit Standbildern oder halb geladenen Animationen startet.
  const artKey = team.map((unit) => `${unit.classId}:${unit.tier}`).join('|');
  // Zuerst nur die Standbilder: Ohne sie zeichnen drawUnit und drawEnemy keine
  // Figur. Die Frame-Sätze (hunderte Bilder) würden den Gegner des ersten
  // Kampfes sonst auf langsamen Verbindungen hinter sich warten lassen; sie
  // werden angefordert, sobald die Standbilder der Kämpfer geladen sind.
  useEffect(() => {
    for (const unit of team) getSprite(unit.classId, unit.tier);
    preloadEnemyStills();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = performance.now();
    const loadFrames = () => {
      if (cancelled) return;
      const ready =
        figuresReady(team, foeKinds) || performance.now() - startedAt >= FIGURE_WAIT_MS;
      if (!ready) {
        timer = setTimeout(loadFrames, 60);
        return;
      }
      for (const unit of team) preloadFrames(unit.classId, unit.tier);
      // Gegner der aktuellen Begegnung mit allen Zuständen vorladen, alle
      // übrigen Arten mit dem Ruhe-Satz. Beschwörungen und Zweitphasen
      // erscheinen erst im Kampf und sollen dort nicht unsichtbar bleiben,
      // aber alle Arten mit allen Zuständen wären über 1.700 Bilder.
      preloadAllEnemyArt(foeKinds);
    };
    loadFrames();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [artKey, foeKinds]);

  useEffect(() => {
    if (!result) return;
    clockRef.current = { t: 0, playing: true, last: 0, ended: false };
    artWaitRef.current = 0;
    setPhase('fight');
    setPlaying(true);
    setHudTime(0);
    setSelected(null);
    setEvalOpen(false);
  }, [result]);

  // Nach jedem Kampf einmal automatisch die Schadensübersicht zeigen. Sie
  // bleibt ein Fenster und lässt sich sofort schließen oder verschieben.
  useEffect(() => {
    if (!result || phase !== 'done') return;
    if (autoOpenedRef.current === result) return;
    autoOpenedRef.current = result;
    setEvalTab('damage');
    setEvalOpen(true);
  }, [phase, result]);

  // Beim Öffnen und Tab-Wechsel ans Ende springen. Danach folgt die Ansicht
  // nur, solange man unten liest; hochscrollen löst die Klammer.
  useEffect(() => {
    if (!evalOpen || evalTab !== 'log') return;
    logPinnedRef.current = true;
    const el = logBodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [evalOpen, evalTab]);

  useEffect(() => {
    if (!evalOpen || evalTab !== 'log' || !logPinnedRef.current) return;
    const el = logBodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [evalOpen, evalTab, hudTime]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const state = stateRef.current;
      const clock = clockRef.current;
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (canvas && wrap) {
        const dpr = Math.min(2.5, window.devicePixelRatio || 1);
        const cssWidth = wrap.clientWidth || 960;
        const cssHeight = (cssWidth * ARENA_HEIGHT) / ARENA_WIDTH;
        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const heightStyle = `${cssHeight}px`;
        if (canvas.style.height !== heightStyle) canvas.style.height = heightStyle;
        // Der Renderer malt in jedem Bild den kompletten Hintergrund; eine
        // undurchsichtige Leinwand erspart dem Browser das Durchblenden mit der
        // Seite und beschleunigt die Bilddarstellung.
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          const scale = (cssWidth / ARENA_WIDTH) * dpr;
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
          let view: ArenaView | null = null;
          if (state.phase === 'deploy') {
            view = deployView;
          } else if (state.result) {
            const endT = state.result.durationMs + fightOutroMs(state.result);
            if (clock.playing) {
              // Ohne geladenes Standbild zeichnen drawUnit und drawEnemy keine
              // Figur. Die Uhr wartet deshalb, bis beide Seiten sichtbar sind;
              // sonst läuft der erste Kampf auf langsamen Verbindungen an den
              // Figuren vorbei. Fehlgeschlagene Bilder blockieren nicht, und
              // die Notbremse löst eine hängende Anfrage nach 8 s.
              let advance = figuresReady(state.heroes, state.foes);
              if (advance) {
                artWaitRef.current = 0;
              } else {
                if (artWaitRef.current === 0) artWaitRef.current = now;
                advance = now - artWaitRef.current >= FIGURE_WAIT_MS;
              }
              if (advance) {
                clock.t = Math.min(endT, clock.t + dt * state.speed);
                if (clock.t >= endT && !clock.ended) {
                  clock.ended = true;
                  clock.playing = false;
                  setPlaying(false);
                  setPhase('done');
                }
              }
            }
            view = buildArenaView(state.result, clock.t, state.eliteUid);
            lastViewRef.current = view;
          }
          renderArena(ctx, {
            view,
            theme,
            time: state.phase === 'deploy' ? performance.now() : clock.t,
            deploy: state.phase === 'deploy',

            drag: dragRef.current
              ? (() => {
                  const dragged = state.localFormation;
                  const uid = dragRef.current!.uid;
                  const unitId = uid.slice(2);
                  const pos = dragged?.[unitId];
                  return pos ? { uid, x: pos.x, y: pos.y } : null;
                })()
              : null,
            hoverUid: state.hoverUid,
            selectedUid: state.selectedUid,
            reducedMotion: save.settings.reducedMotion,
          });
          if (state.phase === 'deploy') lastViewRef.current = deployView;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [deployView, theme, save.settings.reducedMotion]);

  // HUD-Werte in größeren Abständen aktualisieren (die Arena selbst läuft flüssig)
  useEffect(() => {
    const timer = setInterval(() => setHudTime(clockRef.current.t), 120);
    return () => clearInterval(timer);
  }, []);

  /* ------------------------------ Interaktion ------------------------------ */

  const toLogical = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * ARENA_WIDTH,
      y: ((clientY - rect.top) / rect.height) * ARENA_HEIGHT,
    };
  }, []);

  const hitTest = useCallback((x: number, y: number): ArenaUnitView | null => {
    const view = lastViewRef.current;
    if (!view) return null;
    let best: ArenaUnitView | null = null;
    let bestDist = Infinity;
        for (const unit of view.units) {
      if (!unit.alive) continue;
      const height = unitDisplayHeight(unit);
      const halfWidth = height * 0.46;
      if (Math.abs(unit.x - x) > halfWidth) continue;
      if (y > unit.y + 18 || y < unit.y - height - 8) continue;
      // Vorderste Figur (größtes y) gewinnt, bei gleicher Tiefe die nächste in x.
      const dist = Math.abs(unit.x - x) + Math.abs(y - (unit.y - height * 0.5));
      const better =
        !best || unit.y > best.y + 4 || (Math.abs(unit.y - best.y) <= 4 && dist < bestDist);
      if (better) {
        best = unit;
        bestDist = dist;
      }
    }
    return best;
  }, []);

  const updateDragPreview = useCallback(
    (unitId: string, pos: Vec2) => {
      const units = team.map((u) => ({ id: u.id }));
      const base = localFormation ?? formation;
      const next = moveUnit(base, unitId, pos, units);
      setLocalFormation(next);
    },
    [formation, localFormation, team],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || phase !== 'deploy') return;
    const p = toLogical(e.clientX, e.clientY);
    const hit = hitTest(p.x, p.y);
    if (!hit) {
      setSelected(null);
      return;
    }
    setSelected(hit.uid);
    if (hit.side !== 'player') return;
    try {
      (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    } catch {
      // Zeigererfassung ist optional (z. B. bei synthetischen Events).
    }
    dragRef.current = { uid: hit.uid, moved: false };
    setLocalFormation({ ...formation });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toLogical(e.clientX, e.clientY);
    const drag = dragRef.current;
    if (drag && phase === 'deploy') {
      drag.moved = true;
      const unitId = drag.uid.slice(2);
      updateDragPreview(unitId, { x: p.x, y: p.y });
      return;
    }
    const hit = hitTest(p.x, p.y);
    if (hit) setHover({ uid: hit.uid, clientX: e.clientX, clientY: e.clientY });
    else setHover(null);
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.moved && localFormation) {
      const unitId = drag.uid.slice(2);
      const pos = localFormation[unitId];
      if (pos) gameStore.moveFormation(unitId, pos);
    }
    setLocalFormation(null);
  };

  const onPointerUp = () => {
    endDrag();
  };

  const cancelDrag = () => {
    dragRef.current = null;
    setLocalFormation(null);
  };

  /* ------------------------------ Daten für HUD ------------------------------ */

  const victory = result?.winner === 'player';
  const view = result ? buildArenaView(result, Math.max(clockRef.current.t, hudTime), eliteUid) : null;
  const hoveredUnit = view?.units.find((u) => u.uid === hover?.uid);
  const hoveredDeploy = deployView.units.find((u) => u.uid === hover?.uid);
  const hovered = hoveredUnit ?? hoveredDeploy ?? null;
  const selectedUnit = view?.units.find((u) => u.uid === selected) ?? deployView.units.find((u) => u.uid === selected) ?? null;

  const liveView = view ?? deployView;
  const liveByUid = new Map(liveView.units.map((u) => [u.uid, u]));
  const selectedPayoffIds = selectedUnit?.classId
    ? markPayoffAbilityIds(selectedUnit.classId, selectedUnit.tier)
    : [];
  const markedEnemies = liveView.units.filter(
    (u) => u.side === 'enemy' && u.alive && u.statuses.includes('mark'),
  ).length;
  const playTime = Math.max(hudTime, clockRef.current.t);
  const logLines = result ? logLinesUntil(result, playTime, 400) : [];
  const totals = result ? runningTotals(result, playTime) : { dealt: 0, taken: 0 };
  const openEval = (tab: 'log' | 'damage') => {
    setEvalTab(tab);
    setEvalOpen(true);
  };

  const toggleEval = (tab: 'log' | 'damage') => {
    if (evalOpen && evalTab === tab) setEvalOpen(false);
    else openEval(tab);
  };

  
  // Nur rechnen, wenn die Schadensansicht wirklich sichtbar ist.
  const breakdown = result && evalOpen && evalTab === 'damage' ? unitTotalsUntil(result, playTime) : [];
  const maxDealt = Math.max(1, ...breakdown.map((row) => row.dealt));
  const maxTaken = Math.max(1, ...breakdown.map((row) => row.taken));
  const maxHealed = Math.max(1, ...breakdown.map((row) => row.healed));
  const groupHealed = breakdown.reduce((sum, row) => sum + (row.side === 'player' ? row.healed : 0), 0);

  if (!run || !setup) return null;

  // Der Testkampf und Begegnungen tragen ihre Stufe selbst; sonst ergibt sie
  // sich aus Gebiet und Tiefe.
  const advLevel = run.activeCombat?.advLevel ?? (run.regionId - 1) * 10 + run.depth + 1;

  return (
    <div className="screen-enter arena-screen">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">
            {phase === 'deploy' ? 'Aufstellung' : 'Arena'} · {THEME_LABEL[theme]} ·{' '}
            {setup.boss ? 'Bosskampf' : setup.elite ? 'Elitekampf' : 'Kampf'}
          </div>
          <h1 className="screen-title">{setup.enemyName}</h1>
          <p className="screen-sub">
            {phase === 'deploy'
              ? 'Ziehe deine Figuren frei im linken Feld. Vorne stehen heißt: zuerst im Ziel und 15 % weniger eingehender Schaden. Hinten stehen heißt: 10 % mehr ausgeteilter Schaden. Die Aufstellung verändert den Kampfverlauf.'
              : setup.intro}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Segmented
            value={speed}
            onChange={(v) => gameStore.setSpeed(v as 1 | 2 | 4)}
            options={[
              { value: 1, label: '1×' },
              { value: 2, label: '2×' },
              { value: 4, label: '4×' },
            ]}
          />
        </div>
      </div>

      <div className="arena-layout">
        <aside className="arena-rail">
          <div className="panel arena-rail-panel">
            <div className="panel-title">Deine Gruppe</div>
            <div className="party-list">
              {team.map((unit) => {
                const live = liveByUid.get(`p-${unit.id}`);
                const max = live?.maxHp ?? maxHpOf(run, unit);
                const hp = live ? live.hp : Math.min(unit.hp, max);
                const ratio = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
                const dead = live ? !live.alive : unit.hp <= 0;
                return (
                  <button
                    type="button"
                    className={`party-row ${dead ? 'is-dead' : ''} ${selected === `p-${unit.id}` ? 'is-selected' : ''}`.trim()}
                    key={unit.id}
                    onClick={() => setSelected(`p-${unit.id}`)}
                    aria-pressed={selected === `p-${unit.id}`}
                    title={CLASSES[unit.classId].evolutions[unit.tier - 1].name}
                  >
                    <UnitSprite classId={unit.classId} tier={unit.tier} size={26} animate={false} />
                    <span className="party-main">
                      <span className="party-line">
                        <span className="party-name">{CLASSES[unit.classId].evolutions[unit.tier - 1].name}</span>
                        <span className="tiny dim">Lv. {unit.level}</span>
                      </span>
                      <span className="party-bar">
                        <i style={{ width: `${ratio * 100}%` }} />
                      </span>
                    </span>
                    <span className="party-hp">{Math.max(0, Math.round(hp))}</span>
                  </button>
                );
              })}
            </div>
            {selectedUnit?.side === 'player' && selectedUnit.classId ? (
              <div className="party-detail" role="group" aria-label={`Details zu ${selectedUnit.name}`}>
                <div className="row-between">
                  <b>{selectedUnit.name}</b>
                  <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>
                    Zurück zur Gruppe
                  </button>
                </div>
                <div className="tiny dim">
                  Klasse {CLASSES[selectedUnit.classId].name} · Stufe {selectedUnit.tier} ·{' '}
                  {rangeLabel(selectedUnit.classId, selectedUnit.tier)}
                </div>
                {selectedPayoffIds.length > 0 ? (
                  <div
                    className="tiny"
                    style={{ color: 'var(--muted)' }}
                    title="Feldweite Anzeige; das konkrete Ziel der Fähigkeit kann abweichen."
                  >
                    Marken-Payoff: {markedEnemies > 0 ? `${markedEnemies} markierte Ziele im Feld` : 'keine markierten Ziele'}
                  </div>
                ) : null}
                <div className="tiny dim">
                  Leben {Math.max(0, Math.round(selectedUnit.hp))} / {Math.round(selectedUnit.maxHp)}
                </div>
                <div className="col" style={{ gap: 3, marginTop: 2 }}>
                  <Tooltip
                    content={
                      <div>
                        <b>{CLASSES[selectedUnit.classId].evolutions[selectedUnit.tier - 1].basic.name}</b>
                        <div className="tip-desc">
                          {CLASSES[selectedUnit.classId].evolutions[selectedUnit.tier - 1].basic.desc}
                        </div>
                      </div>
                    }
                  >
                    <div className="row-between small">
                      <span>
                        {CLASSES[selectedUnit.classId].evolutions[selectedUnit.tier - 1].basic.name} · Grundangriff
                      </span>
                      <span className="tiny dim">Auto</span>
                    </div>
                  </Tooltip>
                  {abilityIdsFor(selectedUnit.classId, selectedUnit.tier).map((id) => (
                    <Tooltip key={id} content={<AbilityTip id={id} />}>
                      <div className="row-between small">
                        <span>
                          {ABILITIES[id]?.name ?? id}
                          {isUltimate(id) ? ' · Ultimativ' : ''}
                        </span>
                        <span className="tiny dim">{ABILITIES[id]?.cooldown}s</span>
                      </div>
                    </Tooltip>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="panel arena-rail-panel">
            <div className="panel-title">Aufstellung</div>
            <div className="col" style={{ gap: 6 }}>
              <div className="row-between small">
                <span className="muted">Vorne · rechte Feldhälfte</span>
                <span>{team.filter((u) => rowFromX((localFormation ?? formation)[u.id]?.x ?? 0) === 'front').length}</span>
              </div>
              <div className="row-between small">
                <span className="muted">Hinten · linke Feldhälfte</span>
                <span>{team.filter((u) => rowFromX((localFormation ?? formation)[u.id]?.x ?? 0) === 'back').length}</span>
              </div>
              <div className="tiny dim">Front −15 % Schaden · Hinten +10 %</div>
              <button className="btn btn-sm btn-ghost" style={{ width: '100%', marginTop: 2 }} onClick={() => setFormationOpen(true)}>
                Formationseditor öffnen
              </button>
            </div>
          </div>

          <div className="panel arena-rail-panel">
            <div className="panel-title">Auswertung</div>
            <div className="eval-list">
              <button
                type="button"
                className={`eval-btn ${evalOpen && evalTab === 'log' ? 'active' : ''}`.trim()}
                onClick={() => toggleEval('log')}
                aria-expanded={evalOpen && evalTab === 'log'}
                disabled={!result}
              >
                <span className="eval-icon"><Icon name="map" /></span>
                <span className="eval-label">Kampfverlauf</span>
                <span className="eval-meta">{logLines.length}</span>
              </button>
              <button
                type="button"
                className={`eval-btn ${evalOpen && evalTab === 'damage' ? 'active' : ''}`.trim()}
                onClick={() => toggleEval('damage')}
                aria-expanded={evalOpen && evalTab === 'damage'}
                title="Schaden & Heilung"
                disabled={!result}
              >
                <span className="eval-icon"><Icon name="blood" /></span>
                <span className="eval-label">Schaden &amp; Heilung</span>
                <span className="eval-meta">{number(totals.dealt)}</span>
              </button>
            </div>
            <div className="eval-summary tiny dim">
              Ausgeteilt <b>{number(totals.dealt)}</b> · Erlitten <b>{number(totals.taken)}</b>
            </div>
            <div className="tiny dim eval-hint">Das Fenster öffnet sich über der Arena und lässt sich verschieben.</div>
          </div>
        </aside>

        <div className="arena-main">
          <div className="arena-canvas-wrap" ref={wrapRef}>
            <canvas
              ref={canvasRef}
              className={`arena-canvas ${phase === 'deploy' ? 'is-deploy' : ''}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={cancelDrag}
              onPointerLeave={() => {
                endDrag();
                setHover(null);
              }}
            />
            <div className="arena-overlay-top">
              <span className="arena-pill">{phase === 'deploy' ? 'Aufstellungsmodus' : 'Auto-Kampf'}</span>
              {view ? (
                <span className="arena-pill">
                  Legion {view.alivePlayers} · Gegner {view.aliveEnemies}
                </span>
              ) : null}
              <span className="arena-pill">{THEME_LABEL[theme]}</span>
            </div>
            {phase === 'done' ? (
              <div className="arena-result">
                <div className={`arena-result-title ${victory ? 'win' : 'lose'}`}>
                  {victory ? 'Sieg der Legion' : 'Die Legion ist gefallen'}
                </div>
                <div className="tiny dim">
                  {Math.round(result?.playerDamage ?? 0)} Schaden ausgeteilt ·{' '}
                  {Math.round(result?.enemyDamage ?? 0)} erlitten
                </div>
                <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      clockRef.current = { t: 0, playing: true, last: 0, ended: false };
                      artWaitRef.current = 0;
                      autoOpenedRef.current = null;
                      setPlaying(true);
                      setPhase('fight');
                    }}
                  >
                    Erneut ansehen
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => openEval('damage')}>
                    Schaden &amp; Heilung
                  </button>
                  <button className="btn btn-gold" onClick={() => gameStore.finishCombat()}>
                    {victory ? 'Weiter zur Belohnung' : 'Zum Ergebnis'}
                  </button>
                </div>
              </div>
            ) : null}

            {hover && hovered ? (
              <div
                className="arena-tooltip"
                style={{
                  left: `${clamp(hover.clientX - (wrapRef.current?.getBoundingClientRect().left ?? 0) + 14, 8, (wrapRef.current?.clientWidth ?? 400) - 250)}px`,
                  top: `${clamp(hover.clientY - (wrapRef.current?.getBoundingClientRect().top ?? 0) - 10, 8, 400)}px`,
                }}
              >
                <div className="arena-tooltip-name" style={{ color: hovered.side === 'player' ? '#ffe0a3' : '#ffb9a8' }}>
                  {hovered.name}
                  {hovered.isBoss ? ' ♛' : ''}
                </div>
                <div className="arena-tooltip-row">
                  <span>Leben</span>
                  <span>
                    {Math.round(hovered.hp)} / {hovered.maxHp}
                  </span>
                </div>
                {hovered.shield > 0 ? (
                  <div className="arena-tooltip-row">
                    <span>Schild</span>
                    <span>{Math.round(hovered.shield)}</span>
                  </div>
                ) : null}
                <div className="arena-tooltip-row">
                  <span>Aktion</span>
                  <span>{ACTION_LABEL[hovered.action]}</span>
                </div>
                {hovered.statuses.length ? (
                  <div className="arena-tooltip-statuses">
                    {hovered.statuses.map((s) => (
                      <Tooltip key={s} content={<StatusTip id={s} />}>
                        <span style={{ color: STATUSES[s].color }}>{STATUSES[s].glyph}</span>
                      </Tooltip>
                    ))}
                  </div>
                ) : null}
                {hovered.classId ? (
                  <div className="tiny dim" style={{ marginTop: 4 }}>
                    {CLASSES[hovered.classId].name} · Stufe {hovered.tier} · Reichweite{' '}
                    {rangeLabel(hovered.classId, hovered.tier)}
                  </div>
                ) : hovered.enemyId && ENEMIES[hovered.enemyId] ? (
                  <div className="tiny dim" style={{ marginTop: 4 }}>
                    {ENEMIES[hovered.enemyId].desc}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="panel arena-controls">
            {phase === 'deploy' ? (
              <>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-gold"
                    disabled={!team.length}
                    onClick={() => {
                      clockRef.current = { t: 0, playing: true, last: 0, ended: false };
                      artWaitRef.current = 0;
                      setPhase('fight');
                      setPlaying(true);
                      gameStore.fight();
                    }}
                  >
                    <Icon name="sword" /> Kampf beginnen
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setFormationOpen(true)}>
                    Formation bearbeiten
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => { gameStore.resetFormation(); setLocalFormation(null); }}>
                    Standardaufstellung
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => gameStore.setScreen('team')}>
                    Gruppe ändern
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="combat-controls">
                  <button className="btn btn-sm btn-ghost" onClick={() => { clockRef.current.playing = !clockRef.current.playing; setPlaying(clockRef.current.playing); }} disabled={phase === 'done'}>
                    {playing ? 'Pause' : 'Fortsetzen'}
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      if (!result) return;
                      clockRef.current.t = result.durationMs + fightOutroMs(result);
                      clockRef.current.ended = true;
                      clockRef.current.playing = false;
                      setPlaying(false);
                      setPhase('done');
                    }}
                    disabled={phase === 'done'}
                  >
                    Überspringen
                  </button>
                  <div className="progress">
                    <i style={{ width: `${Math.min(100, (hudTime / Math.max(1, result?.durationMs ?? 1)) * 100)}%` }} />
                  </div>
                  <span className="tiny dim">{Math.min(100, Math.round((hudTime / Math.max(1, result?.durationMs ?? 1)) * 100))} %</span>
                  {phase === 'done' ? (
                    <button className="btn btn-ghost" onClick={() => gameStore.finishCombat()}>
                      {victory ? 'Weiter zur Belohnung' : 'Zum Ergebnis'}
                    </button>
                  ) : null}
                </div>
                <div className="row" style={{ marginTop: 10, gap: 18, flexWrap: 'wrap' }}>
                  <span className="tiny dim">
                    Ausgeteilt: <b style={{ color: 'var(--gold)' }}>{Math.round(totals.dealt)}</b>
                  </span>
                  <span className="tiny dim">
                    Erlitten: <b style={{ color: '#ff9c9c' }}>{Math.round(totals.taken)}</b>
                  </span>
                  <span className="tiny dim">
                    Kampfzeit: <b>{(Math.min(playTime, result?.durationMs ?? 0) / 1000).toFixed(1)} s</b>
                  </span>
                  <span className="tiny dim">{REGION_MAP[setup.regionId]?.name}</span>
                </div>
              </>
            )}
          </div>

        </div>

        <aside className="arena-foes">
          <div className="panel arena-foes-panel">
            <div className="panel-title">Gegner</div>
            <div className="foe-list">
              {setup.enemyIds.map((id, i) => {
                const def = ENEMIES[id];
                if (!def) return null;
                const uid = `e-${i}-${id}`;
                // In der Aufstellung liefert der Deploy-Zustand nur die Basiswerte;
                // erst der Kampf kennt die tatsächlich skalierten Werte.
                const live = result ? liveByUid.get(uid) : undefined;
                const isElite = !def.boss && i === eliteIndex;
                const scale = enemyScale(advLevel, setup.elite, !!def.boss);
                const max = live?.maxHp ?? Math.round(def.hp * scale.hp);
                const hp = live ? live.hp : max;
                const ratio = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
                const bossPhase = def.boss && live ? live.phase : null;
                return (
                  <Tooltip key={uid} content={<EnemyTip enemyId={id} advLevel={advLevel} elite={setup.elite} />}>
                    <div className={`foe-row ${def.boss ? 'is-boss' : ''}`.trim()}>
                      <div className="foe-line">
                        {def.boss ? (
                          <span className="foe-boss-mark">
                            <Icon name="skull" />
                          </span>
                        ) : null}
                        <span className="foe-name">{def.name}</span>
                        {def.boss ? (
                          <span className="boss-tag">Boss</span>
                        ) : isElite ? (
                          <span className="boss-tag">Elite</span>
                        ) : null}
                      </div>
                      <div className="foe-bar">
                        <i style={{ width: `${ratio * 100}%` }} />
                      </div>
                      <div className="foe-meta">
                        <span>{def.row === 'front' ? 'Front' : 'Hinten'}</span>
                        <span>
                          {live ? `${Math.max(0, Math.round(hp))} / ${Math.round(max)}` : `${number(max)} HP`}
                          {bossPhase ? ` · Phase ${bossPhase}` : ''}
                        </span>
                      </div>
                    </div>
                  </Tooltip>
                );
              })}
            </div>
            <p className="tiny dim" style={{ marginTop: 10, marginBottom: 0 }}>
              Balken live · Werte im Tooltip
            </p>
          </div>
        </aside>
      </div>

      <Modal open={formationOpen} title="Formation bearbeiten" wide onClose={() => setFormationOpen(false)}>
        <p className="small muted" style={{ marginBottom: 10 }}>
          Dieselbe Formation wie im TeamScreen: links hinten, rechts vorne. Änderungen gelten für
          den nächsten Kampfstart. Die Linie im Feld markiert die Grenze.
        </p>
        <FormationEditor
          run={run}
          onChange={(unitId, pos) => {
            gameStore.moveFormation(unitId, pos);
            setLocalFormation(null);
          }}
          onReset={() => {
            gameStore.resetFormation();
            setLocalFormation(null);
          }}
        />
      </Modal>

      <FloatingWindow
        open={evalOpen}
        onClose={() => setEvalOpen(false)}
        title="Auswertung"
        subtitle={
          !result
            ? 'Noch kein Kampf gestartet'
            : evalTab === 'log'
              ? `Live · ${logLines.length} Einträge`
              : 'Live · gesamter Kampf'
        }
        width={380}
      >
        <div className="eval-tabs" role="group" aria-label="Auswertung">
          <button
            type="button"
            id="eval-tab-log"
            aria-pressed={evalTab === 'log'}
            aria-controls="eval-panel"
            className={`eval-tab ${evalTab === 'log' ? 'active' : ''}`.trim()}
            onClick={() => setEvalTab('log')}
          >
            Kampfverlauf <span>{logLines.length}</span>
          </button>
          <button
            type="button"
            id="eval-tab-damage"
            aria-pressed={evalTab === 'damage'}
            aria-controls="eval-panel"
            className={`eval-tab ${evalTab === 'damage' ? 'active' : ''}`.trim()}
            onClick={() => setEvalTab('damage')}
          >
            Schaden &amp; Heilung
          </button>
        </div>

        <div
          id="eval-panel"
          role="region"
          aria-label={evalTab === 'log' ? 'Kampfverlauf' : 'Schaden und Heilung'}
          className="eval-panel"
        >
        {evalTab === 'log' ? (
          <div
            className="combat-log floating-log"
            ref={logBodyRef}
            onScroll={() => {
              const el = logBodyRef.current;
              if (el) logPinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
            }}
          >
            <span className="sr-only" aria-live="polite">
              {logLines[logLines.length - 1] ?? ''}
            </span>
            {logLines.length === 0 ? <div className="small dim">Noch keine Ereignisse.</div> : null}
            {logLines.map((line, i) => (
              <div key={i} className="log-line">
                {line}
              </div>
            ))}
          </div>
        ) : !result ? (
          <p className="small dim" style={{ margin: 0 }}>
            Sobald der Kampf beginnt, erscheinen hier Schaden und Heilung jeder Einheit.
          </p>
        ) : (
          <div className="breakdown">
            <div className="breakdown-summary">
              <span>
                Ausgeteilt <b className="gold">{number(totals.dealt)}</b>
              </span>
              <span>
                Erlitten <b className="red">{number(totals.taken)}</b>
              </span>
              <span>
                Heilung <b className="green">{number(groupHealed)}</b>
              </span>
            </div>
            <table className="spread">
              <thead>
                <tr>
                  <th>Einheit</th>
                  <th>Ausgeteilt</th>
                  <th>Erlitten</th>
                  <th>Heilung</th>
                </tr>
              </thead>
              <tbody>
                <tr className="spread-group">
                  <td colSpan={4}>Deine Legion</td>
                </tr>
                {breakdown
                  .filter((row) => row.side === 'player')
                  .map((row) => (
                    <SpreadRow key={row.uid} row={row} maxDealt={maxDealt} maxTaken={maxTaken} maxHealed={maxHealed} />
                  ))}
                {breakdown.some((row) => row.side === 'enemy') ? (
                  <tr className="spread-group">
                    <td colSpan={4}>Gegner</td>
                  </tr>
                ) : null}
                {breakdown
                  .filter((row) => row.side === 'enemy')
                  .map((row) => (
                    <SpreadRow key={row.uid} row={row} maxDealt={maxDealt} maxTaken={maxTaken} maxHealed={maxHealed} />
                  ))}
              </tbody>
            </table>
            <p className="tiny dim" style={{ margin: '8px 0 0' }}>
              „Heilung“ ist die verteilte Heilung. „Sonstige Quellen“ bündelt Effekte ohne Verursacher
              (z. B. Brand). Die Werte laufen mit der Wiedergabe mit.
            </p>
          </div>
        )}
        </div>
      </FloatingWindow>
    </div>
  );
}

function SpreadRow({
  row,
  maxDealt,
  maxTaken,
  maxHealed,
}: {
  row: UnitTotals;
  maxDealt: number;
  maxTaken: number;
  maxHealed: number;
}) {
  return (
    <tr className={row.isBoss ? 'is-boss' : ''}>
      <td className="spread-name">
        <span>
          {row.uid.startsWith('summon-') ? '↳ ' : ''}
          {row.name}
        </span>
        {row.isBoss ? <span className="boss-tag">Boss</span> : null}
      </td>
      <SpreadCell value={row.dealt} max={maxDealt} tone="gold" />
      <SpreadCell value={row.taken} max={maxTaken} tone="red" />
      <SpreadCell
        value={row.healed}
        max={maxHealed}
        tone="green"
        title={`${row.name}: ${number(row.received)} Heilung erhalten`}
        sub={row.received > 0 ? `${number(row.received)} erhalten` : undefined}
      />
    </tr>
  );
}

function SpreadCell({
  value,
  max,
  tone,
  title,
  sub,
}: {
  value: number;
  max: number;
  tone: 'gold' | 'red' | 'green';
  title?: string;
  sub?: string;
}) {
  const share = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <td className="spread-value" title={title}>
      <span>{number(value)}</span>
      <i className={`spread-bar ${tone}`} style={{ width: `${share}%` }} />
      {sub ? <span className="spread-sub">{sub}</span> : null}
    </td>
  );
}

const ACTION_LABEL: Record<string, string> = {
  idle: 'Bereit',
  walk: 'Geht',
  run: 'Läuft',
  attack: 'Angriff',
  cast: 'Zauber',
  hit: 'Getroffen',
  dodge: 'Weicht aus',
  block: 'Blockt',
  death: 'Gefallen',
  victory: 'Sieg',
};
