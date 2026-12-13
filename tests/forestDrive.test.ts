import {describe,it,expect} from 'vitest';
import {initialDrive,stepDrive,CHECKPOINTS,WORLD_LIMIT} from '../src/components/games/racing/forestDriveEngine';
const idle={gas:false,brake:false,left:false,right:false,drift:false};
describe('Forest Drive',()=>{
it('accelerates, steers, brakes and remains inside the world',()=>{let s=initialDrive();for(let i=0;i<120;i++)s=stepDrive(s,{...idle,gas:true},.05);expect(s.speed).toBeGreaterThan(0);expect(Math.abs(s.z)).toBeLessThanOrEqual(WORLD_LIMIT);const turned=stepDrive(s,{...idle,left:true},.05);expect(turned.yaw).not.toBe(s.yaw);expect(stepDrive(s,{...idle,brake:true},.05).speed).toBeLessThan(s.speed);});
it('counts ordered checkpoints and completed routes',()=>{let s=initialDrive();for(const [x,z] of CHECKPOINTS)s=stepDrive({...s,x,z},idle,0);expect(s.laps).toBe(1);expect(s.checkpoint).toBe(0);});
});
