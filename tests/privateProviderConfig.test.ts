import {afterEach,describe,expect,it,vi} from 'vitest';
import {getConfiguredSeedProviders,buildXtreamPlayerApiUrl} from '../server/config/defaultProviders.ts';

afterEach(()=>vi.unstubAllEnvs());

describe('Private provider configuration',()=>{
  const entry={id:'shark-pro',baseUrl:'https://media.example.com:8443',enabled:true,accounts:[{username:'sample user',password:'sample pass/+?'},{username:'other-user',password:'other-pass'}]};
  it('loads private defaults without modifying credentials or whitespace',()=>{
    vi.stubEnv('XTREAM_PROVIDERS_JSON',JSON.stringify([entry]));
    const [p]=getConfiguredSeedProviders();
    expect(p.id).toBe(entry.id);
    expect(p.accounts).toHaveLength(2);
    expect(p.accounts[0].username).toBe('sample user');
    const url=new URL(buildXtreamPlayerApiUrl(p.baseUrl,p.accounts[0],'get_live_categories'));
    expect(url.searchParams.get('username')).toBe('sample user');
    expect(url.searchParams.get('password')).toBe('sample pass/+?');
    expect(url.searchParams.get('action')).toBe('get_live_categories');
  });
  it('fails closed without emitting malformed private values',()=>{
    vi.stubEnv('XTREAM_PROVIDERS_JSON',JSON.stringify([{...entry,baseUrl:'https://media.example.com/?secret=fixture-secret'}]));
    expect(()=>getConfiguredSeedProviders()).toThrow('Invalid private provider configuration');
    vi.stubEnv('XTREAM_PROVIDERS_JSON','');
    vi.stubEnv('XTREAM_PRIVATE_CONFIG_REQUIRED','1');
    expect(()=>getConfiguredSeedProviders()).toThrow('Private provider configuration required');
  });
  it('rejects duplicate IDs, missing credentials and non-HTTP origins',()=>{
    for(const entries of [[entry,entry],[{...entry,accounts:[{username:'x',password:''}]}],[{...entry,baseUrl:'file:///etc/passwd'}]]){
      vi.stubEnv('XTREAM_PROVIDERS_JSON',JSON.stringify(entries));
      expect(()=>getConfiguredSeedProviders()).toThrow('Invalid private provider configuration');
    }
  });
  it('preserves explicit disabled account and provider state',()=>{
    vi.stubEnv('XTREAM_PROVIDERS_JSON',JSON.stringify([{...entry,enabled:false,accounts:[{...entry.accounts[0],active:false}]}]));
    const [p]=getConfiguredSeedProviders();
    expect(p.enabled).toBe(false);
    expect(p.accounts[0].active).toBe(false);
  });
});
