/**
 * Calendar Export Helper (Google Calendar & RFC 5545 iCal / .ics)
 * Enables 1-click event addition for live football matches and premieres.
 */

export interface CalendarEventPayload {
  title: string;
  description?: string;
  location?: string;
  url?: string;
  startTimeIso: string;
  durationMinutes?: number;
}

export function buildGoogleCalendarUrl(event: CalendarEventPayload): string {
  const start = new Date(event.startTimeIso);
  const durationMs = (event.durationMinutes ?? 105) * 60 * 1000;
  const end = new Date(start.getTime() + durationMs);

  const formatGCal = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${formatGCal(start)}/${formatGCal(end)}`,
    details: `${event.description || ''}\n\nVer directo en: ${event.url || 'https://riffantv.com'}`,
    location: event.location || 'RiffanTV Estadio Virtual',
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function generateIcsBlob(event: CalendarEventPayload): Blob {
  const start = new Date(event.startTimeIso);
  const durationMs = (event.durationMinutes ?? 105) * 60 * 1000;
  const end = new Date(start.getTime() + durationMs);

  const formatIcs = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const uid = `riffan-${Date.now()}-${Math.random().toString(36).substring(2, 9)}@riffantv.com`;
  const now = formatIcs(new Date());

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RiffanTV//Sports and Cinema Calendar//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${now}`,
    `DTSTART:${formatIcs(start)}`,
    `DTEND:${formatIcs(end)}`,
    `SUMMARY:${event.title.replace(/[,;]/g, ' ')}`,
    `DESCRIPTION:${(event.description || '').replace(/\n/g, '\\n')}\\nEnlace: ${event.url || 'https://riffantv.com'}`,
    `LOCATION:${(event.location || 'RiffanTV').replace(/[,;]/g, ' ')}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Recordatorio de inicio en RiffanTV (15 min)',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
}

export function downloadIcsFile(event: CalendarEventPayload, fileName?: string): void {
  const blob = generateIcsBlob(event);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || `${event.title.replace(/[^a-zA-Z0-9]/g, '_')}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
