/**
 * Module Web Worker that builds city chunks off the main thread.
 *
 * Requests are queued and built one per macrotask, so a cancel message
 * (chunk no longer wanted) can still remove a queued request before it is
 * built. Prop templates (with their baked AO) are cached here for the life
 * of the page.
 */
import { type BuildMessage, type CancelMessage, handleChunkRequest } from './city-builders';
import type { PropTemplates } from './city-chunk';

interface WorkerScope {
  onmessage: ((e: MessageEvent<BuildMessage | CancelMessage>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

const cache = new Map<number, PropTemplates>();
const queue: BuildMessage[] = [];
let scheduled = false;

function schedule(): void {
  if (scheduled || queue.length === 0) return;
  scheduled = true;
  setTimeout(pump, 0);
}

function pump(): void {
  scheduled = false;
  const msg = queue.shift();
  if (msg) {
    try {
      const { response, transfer } = handleChunkRequest(msg, cache);
      scope.postMessage(response, transfer);
    } catch (err) {
      scope.postMessage({ id: msg.id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  schedule();
}

scope.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    const i = queue.findIndex((q) => q.id === msg.id);
    if (i >= 0) queue.splice(i, 1);
    return;
  }
  queue.push(msg);
  schedule();
};
