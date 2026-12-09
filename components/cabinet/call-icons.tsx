type P = { className?: string };

const base = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export const VideoIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" {...base} className={className}>
    <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
    <path d="m15.5 10.5 6-3.5v10l-6-3.5" />
  </svg>
);

export const VideoOffIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" {...base} className={className}>
    <path d="M10.5 6h2.5A2.5 2.5 0 0 1 15.5 8.5v4M15.5 15.5A2.5 2.5 0 0 1 13 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6" />
    <path d="m15.5 10.5 6-3.5v10l-3-1.75M3 3l18 18" />
  </svg>
);

export const MicIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" {...base} className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

export const MicOffIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" {...base} className={className}>
    <path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.3 5.5M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18" />
  </svg>
);

export const PhoneDownIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" {...base} className={className}>
    <path d="M3.5 14.5c4.7-4.2 12.3-4.2 17 0l-1.8 2.6a1.5 1.5 0 0 1-2 .4l-2.2-1.3a1.5 1.5 0 0 1-.7-1.4l.1-1.4a12 12 0 0 0-3.8 0l.1 1.4a1.5 1.5 0 0 1-.7 1.4l-2.2 1.3a1.5 1.5 0 0 1-2-.4Z" />
  </svg>
);
