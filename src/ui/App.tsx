import { useEffect } from 'react';
import { hydrateVocabularyFromEnv, stepRunner } from '../state/store';
import { Hero } from './Hero';

const FIXED_DT_MS = 1000 / 60;

export function App() {
  useEffect(() => {
    void hydrateVocabularyFromEnv();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let accMs = 0;

    // Step one initial frame immediately so `start` fires with zero clicks.
    stepRunner(FIXED_DT_MS);

    function frame(now: number) {
      if (!document.hidden) {
        const elapsed = Math.min(100, Math.max(0, now - lastTs));
        accMs += elapsed;
        while (accMs >= FIXED_DT_MS) {
          stepRunner(FIXED_DT_MS);
          accMs -= FIXED_DT_MS;
        }
      }
      lastTs = now;
      rafId = requestAnimationFrame(frame);
    }

    function onVisibilityChange() {
      lastTs = performance.now();
      accMs = 0;
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <main>
      <Hero />
    </main>
  );
}
