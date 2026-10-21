/** Diamond warning sign with a pothole: the AwasLubang mark. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="5" y="5" width="22" height="22" rx="2" transform="rotate(45 16 16)" fill="var(--yellow)" />
      <rect x="7.5" y="7.5" width="17" height="17" rx="1" transform="rotate(45 16 16)" fill="none" stroke="var(--black)" strokeWidth="1.6" />
      <ellipse cx="16" cy="18.5" rx="5.5" ry="2.2" fill="var(--black)" />
      <path d="M10.5 18.5 L8.8 17.6 M21.5 18.5 L23 19.6 M14 16.6 L13.2 14.8" stroke="var(--black)" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide">
      Awas<span className="text-signal">Lubang</span>
    </span>
  );
}
