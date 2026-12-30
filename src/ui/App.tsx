import { lazy, Suspense, useEffect, useState } from 'react';
import { hydrateVocabularyFromEnv, stepRunner, usePlaygroundStore } from '../state/store';
import { Hero } from './Hero';

const VocabularySection = lazy(async () => {
  const module = await import('./VocabularySection');
  return { default: module.VocabularySection };
});

// 30 Hz keeps the walker moving smoothly while halving the store writes and
// React work that a 60 Hz loop would add to the main thread on a throttled
// phone. The runner still advances by the same elapsed time, so cue timing and
// route speed do not change.
const FIXED_DT_MS = 1000 / 30;

export function App() {
  const vocabularyId = usePlaygroundStore((state) => state.vocabulary.id);
  const [loadVocabulary, setLoadVocabulary] = useState(false);

  useEffect(() => {
    void hydrateVocabularyFromEnv();
  }, []);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let idleId: number | undefined;
    const load = () => setLoadVocabulary(true);

    if ('requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(load, { timeout: 1_500 });
    } else {
      timeoutId = setTimeout(load, 250);
    }

    return () => {
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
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
      {loadVocabulary ? (
        <Suspense fallback={<VocabularyLoading />}>
          <VocabularySection />
        </Suspense>
      ) : (
        <VocabularyLoading />
      )}
    </main>
  );
}

function VocabularyLoading() {
  return (
    <section
      aria-labelledby="vocabulary-title"
      className="mx-auto max-w-[var(--container-max)] px-4 pb-14 pt-2 sm:px-6 sm:pb-16 sm:pt-4"
    >
      <div className="clay-card min-h-48 p-4 sm:p-5">
        <h2
          id="vocabulary-title"
          className="font-display text-section font-extrabold tracking-tight text-[var(--ink)]"
        >
          Cues
        </h2>
        <p role="status" className="mt-4 text-sm text-[var(--ink-muted)]">
          Loading cue controls…
        </p>
      </div>
    </section>
  );
}
