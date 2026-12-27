export function GenieMascot({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="genie-float">
      <path d="M32 62c-2-8 10-9 8-16H24c-4 8 6 9 8 16Z" fill="#7b5cff" />
      <ellipse cx="32" cy="42" rx="14" ry="9" fill="#8f74ff" />
      <circle cx="32" cy="23" r="15" fill="#a68fff" />
      <path d="M22 11c3-9 17-9 20 0Z" fill="#eb1700" />
      <circle cx="32" cy="4" r="3" fill="#ffc533" />
      <g className="genie-blink" fill="#191919"><circle cx="26" cy="22" r="2.4" /><circle cx="38" cy="22" r="2.4" /></g>
      <path d="M25 29q7 7 14 0" stroke="#191919" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
