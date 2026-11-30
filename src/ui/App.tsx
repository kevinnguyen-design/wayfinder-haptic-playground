import { useEffect } from 'react';
import { hydrateVocabularyFromEnv, stepRunner, usePlaygroundStore } from '../state/store';
import { Hero } from './Hero';
import { VocabularySection } from './VocabularySection';

// 30 Hz keeps the walker moving smoothly while halving the store writes and
// React work that a 60 Hz loop would add to the main thread on a throttled
// phone. The runner still advances by the same elapsed time, so cue timing and
// route speed do not change.
const FIXED_DT_MS = 1000 / 30;

export function App() {
  const vocabularyId = usePlaygroundStore((state) => state.vocabulary.id);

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
    <main data-vocabulary-id={vocabularyId}>
      <a
        href="#vocabulary-title"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:min-h-[44px] focus:inline-flex focus:items-center focus:border focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--ink)]"
      >
        Skip to vocabulary
      </a>
      <Hero />
      <VocabularySection />
    </main>
  );
}
