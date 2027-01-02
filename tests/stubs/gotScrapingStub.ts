/**
 * Stub de `got-scraping` para la suite de Vitest.
 *
 * La librería real construye un `HeaderGenerator` en el ámbito del módulo
 * (lee definiciones Bayesianas empaquetadas) y eso lanza
 * "SyntaxError: Unexpected end of JSON input" al cargarse en el entorno jsdom.
 * En tests nunca debe ejecutarse una petición real: los módulos del server
 * que la usan (`server/utils/stealthHttpClient.ts`) se mockean a través de
 * `tlsFetch`/`httpClient`. Este stub satisface los imports estáticos sin
 * ejecutar nada.
 */

import { EventEmitter } from 'node:events';

const notImplemented = (name: string) => () => {
  throw new Error(
    `[vitest] got-scraping.${name} no debe ejecutarse en tests: mockea tlsFetch/httpClient o usa LOAD_BASE_URL contra un server real.`,
  );
};

/**
 * Agent keep-alive mínimo (equivalente funcional a TransformHeadersAgent sin
 * tocar headers): satisface `new TransformHeadersAgent(innerAgent)` en tests.
 */
export class TransformHeadersAgent extends EventEmitter {
  constructor(public inner: unknown) {
    super();
    void inner;
  }
}

/**
 * Stream HTTP mínimo para probes de timeout en tests (got-scraping.stream).
 * Emite `error` de forma asíncrona, como una conexión rechazada real.
 */
class StubProbeStream extends EventEmitter {
  options: { timeout?: Record<string, unknown> };

  constructor(options: { timeout?: Record<string, unknown> } = {}) {
    super();
    this.options = options;
    setTimeout(() => this.emit('error', new Error('ECONNREFUSED (stub)')), 0);
  }

  destroy(): void {}
}

const stubStream = (
  _url: string,
  options: { timeout?: Record<string, unknown> } = {},
): StubProbeStream => {
  void _url;
  return new StubProbeStream(options);
};

export const get = notImplemented('get');
export const gotScraping = Object.assign(notImplemented('gotScraping'), {
  stream: stubStream,
});
export const headerGenerator = notImplemented('headerGenerator');
export const agent = notImplemented('agent');
export const createHeaderGenerator = notImplemented('createHeaderGenerator');
export const resolveProtocol = notImplemented('resolveProtocol');
export const getHeaders = notImplemented('getHeaders');

export default {
  get: notImplemented('get (default export)'),
  gotScraping,
};