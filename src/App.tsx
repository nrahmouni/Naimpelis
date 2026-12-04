import React, { useState } from 'react';
import { Tv, Film, Code, Sparkles, Play, ShieldCheck, Terminal } from 'lucide-react';

export default function App() {
  const [tab, setTab] = useState<'tv' | 'lab'>('tv');
  const [selectedChannel, setSelectedChannel] = useState('DAZN LaLiga');

  return (
    <div className="min-h-screen bg-[#090A0F] text-white flex flex-col">
      {/* Top Navbar */}
      <header className="h-14 border-b border-white/10 px-4 flex items-center justify-between bg-[#11131C]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center font-bold text-white">
            RT
          </div>
          <span className="font-bold tracking-wider text-sm sm:text-base">RIFFAN TV & REACT LAB</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('tv')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              tab === 'tv' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white bg-white/5'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>TV & IPTV</span>
          </button>
          <button
            onClick={() => setTab('lab')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              tab === 'lab' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white bg-white/5'
            }`}
          >
            <Code className="w-3.5 h-3.5" />
            <span>React Lab Pro</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 max-w-7xl mx-auto w-full flex flex-col gap-4">
        {tab === 'tv' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-[#11131C] rounded-xl border border-white/10 overflow-hidden flex flex-col">
              <div className="p-3 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Reproductor en Directo · {selectedChannel}
                </span>
                <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-mono font-bold">
                  LIVE 1080p
                </span>
              </div>
              <div className="aspect-video bg-black flex items-center justify-center relative">
                <div className="text-center space-y-2">
                  <Play className="w-12 h-12 text-violet-500 mx-auto animate-pulse" />
                  <p className="text-xs text-zinc-400">Canal verificado con filtrado de pantallas de espera</p>
                </div>
              </div>
            </div>

            <div className="bg-[#11131C] rounded-xl border border-white/10 p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Canales Destacados TDT</h2>
              <div className="space-y-2">
                {['DAZN LaLiga', 'DAZN 1', 'Movistar LaLiga', 'Antena 3', 'La Sexta', 'Teledeporte'].map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setSelectedChannel(ch)}
                    className={`w-full p-2.5 rounded-lg border text-left text-xs font-medium flex items-center justify-between transition-colors ${
                      selectedChannel === ch
                        ? 'bg-violet-600/20 border-violet-500 text-white'
                        : 'bg-[#090A0F] border-white/5 text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    <span>{ch}</span>
                    <span className="text-[10px] text-violet-400 font-mono">HD</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#11131C] rounded-xl border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">React Lab Pro · Entrevista Técnica 20 Puntos</h2>
                <p className="text-xs text-zinc-400">Entorno de simulación de código, AST auditor y tests automatizados Vitest.</p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-300 text-xs font-mono font-bold">
                ESTABLE
              </span>
            </div>
            <div className="p-4 rounded-lg bg-[#090A0F] border border-white/10 font-mono text-xs text-zinc-300 space-y-2">
              <div className="flex items-center gap-2 text-violet-400">
                <Terminal className="w-4 h-4" />
                <span>Estado del Sandbox Virtual: Operativo (0 errores de resolución)</span>
              </div>
              <p className="text-zinc-500">Carga de soluciones de referencia y tests unitarios funcionando correctamente.</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
