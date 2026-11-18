import { describe, expect, it } from 'vitest';
import { createBrowserCompressor } from './compression';

describe('createBrowserCompressor', () => {
  it('round-trips bytes when CompressionStream is available', async () => {
    const comp = createBrowserCompressor();
    expect(comp).toBeDefined();
    if (!comp) return;
    const input = new TextEncoder().encode('wayfinder haptic vocabulary test payload');
    const compressed = await comp.compress(input);
    const decompressed = await comp.decompress(compressed);
    expect(decompressed).toEqual(input);
  });
});
