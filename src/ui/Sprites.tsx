import { useEffect, useState } from 'react';
import { CLASSES } from '../game/data/classes';
import type { ClassId } from '../game/types';
import { portraitUrl, tierOf } from './arena/assets';
import { pixelPortraitUrl } from './arena/pixel';

/**
 * Pixel-Porträt einer Klasse/Stufe.
 *
 * Das Bild kommt aus `public/assets/characters` und läuft durch dieselbe
 * Pixel-Pipeline wie die Arena: grobes Raster, wenige Farbstufen, harte Kanten.
 * Fehlt die Datei, bleibt die Stelle leer – ein Ersatzbild gibt es nicht mehr;
 * `sprites.test.ts` sichert alle vorhandenen Stufen ab.
 */
export function UnitSprite({
  classId,
  tier,
  size = 96,
  animate = true,
  className = '',
}: {
  classId: ClassId;
  tier: number;
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  // Zustand hängt an Klasse/Stufe/Höhe: Wird dieselbe Komponente für eine
  // andere Einheit wiederverwendet, darf weder das alte Porträt noch ein alter
  // Ladefehler stehen bleiben.
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [pixel, setPixel] = useState<{ key: string; url: string } | null>(null);
  const height = Math.round(size * 1.16);
  // Nie eine Stufe anfragen, die es für die Klasse nicht gibt.
  const t = tierOf(classId, tier);
  const artKey = `${classId}:${t}:${height}`;

  useEffect(() => {
    let alive = true;
    pixelPortraitUrl(portraitUrl(classId, tier), height).then((url) => {
      if (alive && url) setPixel({ key: artKey, url });
    });
    return () => {
      alive = false;
    };
  }, [artKey, classId, tier, height]);

  if (failedKey === artKey) {
    // Kein Ersatzartwork, aber auch kein kollabierendes Raster: Die Fläche
    // bleibt in Porträtgröße stehen und behält den Namen für Screenreader.
    return (
      <span
        className={`sprite sheet-sprite ${className}`}
        style={{ display: 'inline-block', height, width: Math.round(height * 0.85) }}
        role="img"
        aria-label={CLASSES[classId].evolutions[t - 1].name}
      />
    );
  }

  return (
    <img
      src={pixel?.key === artKey ? pixel.url : portraitUrl(classId, tier)}
      alt={CLASSES[classId].evolutions[t - 1].name}
      className={`sprite sheet-sprite ${animate ? 'idle' : ''} ${className}`}
      style={{ height, width: 'auto', imageRendering: 'pixelated' }}
      draggable={false}
      onError={() => setFailedKey(artKey)}
    />
  );
}
