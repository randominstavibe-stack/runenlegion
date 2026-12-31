import { useEffect, useState } from 'react';
import { gameStore, useGame } from '../../game/store';
import { absorbPreview, teamUnits } from '../../game/systems/run';
import { AbsorbPreviewPanel } from '../AbsorbPreview';
import { UnitPicker } from '../UnitPicker';
import { Modal, Panel } from '../components';
import { UnitTip } from '../Tooltips';

export function AbsorbScreen() {
  const { save, ui } = useGame();
  const run = save.run;
  const [targetId, setTargetId] = useState<string | null>(ui.selectedUnitId);
  const [donorId, setDonorId] = useState<string | null>(ui.selectedDonorId);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!targetId && run?.roster[0]) setTargetId(run.roster[0].id);
  }, [run, targetId]);

  if (!run) return null;
  const target = run.roster.find((u) => u.id === targetId) ?? run.roster[0];
  const donor = run.roster.find((u) => u.id === donorId);
  const preview = target && donor ? absorbPreview(run, target.id, donor.id) : null;
  const targetInTeam = target ? run.team.some((s) => s?.unitId === target.id) : false;
  const teamIds = run.team.filter(Boolean).map((s) => s!.unitId);

  return (
    <div className="screen-enter">
      <div className="screen-head">
        <div>
          <div className="screen-kicker">Absorption</div>
          <h1 className="screen-title">Stärke durch Opfer</h1>
          <p className="screen-sub">
            Eine Einheit wird geopfert, um eine andere zu stärken: +1 Level, Absorptionspunkte,
            mögliche Entwicklung und ein möglicher Imprint. Ausrüstung des Opfers wandert zurück ins
            Inventar.
          </p>
        </div>
        <div className="row">
          <button className="btn btn-ghost" onClick={() => gameStore.setScreen('team')}>
            Zur Aufstellung
          </button>
          <button className="btn btn-ghost" onClick={() => gameStore.setScreen('roster')}>
            Zur Übersicht
          </button>
        </div>
      </div>

      <div className="absorb-layout">
        <Panel title="Ziel der Absorption" actions={targetInTeam ? <span className="tag gold">Aktiv</span> : null}>
          <UnitPicker
            units={run.roster}
            value={target?.id ?? null}
            onChange={(unitId) => {
              setTargetId(unitId);
              if (donorId === unitId) setDonorId(null);
            }}
            label="Ziel der Absorption"
            meta={(u) => `${u.absorbPoints} AP`}
            teamIds={teamIds}
            renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
          />
          <div className="tiny dim" style={{ marginTop: 8 }}>
            {targetInTeam ? 'Das Ziel ist Teil der aktiven Gruppe.' : 'Das Ziel sitzt derzeit in der Reserve.'}
          </div>
        </Panel>

        <Panel title="Opfer wählen">
          <UnitPicker
            units={run.roster.filter((u) => u.id !== target?.id)}
            value={donorId}
            onChange={setDonorId}
            label="Opfer wählen"
            meta={(u) => `${u.imprints.length} Imprints`}
            teamIds={teamIds}
            badge={() => <span className="tag danger">Opfern</span>}
            renderTip={(u) => <UnitTip run={run} unitId={u.id} />}
          />
          {run.roster.length <= 1 ? <div className="small bad">Die letzte Einheit kann nicht absorbiert werden.</div> : null}
        </Panel>
      </div>

      {preview && target && donor ? (
        <Panel
          title="Vorschau"
          className="absorb-preview-panel"
          actions={<span className="tag gold">+{preview.gain} AP</span>}
        >
          <AbsorbPreviewPanel preview={preview} target={target} donor={donor} />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-danger" onClick={() => setConfirm(true)} disabled={!preview.valid}>
              Absorption bestätigen
            </button>
            {preview.valid ? null : <span className="small bad">{preview.reason}</span>}
            <span className="tiny dim">
              Tipp: Dieselbe Vorschau erscheint auch, wenn du das Opfer auf dem Aufstellungsboard auf das Ziel ziehst.
            </span>
          </div>
        </Panel>
      ) : (
        <Panel>
          <div className="center muted" style={{ padding: 10 }}>
            Wähle ein Ziel und ein Opfer, um die vollständige Vorschau zu sehen.
          </div>
        </Panel>
      )}

      <Modal
        open={confirm}
        title="Opfer bestätigen"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Abbrechen</button>
            <button
              className="btn btn-danger"
              onClick={() => {
                if (!target || !donor) return;
                gameStore.absorb(target.id, donor.id);
                setConfirm(false);
                setDonorId(null);
              }}
            >
              Endgültig absorbieren
            </button>
          </>
        }
      >
        {target && donor && preview ? (
          <div>
            <p className="small">
              <b className="bad">{preview.donorName}</b> (Lv. {donor.level}, Stufe {donor.tier}) wird
              dauerhaft verbraucht, um <b className="gold">{preview.targetName}</b> zu stärken.
            </p>
            <div className="preview-grid" style={{ marginTop: 10 }}>
              <div><span className="muted">Level</span><b>{preview.levelBefore} → {preview.levelAfter}</b></div>
              <div><span className="muted">Absorptionspunkte</span><b>{preview.pointsBefore} → {preview.pointsAfter}</b></div>
              <div><span className="muted">Gesamtleben</span><b>{preview.statsBefore.maxHp} → {preview.statsAfter.maxHp}</b></div>
              <div><span className="muted">Entwicklung</span><b>{preview.evolves ? 'Neue Stufe' : `Stufe ${preview.tierAfter}`}</b></div>
            </div>
            <div className="small bad" style={{ marginTop: 10 }}>
              Das Opfer und seine Imprints werden dauerhaft entfernt. Ausrüstung wandert ins Inventar.
            </div>
          </div>
        ) : null}
      </Modal>

      <div className="tiny dim" style={{ marginTop: 12 }}>
        Einheiten in der Gruppe: {teamUnits(run).length}. Nach der Absorption wird die Gruppe
        automatisch aufgefüllt.
      </div>
    </div>
  );
}
