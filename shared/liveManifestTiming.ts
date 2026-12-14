/** Keep the browser deadline outside the server's provider resolution window. */
export const liveBudgetsMs = { probe: 3800, automatic: 6500, manual: 7500 } as const;

export function manifestTimeoutMs(url: string, live: boolean, dvb: boolean) {
  if (!live) return 6500;
  if (/\/api\/providers\/live\//i.test(url)) {
    const manual = /[?&]manual=1(?:&|$)/.test(url);
    return (manual ? liveBudgetsMs.manual : liveBudgetsMs.automatic) + 1500;
  }
  return dvb ? 7500 : 4800;
}
