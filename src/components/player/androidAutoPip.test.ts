// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { armAndroidPip } from './androidAutoPip';

afterEach(()=>{
  window.dispatchEvent(new Event('pagehide'));
  vi.restoreAllMocks();
});

it('never prompts browsers or older apps',()=>{
  const prompt = vi.spyOn(window,'prompt').mockReturnValue('ok');
  expect(armAndroidPip()).toBeUndefined();
  expect(prompt).not.toHaveBeenCalled();
});
it('keeps auto PiP armed for active owners across visibility changes until pause',()=>{
  vi.spyOn(navigator,'userAgent','get').mockReturnValue('Android NaimCineMobile RiffanAutoPip/1');
  const prompt = vi.spyOn(window,'prompt').mockReturnValue('ok');
  const stop = armAndroidPip()!;
  const stopLocal = armAndroidPip()!;
  document.dispatchEvent(new Event('visibilitychange'));
  stop();
  expect(prompt.mock.calls).toEqual([['__riffan_auto_pip__','1']]);
  stopLocal();
  expect(prompt).toHaveBeenLastCalledWith('__riffan_auto_pip__','0');
  expect(prompt).toHaveBeenCalledTimes(2);
});
