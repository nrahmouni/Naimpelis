import type { AppLanguage } from '../../types';
import type { AiChatLiveStatus } from '../../../shared/aichat';
import { pickLang } from '../../utils/i18n';

type Copy = { es: string; ca: string; en: string };
const c = (es: string, ca: string, en: string): Copy => ({ es, ca, en });

const statuses: Record<AiChatLiveStatus, Copy> = {
  online: c('Disponible', 'Disponible', 'Available'),
  idle: c('En espera', 'En espera', 'Idle'),
  stopped: c('Apagado', 'Apagat', 'Stopped'),
  queued: c('En cola', 'En cua', 'Queued'),
  starting: c('Iniciando…', 'Iniciant…', 'Starting…'),
  degraded: c('Con incidencias', 'Amb incidències', 'Degraded'),
  offline: c('Desconectado', 'Desconnectat', 'Offline'),
  error: c('Error', 'Error', 'Error'),
  unconfigured: c('Sin configurar', 'Sense configurar', 'Not configured'),
  unknown: c('Sin comprobar', 'Sense comprovar', 'Not checked'),
};

export function statusLabel(lang: AppLanguage, live: AiChatLiveStatus | undefined): string {
  return pickLang(lang, statuses[live || 'unknown'] || statuses.unknown);
}

const labels: Record<string, Copy> = {
  'Kaggle TPU Bridge': c('TPU de Kaggle', 'TPU de Kaggle', 'Kaggle TPU'),
  'OpenRouter Free': c('OpenRouter gratuito', 'OpenRouter gratuït', 'OpenRouter Free'),
  'Kilo Free': c('Kilo gratuito', 'Kilo gratuït', 'Kilo Free'),
  'OVHcloud Anonymous': c('OVHcloud anónimo', 'OVHcloud anònim', 'OVHcloud Anonymous'),
  Vision: c('Visión', 'Visió', 'Vision'),
  'Image Gen': c('Generación de imágenes', 'Generació d’imatges', 'Image generation'),
  'Ultra-Fast': c('Ultrarrápido', 'Ultraràpid', 'Ultra-Fast'),
  'Free daily': c('Gratis cada día', 'Gratis cada dia', 'Free daily'),
  'AMD Free': c('AMD gratuito', 'AMD gratuït', 'AMD Free'),
  Free: c('Gratis', 'Gratis', 'Free'),
  ':free': c('Gratis', 'Gratis', 'Free'),
  'No card': c('Sin tarjeta', 'Sense targeta', 'No card'),
  Anonymous: c('Anónimo', 'Anònim', 'Anonymous'),
  Web: c('Web', 'Web', 'Web'),
};

export function catalogLabel(lang: AppLanguage, value: string): string {
  return labels[value] ? pickLang(lang, labels[value]) : value;
}

