import type { ReactNode } from "react";
const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">{children}</svg>
);
export const Icon = {
  search: () => <I><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></I>,
  island: () => <I><path d="M2 12c1-4 4-3 5-6s5-2 6 0 5 1 5 4-3 5-7 5-9 1-9-3Z" /></I>,
  loop: () => <I><circle cx="10" cy="10" r="5.5" /><path d="M10 1v18M1 10h18" /></I>,
  minutes: () => <I><circle cx="10" cy="10" r="8" /><path d="M10 5.5V10l3 2" /></I>,
  depth: () => <I><path d="M1.5 6h17M4 10.5h12M7 15h6" /></I>,
  layers: () => <I><path d="m10 2.5 8 4.5-8 4.5L2 7ZM2.5 11.5 10 15.7l7.5-4.2" /></I>,
  sound: () => <I><path d="M3 8v4h3l4 3.5v-11L6 8ZM13 7.5c1.2 1.4 1.2 3.6 0 5M15.5 5c2.5 2.8 2.5 7.2 0 10" /></I>,
  mute: () => <I><path d="M3 8v4h3l4 3.5v-11L6 8ZM13.5 8l4 4M17.5 8l-4 4" /></I>,
  plus: () => <I><path d="M10 4v12M4 10h12" /></I>,
  minus: () => <I><path d="M4 10h12" /></I>,
  fit: () => <I><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></I>,
  today: () => <I><rect x="3" y="4" width="14" height="13" /><path d="M3 8h14M7 2v3M13 2v3" /></I>,
  plan: () => <I><circle cx="5" cy="15" r="2.2" /><circle cx="15" cy="5" r="2.2" /><path d="M7.5 15H13V7.5" /></I>,
  years: () => <I><path d="M2 10h16M5 7v6M10 5v10M15 7v6" /></I>,
  album: () => <I><path d="M3 3h14v14H3ZM3 10h14M10 3v14" /></I>,
  play: () => <I><path d="M10 2.5 12.3 7.5 17.7 8.1 13.7 11.8 14.8 17.2 10 14.5 5.2 17.2 6.3 11.8 2.3 8.1 7.7 7.5Z" /></I>,
  swap: () => <I><path d="M6 3v13M3 13l3 3 3-3M14 17V4M11 7l3-3 3 3" /></I>,
  arrow: () => <I><path d="M3 10h13M11 5l5 5-5 5" /></I>,
  close: () => <I><path d="m5 5 10 10M15 5 5 15" /></I>,
  chevron: () => <I><path d="m5 7.5 5 5 5-5" /></I>,
  check: () => <I><circle cx="10" cy="10" r="8" /><path d="m6.5 10.2 2.4 2.4 4.6-5" /></I>,
  alert: () => <I><path d="M10 2.5 18.5 17h-17ZM10 8v4M10 14.4v.1" /></I>,
  notice: () => <I><path d="M4 2.5h12v15H4ZM7 6.5h6M7 10h6M7 13.5h3" /></I>,
  pin: () => <I><path d="M10 18s6-5.5 6-10a6 6 0 0 0-12 0c0 4.5 6 10 6 10Z" /><circle cx="10" cy="8" r="2" /></I>,
  share: () => <I><path d="M10 12V2.5M6.5 5.5 10 2l3.5 3.5M4 9v8h12V9" /></I>,
};
export const Mark = () => (
  <svg viewBox="0 0 26 26" aria-hidden="true">
    <path fill="var(--mark)" d="M1 1h24v24H1z" />
    {[1, 7, 13, 19, 25].flatMap((p) => [[p, 1], [p, 25], [1, p], [25, p]]).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.7" fill="var(--paper)" />)}
    <circle cx="13" cy="13" r="5.2" fill="none" stroke="var(--on-mark)" strokeWidth="2.6" />
  </svg>
);
