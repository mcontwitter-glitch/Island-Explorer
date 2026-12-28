// Small promise-based pool of terrain workers.
import TerrainWorker from './terrain.worker?worker';

type Job = { msg: any; resolve: (v: any) => void; prio: number };
export class WorkerPool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private pending = new Map<number, (v: any) => void>();
  private nextId = 1;
  constructor(count: number) {
    for (let i = 0; i < count; i++) {
      const w = new TerrainWorker();
      w.onmessage = (e) => {
        const cb = this.pending.get(e.data.id);
        this.pending.delete(e.data.id);
        this.idle.push(w);
        this.pump();
        cb?.(e.data);
      };
      w.onerror = (e) => console.warn('terrain worker error', e.message);
      this.workers.push(w); this.idle.push(w);
    }
  }
  run<T = any>(msg: any, prio = 0): Promise<T> {
    return new Promise((resolve) => { this.queue.push({ msg, resolve, prio }); this.queue.sort((a, b) => b.prio - a.prio); this.pump(); });
  }
  get busy() { return this.queue.length + this.pending.size; }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!, j = this.queue.shift()!;
      const id = this.nextId++;
      this.pending.set(id, j.resolve);
      w.postMessage({ ...j.msg, id });
    }
  }
}
