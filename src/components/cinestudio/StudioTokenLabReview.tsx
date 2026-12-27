import React, { useEffect, useRef, useState } from 'react';
import { buildAuthHeaders } from '../../firebase';
import { useCineStudioLang } from './cineStudioLangContext';

type Rating = { id: string; level: string; confidence: number | null };
type Review = { script: string; ratings?: Rating[]; error?: string };

export function StudioTokenLabReview({ script }: { script: string }) {
  const { t } = useCineStudioLang();
  const labels: Record<string, string> = {
    hook: t('Fuerza del gancho', 'Hook strength'),
    clarity: t('Claridad', 'Clarity'),
    spoilers: t('Riesgo de spoilers', 'Spoiler risk'),
  };
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Review | null>(null);
  useEffect(() => () => request.current?.abort(), [script]);

  const review = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch('/api/cinestudio/ai/tokenlab-review', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ script }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.review)) {
        throw new Error(data.error || t('No se pudo completar la revisión.', 'Could not complete the review.'));
      }
      if (!controller.signal.aborted) setResult({ script, ratings: data.review });
    } catch (error) {
      if (!controller.signal.aborted) {
        setResult({
          script,
          error:
            error instanceof Error && !(error instanceof TypeError)
              ? error.message
              : t('La conexión se interrumpió durante la revisión.', 'Connection was interrupted during review.'),
        });
      }
    } finally {
      request.current = null;
      setBusy(false);
    }
  };

  const current = result?.script === script ? result : null;
  return (
    <div className="space-y-2">
      <button type="button" className="cs-btn cs-btn-sm" disabled={busy} onClick={() => void review()}>
        {busy ? t('Revisando con AMD…', 'Reviewing with AMD…') : t('Revisar guion con AMD', 'Review script with AMD')}
      </button>
      {current?.error && <p role="status" className="text-sm text-rose-400">{current.error}</p>}
      {current?.ratings && (
        <div role="status" className="space-y-2 text-sm text-zinc-300">
          <dl className="space-y-1">
            {current.ratings.map(rating => (
              <div key={rating.id} className="flex flex-wrap justify-between gap-2">
                <dt>{labels[rating.id]}</dt>
                <dd>
                  {rating.level}
                  {rating.confidence !== null
                    ? ' · ' + Math.round(rating.confidence * 100) + t('% confianza', '% confidence')
                    : ''}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-zinc-400">
            {t('Estimación basada en un extracto del guion.', 'Estimate based on an excerpt of the script.')}
          </p>
        </div>
      )}
    </div>
  );
}
