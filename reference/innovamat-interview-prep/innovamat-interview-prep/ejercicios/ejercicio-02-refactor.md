# Ejercicio 2 — Refactorizar el monstruo

**Archivo:** `codebase/src/components/HugeDashboard.tsx`

## Enunciado
> "Este componente creció sin control. Refactorízalo aplicando buenas prácticas."

## Qué evalúan
- Separación de responsabilidades (SOLID-S)
- Reglas de negocio extraídas a funciones PURAS (fáciles de testear)
- Custom hook `useStudentDashboard` con la lógica de estado
- El `useEffect` de insignias es frágil (depende de `badges`): rediseñarlo
- Subcomponentes: `ProfileForm`, `Stats`, `BadgeList`, `ActivityButtons`

## Rúbrica
| Nivel | Qué ves |
|-------|---------|
| Junior | Solo divide en componentes visuales |
| Mid | Saca lógica a custom hook |
| Senior | Funciones puras testeables + hook tipado + sin efectos redundantes |

## Pistas
- `pointsFor(difficulty)` debe ser una función pura exportable
- Las insignias pueden calcularse DERIVADAS de `points` (sin efecto)
- `avg` ya es derivado: no lo guardes en estado
