import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('loads the TV racing engine when a race opens', () => {
  const receiver = readFileSync('public/tv-receiver.html', 'utf8');
  expect(receiver).not.toMatch(/<script[^>]+src="[^"]*riffan-racing-3d/);
  const loader = readFileSync('public/tv/tv-games-racing.js', 'utf8');
  expect(loader).toContain('/vendor/riffan-racing-3d.iife.js');
});
