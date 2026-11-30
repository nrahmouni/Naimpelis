# RiffanTV v2 — Auditoría de Design Tokens

Generado: `2026-11-30T12:47:41.093Z`
Archivos escaneados (`src/**/*.{ts,tsx,css}` excluyendo sprites/iconos/assets/tokens.css): **509**

## Resumen de Métricas Actuales vs Target v2

| Métrica | Valor Medido | Target Final v2 |
|---|---|---|
| Colores hex distintos | **906** | `< 60` (solo gráficos justificados) |
| Ocurrencias totales de hex | **4276** | Minimizado vía tokens `@theme` |
| Archivos con hex literal | **239** | `< 15` |
| Ocurrencias `rounded-2xl` | **2** | `0` (migrar a `rounded-lg` = 20px / `rounded-md` = 12px) |
| Ocurrencias `rounded-3xl` | **1** | `0` (migrar a `rounded-xl` = 28px) |
| Ocurrencias `backdrop-blur*` | **16** | `<= 12` (máx. 4 superficies oficiales) |

## Top 40 Colores Hex por Frecuencia

| Hex Normalizado | Ocurrencias | Archivos |
|---|---:|---:|
| `#FFFFFF` | 269 | 43 |
| `#3B82F6` | 219 | 30 |
| `#60A5FA` | 136 | 22 |
| `#38BDF8` | 130 | 47 |
| `#9146FF` | 110 | 52 |
| `#FACC15` | 105 | 37 |
| `#8B5CF6` | 102 | 52 |
| `#22D3EE` | 87 | 23 |
| `#F43F5E` | 86 | 26 |
| `#2563EB` | 73 | 25 |
| `#0F172A` | 65 | 18 |
| `#F59E0B` | 62 | 28 |
| `#7C3AED` | 60 | 35 |
| `#E11D48` | 49 | 27 |
| `#10B981` | 48 | 29 |
| `#EF4444` | 46 | 22 |
| `#18181B` | 45 | 10 |
| `#F8FAFC` | 42 | 14 |
| `#22C55E` | 41 | 16 |
| `#FF5E1A` | 41 | 6 |
| `#00A9E0` | 39 | 6 |
| `#DC2626` | 39 | 16 |
| `#000000` | 36 | 19 |
| `#93C5FD` | 35 | 11 |
| `#0284C7` | 34 | 14 |
| `#06B6D4` | 33 | 22 |
| `#F97316` | 32 | 15 |
| `#0B0D14` | 32 | 3 |
| `#FB7185` | 30 | 14 |
| `#E2E8F0` | 29 | 16 |
| `#A855F7` | 29 | 15 |
| `#94A3B8` | 28 | 9 |
| `#0C0C0F` | 25 | 9 |
| `#D4FF00` | 24 | 3 |
| `#E9D5FF` | 23 | 13 |
| `#EC4899` | 22 | 14 |
| `#FDE047` | 21 | 9 |
| `#772CE8` | 20 | 15 |
| `#1E293B` | 20 | 11 |
| `#EB0400` | 19 | 11 |

## Frecuencias de Radios (`rounded-*`)

| Clase Tailwind | Ocurrencias | Archivos |
|---|---:|---:|
| `rounded-xl` | 1070 | 186 |
| `rounded-lg` | 926 | 185 |
| `rounded-full` | 727 | 158 |
| `rounded-[var` | 87 | 23 |
| `rounded` | 83 | 45 |
| `rounded-md` | 47 | 29 |
| `rounded-[24px` | 24 | 12 |
| `rounded-t` | 16 | 16 |
| `rounded-r` | 8 | 4 |
| `rounded-[2px` | 8 | 5 |
| `rounded-l` | 6 | 2 |
| `rounded-[2` | 5 | 1 |
| `rounded-b` | 4 | 3 |
| `rounded-[32px` | 3 | 3 |
| `rounded-[26` | 3 | 2 |
| `rounded-[36px` | 3 | 3 |
| `rounded-[1px` | 3 | 3 |
| `rounded-[28px` | 2 | 2 |
| `rounded-bl` | 2 | 2 |
| `rounded-br` | 2 | 2 |
| `rounded-2xl` | 2 | 2 |
| `rounded-sm` | 2 | 1 |
| `rounded-[28` | 1 | 1 |
| `rounded-[4px` | 1 | 1 |
| `rounded-xs` | 1 | 1 |

## Uso de Glassmorphism (`backdrop-blur*`)

| Clase | Ocurrencias | Archivos |
|---|---:|---:|
| `backdrop-blur-xl` | 8 | 1 |
| `backdrop-blur-md` | 4 | 1 |
| `backdrop-blur` | 3 | 1 |
| `backdrop-blur-sm` | 1 | 1 |

### Top Archivos con `backdrop-blur*`

| Archivo | Ocurrencias | Clases |
|---|---:|---|
| `src/components/reels/CineReelsWorldView.tsx` | 13 | `backdrop-blur-xl`, `backdrop-blur-md`, `backdrop-blur-sm` |
| `src/index.css` | 3 | `backdrop-blur` |

## Mapa Oficial de Migración Hex → Token (`Obsidian Cinematic`)

| Hex Actual | Token Semántico | Uso |
|---|---|---|
| `#000000` | `var(--bg-oled)` | Fondo OLED puro / etapa de reproductor |
| `#050507` | `var(--bg-obsidian)` | Canvas principal Obsidian (#08080C) |
| `#07080C` | `var(--bg-obsidian)` | Canvas principal Obsidian (#08080C) |
| `#07080D` | `var(--bg-obsidian)` | Canvas principal Obsidian (#08080C) |
| `#08080C` | `var(--bg-obsidian)` | Token oficial --bg-obsidian |
| `#0B0C11` | `var(--bg-surface)` | Superficie base (--bg-surface: #111118) |
| `#0D0D12` | `var(--bg-surface)` | Superficie base (--bg-surface: #111118) |
| `#111118` | `var(--bg-surface)` | Token oficial --bg-surface |
| `#12141C` | `var(--bg-elevated)` | Superficie elevada (--bg-elevated: #1A1A24) |
| `#18181B` | `var(--bg-elevated)` | Superficie elevada (--bg-elevated: #1A1A24) |
| `#1A1A24` | `var(--bg-elevated)` | Token oficial --bg-elevated |
| `#FFFFFF` | `var(--text-primary)` | Texto primario / superficie clara en modo daylight |
| `#F4F4F5` | `var(--text-primary)` | Token oficial --text-primary |
| `#F4F5F8` | `var(--text-primary)` | Token oficial --text-primary |
| `#A1A1AA` | `var(--text-secondary)` | Token oficial --text-secondary |
| `#71717A` | `var(--text-muted)` | Token oficial --text-muted |
| `#7C3AED` | `var(--brand-primary)` | Acento primario Electric Violet (#7C3AED) |
| `#9146FF` | `var(--brand-primary)` | Normalizar Twitch purple a --brand-primary |
| `#A78BFA` | `var(--brand-glow)` | Acento glow (#A78BFA) |
| `#38BDF8` | `var(--accent-cyan)` | Acento secundario Cyan (#38BDF8) |
| `#00F0FF` | `var(--accent-cyan)` | Normalizar neon cyan a --accent-cyan |
| `#EF4444` | `var(--semantic-live)` | Indicador LIVE / error semántico |
| `#FF3B30` | `var(--semantic-live)` | Normalizar LIVE rojo a --semantic-live |
| `#10B981` | `var(--semantic-win)` | Estado activo / live sports / éxito |
| `#F59E0B` | `var(--semantic-warn)` | Advertencias / highlights 4K |
