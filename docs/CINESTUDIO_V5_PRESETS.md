# CineStudio V5 — Catálogo de presets de contenido

> Fuente: `src/components/cinestudio/CineStudioProWorldView.tsx` (const `PRESETS`) y `shared/cineStudioViralStudio.ts` (`DEFAULT_CINESTUDIO_CONTENT_PLAN`). Plan por defecto: `partCount: 3`, `targetPartDurationSec: 55`, `viralClipCount: 3`, `viralClipDurationSec: 40`, `spoilerFree: true`, `editingProfileId: 'viral_fast'`, `endingMode: 'cliffhanger_cut'`, `includeHookB: true`, `hideMovieTitleInSeo: false`.
> Reglas de duración del motor V4 (`job.create`): parte 55–90 s, clip 40–90 s; al menos uno de `partCount`/`clipCount` > 0; si `mediaType === 'tv'` requieren `season` y `episode`.

## 1. Reglas de duración y contenido (maestro §3.1)

| Regla | Especificación |
|---|---|
| Parte (recap narrado) | 55–90 s (configurable por preset). Nunca menos de 55 s ni más de 90 s. |
| Clip viral 9:16 | 15–35 s objetivo (aceptable 12–45 s si la escena lo justifica). **Nota:** el schema V4 y los presets actuales exigen `clipDurationSec ≥ 40 s` — hueco vs el maestro. |
| Un hecho = una frase corta | 8–16 palabras, 2–4 s por frase, 1 idea por bloque. |
| Ritmo | Cortes 1,5–2,5 s por plano en zonas rápidas; nunca a mitad de palabra ni sobre plano negro. |
| Apertura | Primeros 2–3 s en la acción más fuerte; sin presentación ni "hoy te cuento". Bucle abierto con pago al final o cliffhanger. |
| Spoilers | `spoilerFree=true` por defecto: cada parte deja pregunta abierta; solo la última cierra. |
| Audio | Voz narración −14 LUFS; BGM −26 a −28 LUFS con ducking ×0,45 durante la voz; audio original de la película en clips (no se locuta encima). |
| Idioma | 100 % coherente con `preferLang` (guion, TTS, subtítulos, título y copy): `es`, `lat`, `en`, `vose`. |

## 2. Catálogo de presets (`PRESETS`)

| id | Label ES / EN | Partes × duración | Clips × duración | exportProfile | Qué produce |
|---|---|---|---|---|---|
| `express` | Express 1+1 | 1 × ≥55 s | 1 × ≥40 s | `viral_growth_55s` | 1 parte narrada + 1 clip viral. Entrega mínima para probar una fuente. |
| `pack_viral` | Pack Viral *(por defecto)* | 3 × ≥55 s | 3 × ≥40 s | `viral_growth_55s` | Recap completo en 3 partes + 3 clips virales. Equivale a `DEFAULT_CINESTUDIO_CONTENT_PLAN` (3×55s, 3×40s). |
| `clips_only` | Solo Clips | 0 | 3 × ≥40 s | `viral_growth_55s` | Solo los 3 mejores clips virales, sin guion narrado. |
| `recap_only` | Solo Resumen | 3 × ≥55 s | 0 | `viral_growth_55s` | 3 partes narradas, sin clips. |
| `recap_2_parts` | Resumen 2 Partes | 2 × ≥55 s | 0 | `viral_growth_55s` | Recap corto en 2 partes. |
| `recap_4_parts` | Resumen 4 Partes | 4 × ≥55 s | 0 | `viral_growth_55s` | Recap extendido en 4 partes. |
| `recap_5_parts` | Resumen 5×55s | 5 × ≥55 s | 0 | `viral_standard_75s` | Recap largo (5 partes). Badge "5×55s". |
| `pack_5_parts` | Pack 5 Partes | 5 × ≥55 s | 3 × ≥40 s | `viral_growth_55s` | Recap completo 5 partes + 3 clips. Badge "5+3". |
| `marathon_5x90` | Resumen 5×90s Pro | 5 × ≥90 s | 0 (clipDurationSec 60, inactivo) | `classic` | 5 partes largas. Badge "90s · RPM". Perfil clásico, sin gancho forzado. |
| `creator_90_pack` | Pack 90s + Clips | 3 × ≥90 s | 3 × ≥60 s | `classic` | 3 partes largas + 3 clips largos. Badge "Creator". |
| `clips_5` | 5 Clips | 0 | 5 × ≥40 s | `viral_growth_55s` | Top 5 clips virales. |
| `clips_mega_5` | Mega Clips 5×60s | 0 | 5 × ≥60 s | `viral_standard_75s` | 5 escenas virales largas. Badge "5 clips". |

