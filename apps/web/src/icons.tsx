const PATHS = {
  star: "M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z",
  close: "M4.5 4.5l7 7m0-7l-7 7",
  down: "M4.5 6.5L8 10l3.5-3.5",
  link: "M6.8 9.2a2.5 2.5 0 003.6 0l2.3-2.3a2.5 2.5 0 00-3.6-3.6l-.8.8m.9 2.7a2.5 2.5 0 00-3.6 0L3.3 9.1a2.5 2.5 0 003.6 3.6l.8-.8",
  save: "M8 2.5V10M5 7.2l3 3 3-3M2.8 13.2h10.4",
  out: "M5 11l6-6M6 5h5v5",
  table: "M2.5 3h11v10h-11zM2.5 6.5h11M6.5 6.5V13",
  calendar: "M2.5 3.5h11v10h-11zM2.5 6.7h11M5.5 2v3m5-3v3",
  warning: "M8 2.2l6.2 11H1.8zM8 6.5v3m0 1.8v.1",
  check: "M3.2 8.4l3.2 3.2 6.4-7",
  reset: "M3 3.2v3.3h3.3M3.3 6.4A5.2 5.2 0 113 9.5",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function ThemeIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5.7" />
      <path d="M8 2.3v11.4a5.7 5.7 0 000-11.4z" fill="currentColor" />
    </svg>
  );
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="2.4" cy="13" r="1.4" />
      <circle cx="6.6" cy="9.6" r="2" />
      <circle cx="12" cy="4" r="3" />
    </svg>
  );
}
