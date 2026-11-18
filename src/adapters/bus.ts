import type { CueId, Pattern } from '../core/types';

export interface HapticAdapter {
  play(pattern: Pattern): void;
  stop(): void;
}

export interface HapticMeta {
  source?: 'runner' | 'preview' | 'editor';
  cue?: CueId;
}

export interface HapticBus {
  play(pattern: Pattern, meta?: HapticMeta): void;
  stop(): void;
  subscribe(adapter: HapticAdapter): () => void;
}

export function createHapticBus(): HapticBus {
  const adapters = new Set<HapticAdapter>();

  return {
    play(pattern) {
      for (const adapter of adapters) adapter.play(pattern);
    },
    stop() {
      for (const adapter of adapters) adapter.stop();
    },
    subscribe(adapter) {
      adapters.add(adapter);
      return () => {
        adapters.delete(adapter);
      };
    },
  };
}
