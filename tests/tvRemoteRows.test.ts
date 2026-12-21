import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

it('keeps horizontal D-pad travel in the row and restores the last shortcut from the rail', () => {
  const js = readFileSync('public/tv/tv-nav-voice.js', 'utf8');
  let focused = 'guide';
  function target(id:string,left:number,top:number) {
    return {el:{id,focus(){focused=id;},getAttribute(){return null;}},
      rect:{left,top,width:100,height:50,bottom:top+50,right:left+100}};
  }
  const rail = target('home',0,0);
  const guide = target('guide',250,0);
  const lower = target('lower',290,90);
  const first = target('first',130,0);
  const menu = {contains:(el:unknown)=>el===rail.el};
  const hubScreen = {};
  const document = {activeElement:guide.el,getElementById:()=>menu,addEventListener(){}};
  const list = [rail,first,guide,lower];
  const ctx = {hubScreen,document,activeHubTab:'home',getFocusableRoot:()=>hubScreen,
    hubDynamicContent:{contains:(el:unknown)=>!menu.contains(el)},getVisibleFocusables:()=>list,
    ensureFocusVisibleInContainer(){}};
  const move = runInNewContext(js.slice(js.indexOf('var tvLastContentFocus'),js.indexOf('// ===',js.indexOf('function moveFocusDirection'))) +
    "\ntvLastContentFocus.home='guide'; moveFocusDirection;", ctx);
  move('right');
  expect(focused).toBe('guide');
  move('down');
  expect(focused).toBe('lower');
  document.activeElement=rail.el;
  move('right');
  expect(focused).toBe('guide');
  list.length=1;
  focused='home';
  move('right');
  expect(focused).toBe('home');
});
