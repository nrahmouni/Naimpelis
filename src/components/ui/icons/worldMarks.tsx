import React from 'react';
type Props = {className?:string};
const frame = (props:Props, children:React.ReactNode) => <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
export const HomeMark = (p:Props) => frame(p,<><path d="M3 10.5 12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 19.5z"/><path d="M9 21v-7h6v7"/></>);
export const TvMark = (p:Props) => frame(p,<><rect x="3" y="6" width="18" height="13" rx="3"/><path d="m8 2 4 4 4-4M9 22h6m-2-12 4 2.5-4 2.5z"/></>);
export const FootballMark = (p:Props) => frame(p,<><circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-1.5 5h-5L8 11zM12 8V3m4 8 4.5-2m-6 7 3 4m-8-4-3 4M8 11 3.5 9"/></>);
export const CinemaMark = (p:Props) => frame(p,<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4m-11-6 4 3-4 3z"/></>);
export const MusicMark = (p:Props) => frame(p,<><path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17" rx="3" ry="3"/><ellipse cx="17" cy="15" rx="3" ry="3"/></>);
export const GamesMark = (p:Props) => frame(p,<><path d="M8 6h8c3 0 4 2 5 5l1 5c.5 3-2 4-4 2l-3-3H9l-3 3c-2 2-4.5 1-4-2l1-5c1-3 2-5 5-5Z"/><path d="M7 9v6m-3-3h6m6-2h.1m3 3h.1"/></>);
