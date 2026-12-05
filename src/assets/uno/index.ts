function makeUnoSvg(color: string, label: string): string {
  const bg =
    color === 'red'
      ? '#EF4444'
      : color === 'blue'
      ? '#3B82F6'
      : color === 'yellow'
      ? '#EAB308'
      : color === 'green'
      ? '#10B981'
      : '#18181B';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 150" width="100" height="150"><rect width="100" height="150" rx="10" fill="${bg}" stroke="#ffffff" stroke-width="4"/><ellipse cx="50" cy="75" rx="35" ry="55" fill="#ffffff" fill-opacity="0.22" transform="rotate(-25 50 75)"/><text x="50" y="86" font-family="Arial,sans-serif" font-size="36" font-weight="900" fill="#ffffff" text-anchor="middle">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const UNO_CARD_BACK_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 150" width="100" height="150"><rect width="100" height="150" rx="10" fill="#18181B" stroke="#E4E4E7" stroke-width="4"/><text x="50" y="85" font-family="Arial,sans-serif" font-size="28" font-weight="900" fill="#EF4444" text-anchor="middle">UNO</text></svg>'
)}`;

export function getUnoCardSvgSrc(color: string, value: string): string {
  if (value === 'wild') return makeUnoSvg('dark', '★');
  if (value === 'wild4' || value === 'wild_draw4') return makeUnoSvg('dark', '+4');
  const labelMap: Record<string, string> = { skip: '⊘', reverse: '⇄', draw2: '+2' };
  const label = labelMap[value] || value;
  return makeUnoSvg(color, label);
}
