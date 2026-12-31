import { describe, expect, it } from 'vitest';
import type { MapNode, NodeType } from '../types';
import {
  BOARD_HEIGHT,
  layoutMode,
  STACKED_NODE,
  STACKED_PAD,
  STACKED_ROW,
  boardHeight,
  fitScale,
  mapModeFor,
  positionOf,
} from '../../ui/mapLayout';

/**
 * Die Karte hat drei Layout-Modi (breit, verkleinert, gestapelt). Der Test
 * hält die Zuordnung Etappe/Spur fest, damit ein Umbau nicht still Knoten
 * übereinander schiebt oder den Boss aus der Mitte reißt.
 */
function node(depth: number, lane: number, type: NodeType = 'battle'): MapNode {
  return {
    id: `n-${depth}-${lane}`,
    depth,
    lane,
    type,
    next: [],
    visited: false,
    seed: 1,
  };
}

const COLUMNS = 10;

describe('Karten-Layout', () => {
  it('wählt den Modus anhand der Containerbreite', () => {
    expect(mapModeFor(968)).toBe('wide');
    expect(mapModeFor(900)).toBe('wide');
    expect(mapModeFor(899)).toBe('fit');
    expect(mapModeFor(720)).toBe('fit');
    expect(mapModeFor(719)).toBe('stacked');
    expect(mapModeFor(316)).toBe('stacked');
  });

  it('hält den Desktop waagerecht und verkleinert ihn, solange das Band lesbar bleibt', () => {
    expect(layoutMode(950, true)).toBe('wide');
    expect(layoutMode(826, true)).toBe('fit');
    expect(layoutMode(690, true)).toBe('fit');
    expect(layoutMode(577, true)).toBe('stacked');
    expect(layoutMode(950, false)).toBe('wide');
    expect(layoutMode(810, false)).toBe('fit');
    expect(layoutMode(577, false)).toBe('stacked');
  });

  it('verkleinert das Band nur so weit wie nötig', () => {
    expect(fitScale(900)).toBe(1);
    expect(fitScale(810)).toBeCloseTo(0.9, 5);
    expect(fitScale(720)).toBeCloseTo(0.8, 5);
    expect(fitScale(675)).toBeCloseTo(0.75, 5);
    expect(fitScale(600)).toBe(0.75);
  });

  it('hält die Desktop-Positionen unverändert', () => {
    expect(positionOf(node(0, 0), COLUMNS, 'wide')).toEqual({ left: 4, top: 18 });
    expect(positionOf(node(0, 2), COLUMNS, 'wide')).toEqual({ left: 4, top: 82 });
    expect(positionOf(node(9, 2), COLUMNS, 'wide')).toEqual({ left: 96, top: 82 });
    expect(positionOf(node(9, 1, 'boss'), COLUMNS, 'wide')).toEqual({ left: 96, top: 50 });
    expect(positionOf(node(0, 0), COLUMNS, 'fit')).toEqual(positionOf(node(0, 0), COLUMNS, 'wide'));
  });

  it('legt gestapelt jede Etappe tiefer und jede Spur seitlich', () => {
    const lefts = [0, 1, 2].map((lane) => positionOf(node(3, lane), COLUMNS, 'stacked').left);
    expect(new Set(lefts).size).toBe(3);
    expect(lefts[0]).toBeLessThan(lefts[1]);
    expect(lefts[1]).toBeLessThan(lefts[2]);
    const tops = Array.from({ length: COLUMNS }, (_, depth) => positionOf(node(depth, 1), COLUMNS, 'stacked').top);
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1]);
    expect(positionOf(node(COLUMNS - 1, 1, 'boss'), COLUMNS, 'stacked').left).toBe(50);
  });

  it('gibt dem gestapelten Brett genug Höhe für Knoten und Labels', () => {
    expect(boardHeight(COLUMNS, 'wide')).toBe(BOARD_HEIGHT);
    expect(boardHeight(COLUMNS, 'stacked')).toBe(STACKED_ROW * COLUMNS + STACKED_PAD);
    const spacing = (boardHeight(COLUMNS, 'stacked') * 0.86) / (COLUMNS - 1);
    // Knoten + Beschriftung darunter müssen zwischen zwei Reihen passen.
    expect(spacing).toBeGreaterThan(STACKED_NODE + 10);
  });
});
