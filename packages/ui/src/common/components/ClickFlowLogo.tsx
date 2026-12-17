interface ClickFlowLogoProps {
  className?: string;
  height?: number;
  tone?: 'ink' | 'cream';
}

const WORDMARK_FONT = '"Segoe UI", system-ui, -apple-system, "Segoe UI Variable", Roboto, Arial, sans-serif';

export function ClickFlowLogo({ className = '', height = 24, tone = 'ink' }: ClickFlowLogoProps) {
  const ink = tone === 'cream' ? '#FAF7F2' : '#101935';
  const outline = tone === 'cream' ? '#101935' : '#FFFFFF';
  const width = Math.round((height * 430) / 124);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 430 124"
      width={width}
      height={height}
      role="img"
      aria-label="ClickFlow"
      className={`block shrink-0 ${className}`}
    >
      <text x="42" y="82" fill={ink} fontFamily={WORDMARK_FONT} fontSize="64" fontWeight="800" letterSpacing="-2.24">
        ClickFlow
      </text>
      <path
        d="M4 2 L20 12 L12.4 13.4 L9 21 Z"
        transform="translate(16,14) rotate(-14) scale(2.4)"
        fill="#FF5A36"
        stroke={outline}
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}
