/** Injectable timers so table orchestration can run under fake time in tests. */
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

interface TimerGlobals {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Uses the host environment's timers (browser or Node). */
export const realScheduler: Scheduler = {
  setTimeout: (fn, ms) => (globalThis as unknown as TimerGlobals).setTimeout(fn, ms),
  clearTimeout: (handle) => (globalThis as unknown as TimerGlobals).clearTimeout(handle),
};

interface ManualTask {
  id: number;
  at: number;
  fn: () => void;
}

/** Deterministic virtual-time scheduler for tests. */
export class ManualScheduler implements Scheduler {
  private now = 0;
  private nextId = 1;
  private tasks: ManualTask[] = [];

  setTimeout(fn: () => void, ms: number): unknown {
    const task = { id: this.nextId++, at: this.now + Math.max(0, ms), fn };
    this.tasks.push(task);
    return task.id;
  }

  clearTimeout(handle: unknown): void {
    this.tasks = this.tasks.filter((t) => t.id !== handle);
  }

  get pending(): number {
    return this.tasks.length;
  }

  get time(): number {
    return this.now;
  }

  /** Runs the earliest task; returns false if none is pending. */
  step(): boolean {
    if (this.tasks.length === 0) return false;
    this.tasks.sort((a, b) => a.at - b.at || a.id - b.id);
    const task = this.tasks.shift() as ManualTask;
    this.now = Math.max(this.now, task.at);
    task.fn();
    return true;
  }

  /** Advances virtual time by `ms`, running every task due in that window. */
  advance(ms: number): void {
    const target = this.now + ms;
    for (;;) {
      this.tasks.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.tasks[0];
      if (!next || next.at > target) break;
      this.step();
    }
    this.now = target;
  }

  /** Runs tasks until none remain (or `limit` tasks ran). */
  runAll(limit = 1_000_000): number {
    let count = 0;
    while (count < limit && this.step()) count++;
    return count;
  }
}
