import type { Compressor } from '../core/codec';

async function pipe(
  data: Uint8Array,
  transform: ReadableWritablePair<Uint8Array, BufferSource>,
): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function createBrowserCompressor(): Compressor | undefined {
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
    return undefined;
  }
  return {
    compress: (data) => pipe(data, new CompressionStream('deflate-raw')),
    decompress: (data) => pipe(data, new DecompressionStream('deflate-raw')),
  };
}
