import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BOARD_WIDTH, DESKTOP_MIN_WIDTH, fitScale, layoutMode, type MapMode } from './mapLayout';

/**
 * Misst den Karten-Container (nicht den Viewport): die Karte entscheidet am
 * Platz, den sie tatsächlich hat, ob das 900-px-Band passt, verkleinert werden
 * muss oder senkrecht gelegt wird.
 */
export function useMapLayout<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(() =>
    typeof window === 'undefined' ? BOARD_WIDTH : Math.max(320, window.innerWidth - 80),
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auf Desktop-Fenstern bleibt die Karte waagerecht; bei Platzmangel wird sie
  // verkleinert, statt waagerecht zu scrollen.
  const desktopQuery = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;
  const [desktop, setDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(desktopQuery).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(desktopQuery);
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [desktopQuery]);

  const mode: MapMode = layoutMode(width, desktop);
  return { ref, mode, scale: mode === 'fit' ? fitScale(width) : 1 };
}