const messages: Copy[] = [
  c('No se pudieron cargar los modelos', 'No s’han pogut carregar els models', 'Could not load the models'),
  c('Pendiente de comprobar', 'Pendent de comprovar', 'Pending check'),
  c('Sin configurar', 'Sense configurar', 'Not configured'),
  c('Configurado', 'Configurat', 'Configured'),
  c('Disponible', 'Disponible', 'Available'),
  c('Online', 'En línia', 'Online'),
  c('Clave rechazada', 'Clau rebutjada', 'Key rejected'),
  c('Requiere pago — omitido', 'Requereix pagament — omès', 'Payment required — skipped'),
  c('Sin respuesta', 'Sense resposta', 'No response'),
  c('TPU lista', 'TPU preparada', 'TPU ready'),
  c('En espera · Encender', 'En espera · Encendre', 'Idle · Turn on'),
  c('En cola / iniciando (6–22 min)', 'En cua / iniciant (6–22 min)', 'Queued / starting (6–22 min)'),
  c('Bridge no alcanzable', 'No es pot connectar amb Kaggle', 'Kaggle bridge unreachable'),
  c('Error del bridge Kaggle', 'Error de connexió amb Kaggle', 'Kaggle bridge error'),
  c('Estado desconocido', 'Estat desconegut', 'Unknown status'),
  c('Kaggle TPU Bridge no está configurado.', 'La TPU de Kaggle no està configurada.', 'Kaggle TPU is not configured.'),
  c('El archivo no parece una imagen. Prueba JPG, PNG, WEBP, GIF o HEIC.', 'El fitxer no sembla una imatge. Prova JPG, PNG, WEBP, GIF o HEIC.', 'This file doesn’t look like an image. Try JPG, PNG, WEBP, GIF or HEIC.'),
  c('No se pudo leer la imagen. En Android, prueba a guardarla como JPG e inténtalo de nuevo.', 'No s’ha pogut llegir la imatge. A Android, prova de desar-la com a JPG i torna-ho a intentar.', 'Could not read the image. On Android, try saving it as JPG and try again.'),
  c('La imagen no tiene un tamaño válido.', 'La imatge no té una mida vàlida.', 'The image has an invalid size.'),
  c('Este navegador no puede comprimir la imagen.', 'Aquest navegador no pot comprimir la imatge.', 'This browser cannot compress the image.'),
  c('No se pudo comprimir la imagen.', 'No s’ha pogut comprimir la imatge.', 'Could not compress the image.'),
  c('AICHAT está reservado a las cuentas propietarias.', 'AICHAT està reservat als comptes propietaris.', 'AICHAT is only available to owner accounts.'),
  c('El stream se interrumpió.', 'La resposta s’ha interromput.', 'The response was interrupted.'),
  c('Acción Kaggle no válida.', 'Acció de Kaggle no vàlida.', 'Invalid Kaggle action.'),
  c('Envía al menos un mensaje de usuario.', 'Envia almenys un missatge.', 'Send at least one message.'),
  c('La imagen debe ser un data URL JPEG, PNG, WEBP, GIF, BMP o AVIF.', 'La imatge ha de ser JPEG, PNG, WEBP, GIF, BMP o AVIF.', 'The image must be a JPEG, PNG, WEBP, GIF, BMP or AVIF data URL.'),
  c('Usa el modo Auto o elige un proveedor concreto.', 'Fes servir el mode Auto o tria un proveïdor concret.', 'Use Auto mode or choose a specific provider.'),
  c('Proveedor no válido.', 'Proveïdor no vàlid.', 'Invalid provider.'),
  c('Modelo o proveedor no disponible.', 'Model o proveïdor no disponible.', 'Model or provider unavailable.'),
  c('El proveedor no abrió el stream.', 'El proveïdor no ha iniciat la resposta.', 'The provider did not start the response.'),
  c('No hay ningún proveedor de IA 100% gratuito configurado y disponible.', 'No hi ha cap proveïdor d’IA 100% gratuït configurat i disponible.', 'No 100% free AI provider is configured and available.'),
  c('No hay ningún proveedor de IA 100% gratuito configurado.', 'No hi ha cap proveïdor d’IA 100% gratuït configurat.', 'No 100% free AI provider is configured.'),
  c('Auto agotó el tiempo máximo de 75s sin un modelo gratuito disponible.', 'Auto ha esgotat el temps màxim de 75 s sense cap model gratuït disponible.', 'Auto timed out after 75 seconds without an available free model.'),
  c('El modo Arena necesita 2 o 3 modelos gratuitos.', 'El mode Comparar necessita 2 o 3 models gratuïts.', 'Compare mode needs 2 or 3 free models.'),
  c('Ningún proveedor gratuito de Auto pudo responder.', 'Cap proveïdor gratuït d’Auto ha pogut respondre.', 'No free Auto provider could respond.'),
  c('No se pudo abrir el stream de AICHAT.', 'No s’ha pogut iniciar la resposta d’AICHAT.', 'Could not start the AICHAT response.'),
  c('No se pudo completar la solicitud de AICHAT.', 'No s’ha pogut completar la sol·licitud d’AICHAT.', 'Could not complete the AICHAT request.'),
  c('Describe la imagen que quieres generar.', 'Descriu la imatge que vols generar.', 'Describe the image you want to generate.'),
  c('No se pudo generar la imagen.', 'No s’ha pogut generar la imatge.', 'Could not generate the image.'),
  c('Failed to fetch', 'Error de xarxa', 'Network error'),
  c('Load failed', 'Error de xarxa', 'Network error'),
  c('This operation was aborted', 'La solicitud tardó demasiado y fue cancelada.', 'The request timed out and was aborted.'),
  c('La TPU de Kaggle está apagada. Enciéndela en Ajustes → TPU de Kaggle o elige otro modelo.', 'La TPU de Kaggle està apagada. Encén-la a Ajustos → TPU de Kaggle o tria un altre model.', 'Kaggle TPU is turned off. Turn it on in Settings → Kaggle TPU or choose another model.'),
  c('El archivo .zip supera el límite de 25 MB.', 'El fitxer .zip supera el límit de 25 MB.', 'The .zip file exceeds the 25 MB limit.'),
  c('El .zip no contiene archivos de texto legibles (.md, .json, .srt, .txt, código).', 'El .zip no conté fitxers de text llegibles (.md, .json, .srt, .txt, codi).', 'The .zip contains no readable text files (.md, .json, .srt, .txt, code).'),
];

