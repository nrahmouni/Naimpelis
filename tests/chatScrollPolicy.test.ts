import { describe, expect, it } from 'vitest';
import { countNewChatMessages, isNearChatEnd } from '../src/components/party/chatScrollPolicy';
describe('room chat scroll policy',()=>{
  it('follows messages only near the end',()=>{
    expect(isNearChatEnd(900,1200,300)).toBe(true);
    expect(isNearChatEnd(820,1200,300)).toBe(true);
    expect(isNearChatEnd(400,1200,300)).toBe(false);
  });
  it('counts new messages despite trimming old history',()=>{
    expect(countNewChatMessages(['b','c','d'],'b')).toBe(2);
    expect(countNewChatMessages(['b','c'],'c')).toBe(0);
    expect(countNewChatMessages(['x'],'b')).toBe(0);
    expect(countNewChatMessages(['x'],null)).toBe(0);
  });
});
