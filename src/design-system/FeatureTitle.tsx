import React, { useState } from 'react';

// Only use artwork supplied on the current item. Ordinary catalog rows
// have no title artwork and should render their text immediately.
export function FeatureTitle({ item }: { item: { title: string; logoUrl?: string } }) {
  const [failed, setFailed] = useState('');
  const { logoUrl } = item;
  if (!logoUrl || logoUrl === failed) return <>{item.title}</>;
  return <img className="rtv-title-art" src={logoUrl} alt={item.title}
    referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(logoUrl)} />;
}
