declare module 'lenis' {
  export default class Lenis {
    constructor(options?: any);
    destroy(): void;
    raf(time: number): void;
    on(event: string, callback: (...args: any[]) => void): void;
    off(event: string, callback: (...args: any[]) => void): void;
    scrollTo(target: any, options?: any): void;
    scroll?: number;
    velocity?: number;
    isStopped?: boolean;
    isScrolling?: boolean;
  }
}
