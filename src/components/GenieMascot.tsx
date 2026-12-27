export type GenieExpression = 'wave' | 'happy' | 'thinking' | 'excited';

interface GenieMascotProps {
  size?: number;
  expression?: GenieExpression;
}

export function GenieMascot({ size = 56, expression = 'wave' }: GenieMascotProps) {
  const floatClass =
    expression === 'happy'
      ? 'genie-happy'
      : expression === 'thinking'
        ? 'genie-think'
        : 'genie-float';

  const armClass =
    expression === 'excited'
      ? 'genie-wave-fast'
      : expression === 'wave' || expression === 'happy'
        ? 'genie-wave'
        : '';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      aria-hidden="true"
      className={floatClass}
    >
      {/* Swirling magic lamp smoke tail */}
      <path
        d="M40 76c-1 0-12-3-10-10 1-4 5-5 4-9H46c2 5-3 7 0 11 2 3-1 8-6 8Z"
        fill="#6b4ee6"
      />
      <path
        d="M27 72c3 3 9 5 14 4-3-2-3-5-1-8l-8 1c-2 1-4 2-5 3Z"
        fill="#8f74ff"
        opacity="0.7"
      />

      {/* Torso / Delivery vest */}
      <path
        d="M26 49c0-5 6-8 14-8s14 3 14 8c0 6-4 11-14 11s-14-5-14-11Z"
        fill="#8f74ff"
      />
      {/* Red Twiggy delivery jacket vest */}
      <path
        d="M27 48c0-4 5-7 13-7s13 3 13 7v4c-4 3-9 4-13 4s-9-1-13-4v-4Z"
        fill="#eb1700"
      />
      {/* Gold belt sash */}
      <rect x="28" y="54" width="24" height="4" rx="2" fill="#ffc533" />
      <rect x="37" y="53.2" width="6" height="5.6" rx="1.2" fill="#ff9f1a" />
      {/* White delivery badge on vest */}
      <rect x="43" y="45" width="6" height="4.5" rx="1" fill="#ffffff" opacity="0.95" />
      <rect x="44.2" y="46.4" width="3.6" height="1.4" rx="0.5" fill="#eb1700" />

      {/* Left arm holding steaming food cloche tray */}
      <g>
        <path
          d="M28 46c-5 0-9 2-11 6"
          stroke="#a68fff"
          strokeWidth="5.5"
          strokeLinecap="round"
          fill="none"
        />
        {/* Golden wristband */}
        <circle cx="17.5" cy="51.5" r="2.6" fill="#ffc533" />
        {/* Silver serving tray */}
        <rect x="5" y="49" width="22" height="3" rx="1.5" fill="#d4d4d4" />
        <rect x="6" y="49.5" width="20" height="1" rx="0.5" fill="#ffffff" opacity="0.8" />
        {/* Red Twiggy food cloche dome */}
        <path
          d="M7.5 49c0-5.2 3.8-9 8.5-9s8.5 3.8 8.5 9H7.5Z"
          fill="#f2f2f2"
          stroke="#c9c9c9"
          strokeWidth="0.9"
        />
        <path
          d="M9.5 48.2c.4-3.6 2.8-6.4 6.5-6.8"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        {/* Cloche handle knob */}
        <circle cx="16" cy="39" r="2" fill="#eb1700" />
        {/* Animated rising hot food steam */}
        <path
          d="M12 36c-1-2 1-3.5 0-5.5"
          stroke="#ff7a66"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="genie-steam-1"
        />
        <path
          d="M16 35c1-2-1-3.5 0-5.5"
          stroke="#ffb84d"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="genie-steam-2"
        />
        <path
          d="M20 36c-1-2 1-3.5 0-5.5"
          stroke="#ff7a66"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="genie-steam-3"
        />
      </g>

      {/* Right arm — waves or raises to chin when thinking */}
      {expression === 'thinking' ? (
        <g>
          <path
            d="M52 46c5 0 7-4 4-9"
            stroke="#a68fff"
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="55.5" cy="37" r="3.4" fill="#b8a5ff" />
          <circle cx="53.5" cy="40.5" r="2.2" fill="#ffc533" />
        </g>
      ) : (
        <g className={armClass}>
          <path
            d="M52 47c6-1 11-5 13-12"
            stroke="#a68fff"
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
          />
          {/* Golden cuff bracelet */}
          <rect x="61.5" y="38.5" width="5.2" height="2.6" rx="1.2" transform="rotate(-18 64 39.8)" fill="#ffc533" />
          {/* Friendly waving hand */}
          <circle cx="66" cy="33" r="4" fill="#b8a5ff" />
          {/* Tiny thumb */}
          <ellipse cx="62.2" cy="33.8" rx="1.6" ry="2.2" transform="rotate(-25 62.2 33.8)" fill="#b8a5ff" />
          {/* Motion lines showing the wave */}
          <path
            d="M71.5 29.5c1.5 1.8 1.5 4.2 0 6"
            stroke="#eb1700"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
            opacity="0.7"
          />
        </g>
      )}

      {/* Ears with cute genie hoop */}
      <circle cx="24" cy="33" r="3.6" fill="#9a82ff" />
      <circle cx="56" cy="33" r="3.6" fill="#9a82ff" />
      <circle cx="22.8" cy="36.2" r="2" fill="none" stroke="#ffc533" strokeWidth="1.2" />
      <circle cx="57.2" cy="36.2" r="2" fill="none" stroke="#ffc533" strokeWidth="1.2" />

      {/* Head */}
      <circle cx="40" cy="31" r="15.5" fill="#a68fff" />

      {/* Rosy cheeks */}
      <ellipse
        cx="29.5"
        cy="36"
        rx="2.9"
        ry="1.7"
        fill="#ff7a8a"
        opacity={expression === 'happy' || expression === 'excited' ? 0.65 : 0.4}
      />
      <ellipse
        cx="50.5"
        cy="36"
        rx="2.9"
        ry="1.7"
        fill="#ff7a8a"
        opacity={expression === 'happy' || expression === 'excited' ? 0.65 : 0.4}
      />

      {/* Food delivery cap (Twiggy red) + golden emblem */}
      <path
        d="M24 23c2-10 10-14 16-14s14 4 16 14H24Z"
        fill="#eb1700"
      />
      {/* Cap visor brim */}
      <path
        d="M22 23c6-2.2 30-2.2 36 0-3 3.2-10 4.2-18 4.2S25 26.2 22 23Z"
        fill="#c41200"
      />
      {/* Gold star emblem on cap */}
      <circle cx="40" cy="15.5" r="4.2" fill="#ffc533" />
      <path
        d="M40 12.8l.9 1.8 2 .3-1.45 1.4.34 2-1.79-.95-1.79.95.34-2-1.45-1.4 2-.3Z"
        fill="#ffffff"
      />
      {/* Genie puff curl peeking top */}
      <path d="M36 9.5c2-4.5 6-5.5 8-3" stroke="#ffc533" strokeWidth="1.8" fill="none" strokeLinecap="round" />

      {/* Delivery headset earpiece & mic */}
      <rect x="53.5" y="29" width="4" height="7" rx="2" fill="#191919" />
      <path d="M55 35c-1 3.5-4.5 5-8 4.6" stroke="#191919" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <circle cx="46.5" cy="39.5" r="1.4" fill="#eb1700" />

      {/* Eyes by expression */}
      {expression === 'happy' ? (
        <g stroke="#191919" strokeWidth="2.4" fill="none" strokeLinecap="round">
          <path d="M31 33q3-4 6 0" />
          <path d="M43 33q3-4 6 0" />
        </g>
      ) : expression === 'thinking' ? (
        <g>
          {/* Thoughtful eyebrows */}
          <path d="M31 27.5q3-1.8 5.5-.3" stroke="#191919" strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <path d="M43 26.8q3-2.5 6-.8" stroke="#191919" strokeWidth="1.7" fill="none" strokeLinecap="round" />
          {/* Eyes glancing upward */}
          <circle cx="34" cy="31" r="2.4" fill="#191919" />
          <circle cx="46" cy="30.6" r="2.4" fill="#191919" />
          <circle cx="34.9" cy="30.2" r="0.8" fill="#ffffff" />
          <circle cx="46.9" cy="29.8" r="0.8" fill="#ffffff" />
        </g>
      ) : (
        <g className="genie-blink">
          <circle cx="34" cy="32.5" r="2.6" fill="#191919" />
          <circle cx="46" cy="32.5" r="2.6" fill="#191919" />
          {/* Eye catchlights */}
          <circle cx="34.9" cy="31.5" r="0.95" fill="#ffffff" />
          <circle cx="46.9" cy="31.5" r="0.95" fill="#ffffff" />
        </g>
      )}

      {/* Mouth by expression */}
      {expression === 'excited' ? (
        <g>
          <path d="M33.5 37.2h13c0 5.4-13 5.4-13 0Z" fill="#191919" />
          <path d="M36 40.3c2-1.2 6-1.2 8 0-1.3 1.4-6.7 1.4-8 0Z" fill="#ff7a8a" />
        </g>
      ) : expression === 'thinking' ? (
        <path
          d="M36.5 38.6q3.5-1.2 7 0.2"
          stroke="#191919"
          strokeWidth="2.1"
          fill="none"
          strokeLinecap="round"
        />
      ) : (
        <path
          d={expression === 'happy' ? 'M33 36.8q7 7.5 14 0' : 'M34 37q6 6 12 0'}
          stroke="#191919"
          strokeWidth="2.3"
          fill="none"
          strokeLinecap="round"
        />
      )}

      {/* Sparkles for excited / thinking / happy */}
      {(expression === 'excited' || expression === 'happy') && (
        <g className="genie-sparkle" fill="#ffc533">
          <path d="M15 17l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2Z" />
          <path d="M64 13l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z" />
        </g>
      )}
      {expression === 'thinking' && (
        <g fill="#ffc533">
          <circle cx="61" cy="20" r="2.2" className="genie-sparkle" />
          <circle cx="67" cy="14" r="3" className="genie-sparkle" />
          <circle cx="72" cy="8" r="1.8" className="genie-sparkle" />
        </g>
      )}
    </svg>
  );
}