const patterns: Array<[RegExp, (m: RegExpMatchArray) => Copy]> = [
  [/^La TPU está ejecutando (.+)\. Confirma para reiniciar con (.+)\.$/, m => c(m[0], `La TPU està executant ${m[1]}. Confirma per reiniciar amb ${m[2]}.`, `The TPU is running ${m[1]}. Confirm to restart with ${m[2]}.`)],
  [/^El proveedor (.+) no está configurado en el servidor\.$/, m => c(m[0], `El proveïdor ${m[1]} no està configurat al servidor.`, `Provider ${m[1]} is not configured on the server.`)],
  [/^El modelo (.+) no está disponible o está desactivado\.$/, m => c(m[0], `El model ${m[1]} no està disponible o està desactivat.`, `Model ${m[1]} is unavailable or disabled.`)],
  [/^El bridge Kaggle rechazó (start|stop)(.*)$/, m => c(m[0], `Kaggle ha rebutjat la sol·licitud${m[2]}`, `Kaggle rejected the request${m[2]}`)],
  [/^El bridge Kaggle no aceptó (start|stop)(.*)$/, m => c(m[0], `Kaggle no ha acceptat la sol·licitud${m[2]}`, `Kaggle did not accept the request${m[2]}`)],
  [/^Bridge HTTP (\d+)$/, m => c(m[0], `Connexió amb Kaggle: HTTP ${m[1]}`, `Kaggle connection: HTTP ${m[1]}`)],
  [/^Health HTTP (\d+)$/, m => c(m[0], `Comprovació d’estat: HTTP ${m[1]}`, `Health check: HTTP ${m[1]}`)],
  [/^(.+?) tardó demasiado en responder; prueba Auto o activa streaming$/, m => c(m[0], `${m[1]} ha trigat massa a respondre; prova Auto.`, `${m[1]} took too long to respond; try Auto.`)],
  [/^(.+?) devolvió JSON inválido\.$/, m => c(m[0], `${m[1]} ha retornat un JSON no vàlid.`, `${m[1]} returned invalid JSON.`)],
  [/^(.+?) no pudo leer la respuesta\.$/, m => c(m[0], `${m[1]} no ha pogut llegir la resposta.`, `${m[1]} could not read the response.`)],
  [/^(.+?) no respondió\.$/, m => c(m[0], `${m[1]} no ha respost.`, `${m[1]} did not respond.`)],
  [/^(.+?) no pudo responder\.$/, m => c(m[0], `${m[1]} no ha pogut respondre.`, `${m[1]} could not respond.`)],
  [/^(.+?) respondió (\d+)(.*)$/s, m => c(m[0], `${m[1]} ha respost ${m[2]}${m[3]}`, `${m[1]} responded ${m[2]}${m[3]}`)],
  [/^(.+?) agotó los tokens de razonamiento sin texto visible\..*$/, m => c(m[0], `${m[1]} ha esgotat els tokens de raonament sense text visible. Prova Auto o el raonament profund.`, `${m[1]} used up its reasoning tokens without visible text. Try Auto or deep reasoning.`)],
  [/^(.+?) devolvió una respuesta vacía\.$/, m => c(m[0], `${m[1]} ha retornat una resposta buida.`, `${m[1]} returned an empty response.`)],
  [/^(.+?) no admite visión con el modelo seleccionado\..*$/, m => c(m[0], `${m[1]} no admet imatges amb el model seleccionat. Prova Auto.`, `${m[1]} does not support images with the selected model. Try Auto.`)],
  [/^(.+?) cortó el stream: (.*)$/s, m => c(m[0], `${m[1]} ha tallat la resposta: ${m[2]}`, `${m[1]} interrupted the response: ${m[2]}`)],
  [/^(.+?) abrió el stream sin texto visible\.$/, m => c(m[0], `${m[1]} ha iniciat la resposta sense text visible.`, `${m[1]} started a response without visible text.`)],
  [/^(.+?) no pudo iniciar el stream\.$/, m => c(m[0], `${m[1]} no ha pogut iniciar la resposta.`, `${m[1]} could not start the response.`)],
  [/^(.+?) no está configurado para generar imágenes\.$/, m => c(m[0], `${m[1]} no està configurat per generar imatges.`, `${m[1]} is not configured for image generation.`)],
  [/^(.+?) no devolvió una imagen válida\.$/, m => c(m[0], `${m[1]} no ha retornat una imatge vàlida.`, `${m[1]} did not return a valid image.`)],
];

export function localizeAiChatMessage(lang: AppLanguage, message: string): string {
  const exact = messages.find(item => item.es === message);
  if (exact) {
    if (message === 'Failed to fetch' || message === 'Load failed') {
      return pickLang(lang, c('Error de red', 'Error de xarxa', 'Network error'));
    }
    if (message === 'This operation was aborted') {
      return pickLang(lang, c('La solicitud tardó demasiado y se canceló. Reintenta o usa Auto.', 'La sol·licitud ha trigat massa i s’ha cancel·lat. Torna-ho a provar o usa Auto.', 'The request timed out and was aborted. Try again or use Auto.'));
    }
    if (message === 'Online') return pickLang(lang, c('En línea', 'En línia', 'Online'));
    return pickLang(lang, exact);
  }
  for (const [pattern, translate] of patterns) {
    const match = message.match(pattern);
    if (match) return pickLang(lang, translate(match));
  }
  return message;
}
