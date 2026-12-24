const paths = {
  overview: 'M3 5a2 2 0 0 1 2-2h4a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M14 4a1 1 0 0 1 1-1h4a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1z M3 15a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2z M14 15a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v4a2 2 0 0 1-2 2h-4a1 1 0 0 1-1-1z',
  zalo: 'M5 18a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-8l-6 4z M7 9h10 M7 13h6',
  sales: 'M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8 M9.5 21v-6h5v6 M2 9l2.5-6h15L22 9a3.35 3.35 0 0 1-6.67 0 3.35 3.35 0 0 1-6.66 0A3.35 3.35 0 0 1 2 9Z',
  purchases: 'M2 3h2.5L7 15h11.5l3-9H5.2 M10 20a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 1 1 2.5 0 M19 20a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 1 1 2.5 0',
  finance: 'M20 12V8a1 1 0 0 0-1-1H5a2 2 0 0 1 0-4h12v4 M3 5v14a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3 M21 12h-4a2.5 2.5 0 0 0 0 5h4z',
  settings: 'M10 2h4l.7 2.5 2 1.2 2.6-.6 2 3.5-1.8 2v2.8l1.8 2-2 3.5-2.6-.6-2 1.2L14 22h-4l-.7-2.5-2-1.2-2.6.6-2-3.5 1.8-2v-2.8l-1.8-2 2-3.5 2.6.6 2-1.2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  sidebar: 'M5 3.5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z M9 4v16',
  plus: 'M5 12h14M12 5v14',
  income: 'M3 17l6-6 4 4 8-9m-7 0h7v7',
  expense: 'M3 7l6 6 4-4 8 9m-7 0h7v-7',
  package: 'M3 7 12 2l9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  building: 'M2 21h20M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17 M16 9h4v12M9 7h3m-3 4h3m-3 4h3',
  line: 'M3 3v18h18M7 15l4-5 4 3 6-7',
  bars: 'M3 3v18h18M8 16v-5m5 5V4m5 12V8',
};

export type IconName = keyof typeof paths;

export function OutlineIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