### Música por preset
- `musicMood` enviado: `'auto'` si el preset incluye recap (`includeRecap`), `'none'` si es solo clips. `resolveMusicMood()` resuelve `auto` según `plotContext.genres` a `dark_thriller`, `emotional_drama` o `epic_tension`.
- Moods disponibles: `auto`, `dark_thriller`, `emotional_drama`, `epic_tension`, `none`.
- Música actual: `assets/music/*.mp3` de **28,03 s** con `-stream_loop -1` → bucle audible cada 28 s (defecto maestro §1.3 #10). V5 exige pistas ≥120 s o crossfade, fade-in 400 ms, fade-out 1,2 s.

### Idioma por preset
Los presets son idioma-agnóstico: el idioma se elige con `preferLang` (`es` / `lat` / `en` / `vose`) y se aplica a guion, TTS, subtítulos, título y copy. Orden de búsqueda de subtítulos (`pipeline.ts:172`): `en` → `[EN, ES, LAT]`; `lat` → `[LAT, ES, EN]`; `es`/`vose` → `[ES, LAT, EN]`.

## 3. Plantillas de guion (maestro §3)

### 3.1. Plantilla de recap (por beat)

Formato por línea: `[purpose]  [narración 8–16 palabras sin tecnicismos]  [ids de escena candidata]  [visualIntent]`

| purpose | Narración (ES) | ids escena | VisualIntent |
|---|---|---|---|
| hook | "Se despertó en un coche, sin saber el nombre de su propio hijo." | s12 | "despertar en el coche" |
| cause | "La policía le pidió un documento que jamás había visto." | s18 | "registro policial" |
| conflict | "Si recordaba un solo detalle, su familia pagaría las consecuencias." | s25 | "familia en el coche" |
| turn | "Pero el hombre que lo vigilaba no era policía." | s44 | "revelación en la puerta" |
| payoff | "Era su propio hermano, y la pregunta ya no era quién era él." | s61 | "giro en el espejo" |
| cliffhanger | "Lo que vio en la caja lo cambió todo. ¿Seguís?" | s72 | "caja que se abre" |

**LAT** (mismo propósito, narración neutral latinoamericana):
| purpose | Narración (LAT) | ids escena | VisualIntent |
|---|---|---|---|
| hook | "Despertó en un auto sin recordar el nombre de su propio hijo." | s12 | "despertar en el auto" |
| cause | "La policía le pidió un documento que nunca había visto." | s18 | "registro policial" |
| conflict | "Si recordaba un solo detalle, su familia pagaría las consecuencias." | s25 | "su familia en el auto" |
| turn | "Pero el hombre que lo vigilaba no era policía." | s44 | "revelación en la puerta" |
| payoff | "Era su propio hermano, y ya no importaba quién era él." | s61 | "giro en el espejo" |
| cliffhanger | "Lo que vio en la caja lo cambió todo. ¿Sigues?" | s72 | "caja que se abre" |

**EN**:
| purpose | Narración (EN) | ids escena | VisualIntent |
|---|---|---|---|
| hook | "He woke up in a car, not knowing his own son's name." | s12 | "waking up in the car" |
| cause | "The police asked him for a document he had never seen." | s18 | "police record" |
| conflict | "If he remembered a single detail, his family would pay the consequences." | s25 | "family in the car" |
| turn | "But the man watching him was not a police officer." | s44 | "revelation at the door" |
| payoff | "It was his own brother, and the question was no longer who he was." | s61 | "twist in the mirror" |
| cliffhanger | "What he saw in the box changed everything. Follow?" | s72 | "box that opens" |

Reglas de beat: propósito único, `visualIntent` conciso, `ids` de escena candidata de `memory.scenes`; última beat cierra solo si `spoilerFree=false`; pausas 180–250 ms al final de cada beat y 600–900 ms antes de micro-diálogo original.

### 3.2. Plantilla de clip viral 9:16

- Duración objetivo: **15–35 s** (aceptable 12–45 s si la escena lo justifica). *Nota V4: `clipDurationSec` mínimo 40 s.*
- Arranque: corte 0,3–1,0 s **antes** de la primera frase del golpe (sin intro, sin saludo).
- Estructura interna: golpe → escalada → remate dentro del mismo clip.
- Audio: original de la película normalizado a −14 LUFS, fade-in 80 ms, fade-out 150 ms. No se locuta encima.
- Encuadre por plano: `TRACK` si hay una cara dominante; `SPLIT` si hay dos hablantes (subtítulos en la costura); `GENERAL` (fondo borroso + 16:9 centrado al 100 %) si el plano es demasiado ancho.
- Subtítulos: transcripción real del audio original, karaoke 2–4 palabras, zona segura `y ≈ 65–78 %`.
- Hook overlay en los 3 primeros segundos: texto corto, ≥ 54 px, animación `\t(\fscx100\fscy100\fscx112\fscy112)` 0–0,25 s, permanencia 2,5–3 s.
