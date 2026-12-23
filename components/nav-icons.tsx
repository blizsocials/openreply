/** Small line icons for the app navigation (stroke uses currentColor). */
const paths: Record<string, string> = {
  results: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  reports: "M12 3v12M7 10l5 5 5-5M4 21h16",
  schedule: "M3 9h18M8 3v4M16 3v4M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  inbox: "M21 12h-6l-2 3h-2l-2-3H3M5.5 5h13L21 12v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z",
  automations: "M13 2L4 14h7l-1 8 9-12h-7z",
  contacts: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.15a3.5 3.5 0 0 1 0 6.7",
  email: "M4 6h16v12H4zM4 7l8 6 8-6",
  whatsapp: "M4 20l1.3-3.9A8 8 0 1 1 8.2 19L4 20zM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.2-1.6-.9-.8.7a4 4 0 0 1-2.2-2.2l.7-.8-.9-1.6L9 9.5z",
  competitors: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  portal: "M4 5h16v11H4zM8 20h8M12 16v4M8 10.5l2.5 2.5L16 8",
  assistant: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z",
  production: "M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9zM4 9l1.4-4.6 14.2 3.7M8.6 5.3L10.2 9M13.7 6.6L15.3 9",
  studio: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z",
  mercy: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM8.5 12h.01M12 12h.01M15.5 12h.01",
  rewards: "M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z",
  ads: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  logs: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  clients: "M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 8M22 21c0-3-1.5-5-4-5.7",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15l1.3 2.3-2.1 2.1-2.3-1.3-1.3.6-.6 2.3h-3l-.6-2.3-1.3-.6-2.3 1.3-2.1-2.1L4.6 15 4 13.7l-2.3-.7v-3l2.3-.6.6-1.3-1.3-2.3 2.1-2.1 2.3 1.3 1.3-.6.6-2.3h3l.6 2.3 1.3.6 2.3-1.3 2.1 2.1-1.3 2.3.6 1.3 2.3.6v3l-2.3.6z",
  diagnostics: "M22 12h-4l-3 9L9 3l-3 9H2",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  refresh: "M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5",
};

export function NavIcon({ name, size = 18 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.5 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d={paths[name] ?? paths.more} />
    </svg>
  );
}
