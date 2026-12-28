import type express from 'express';
import { registerSystemMiscRoutes } from '../../routes/systemMiscRoutes.ts';
import { registerSnakeSelfieRoutes } from '../../routes/snakeSelfieRoutes.ts';

export interface EarlyRouteDeps {
  rootDir: string;
  getPublicOrigin: (req: express.Request) => string;
}

export function registerEarlyRoutes(app: express.Express, deps: EarlyRouteDeps): void {
  registerSystemMiscRoutes(app, {
    rootDir: deps.rootDir,
    getPublicOrigin: deps.getPublicOrigin,
  });
  registerSnakeSelfieRoutes(app, deps.getPublicOrigin);
}
