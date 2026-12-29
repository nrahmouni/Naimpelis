import { ColabReturn } from './ColabReturn';
import { ChevronDown } from 'lucide-react';

const notebook =
  'https://colab.research.google.com/github/nrahmouni/Naimpelis/blob/main/public/colab/RiffanTV-Whisper.ipynb';

export function ColabSubtitles({
  isEn,
  onImport,
  movie,
  apply,
  generate,
  hasTrack,
}: {
  isEn: boolean;
  onImport: () => void;
  hasTrack?: boolean;
  generate?: (srt: string, cuts: number[], keepTrack: boolean) => Promise<void>;
  movie?: string;
  apply?: (files: File[]) => Promise<void>;
}) {
  const t = (es: string, en: string) => (isEn ? en : es);
  return (
    <details className="cs-disclosure">
      <summary>
        {t('Crear subtítulos con Google Colab', 'Create subtitles with Google Colab')}{' '}
        <ChevronDown className="cs-disclosure-icon w-4 h-4" />
      </summary>
      <div className="space-y-3 px-3 pb-3 text-sm">
        <a className="cs-btn cs-btn-sm" href={notebook} target="_blank" rel="noreferrer">
          {t('Abrir Whisper en Colab', 'Open Whisper in Colab')}
        </a>
        <p>
          {t(
            'Usa CPU o una GPU gratuita disponible. Indica el inicio del fragmento en segundos y ejecuta todas las celdas.',
            'Use CPU or an available free GPU. Enter the clip start in seconds and run all cells.',
          )}
        </p>
        <p>
          {t(
            'Sube a Google solo audio o clips MP4/WebM autorizados de hasta 50 MiB y 30 minutos. Repite por fragmento y selecciona los SRT juntos para ordenarlos por tiempo.',
            'Upload only authorized audio or MP4/WebM clips to Google, up to 50 MiB and 30 minutes each. Repeat for each clip and select the SRT files together to sort by time.',
          )}
        </p>
        <button type="button" className="cs-btn cs-btn-sm" onClick={onImport}>
          {t('Importar SRT de Colab', 'Import Colab SRT')}
        </button>
        <p className="cs-muted">
          {t(
            'Reemplaza los subtítulos de la selección actual.',
            'Replaces subtitles for the current selection.',
          )}
        </p>
        {movie && apply && (
          <ColabReturn
            key={movie}
            hasTrack={hasTrack}
            generate={generate}
            movie={movie}
            isEn={isEn}
            apply={apply}
          />
        )}
        <a className="underline" href="/colab/RiffanTV-Whisper.ipynb" download>
          {t('Descargar el cuaderno para subirlo manualmente', 'Download the notebook for manual upload')}
        </a>
      </div>
    </details>
  );
}
