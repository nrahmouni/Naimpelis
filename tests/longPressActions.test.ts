import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyLongPressContext,
  cleanLabelText,
  computePopoverPosition,
} from '../src/utils/longPressActions';

const BASE_INPUT = {
  isInsideMenu: false,
  isFormControl: false,
  isCloseControl: false,
  isOptedOut: false,
  isMediaCard: false,
  isLiveItem: false,
  isPlayerControl: false,
  isInteractiveElement: false,
};

describe('longPressActions pure helpers', () => {
  it('excludes controls inside the long-press menu, form inputs, close buttons, and opt-outs', () => {
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isInsideMenu: true, isMediaCard: true }), null);
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isFormControl: true, isInteractiveElement: true }), null);
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isCloseControl: true, isPlayerControl: true }), null);
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isOptedOut: true, isLiveItem: true }), null);
  });

  it('prioritizes media-card, live-item, player-control, and nav-or-card cleanly', () => {
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isMediaCard: true, isInteractiveElement: true }), 'media-card');
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isLiveItem: true, isInteractiveElement: true }), 'live-item');
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isPlayerControl: true, isInteractiveElement: true }), 'player-control');
    assert.equal(classifyLongPressContext({ ...BASE_INPUT, isInteractiveElement: true }), 'nav-or-card');
    assert.equal(classifyLongPressContext(BASE_INPUT), null);
  });

  it('normalizes whitespace and truncates long titles gracefully', () => {
    assert.equal(cleanLabelText('  La   Casa\n  de Papel  '), 'La Casa de Papel');
    assert.equal(cleanLabelText('   '), '');
    assert.equal(cleanLabelText('ABCDEFGHIJ', 6), 'ABCDE…');
  });

  it('clamps desktop popover coordinates within viewport bounds', () => {
    const nearTopLeft = computePopoverPosition(10, 10, 1440, 900, 260, 220, 12);
    assert.ok(nearTopLeft.left >= 12);
    assert.ok(nearTopLeft.top >= 12);

    const nearBottomRight = computePopoverPosition(1430, 880, 1440, 900, 260, 220, 12);
    assert.ok(nearBottomRight.left <= 1440 - 260 - 12);
    assert.ok(nearBottomRight.top <= 900 - 220 - 12);
    assert.ok(nearBottomRight.top < 880);
  });
});
