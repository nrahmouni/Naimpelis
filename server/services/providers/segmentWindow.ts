// The first viewer streams immediately. Followers can leave after a bounded wait
// without taking ownership of another viewer's download.
export class SegmentWindow {
  private pending = new Map<string, Promise<void>>();

  async run<T>(key: string, serve: () => Promise<T>, waitMs = 1800): Promise<T> {
    const active = this.pending.get(key);
    if (active) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([active, new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs); })]);
      } finally {
        clearTimeout(timer);
      }
      // serve checks the completed cache first. Never remove a newer owner's lock.
      return serve();
    }
    let release!: () => void;
    this.pending.set(key, new Promise<void>(resolve => { release = resolve; }));
    try {
      return await serve();
    } finally {
      this.pending.delete(key);
      release();
    }
  }
}

export class SegmentCollector {
  private chunks: Buffer[] | null = [];
  private size = 0;
  constructor(private limit: number) {}
  append(chunk: Buffer) {
    if (!this.chunks) return;
    this.size += chunk.length;
    if (this.size > this.limit) this.chunks = null;
    else this.chunks.push(chunk);
  }
  finish(expectedBytes: number | null): Buffer | null {
    if (!this.chunks || !this.size || (expectedBytes !== null && expectedBytes !== this.size)) return null;
    return this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.size);
  }
}
