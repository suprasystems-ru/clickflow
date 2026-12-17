import type { MascotPose } from '../lib/mascot-shapes';

interface MascotIconProps {
  size?: number;
  pose?: MascotPose;
  tone?: 'brand' | 'muted';
}

export function MascotIcon({ size = 22, tone = 'brand' }: MascotIconProps) {
  const muted = tone === 'muted';
  const ring = muted ? 'fill-current opacity-55' : 'fill-primary';
  const cursor = muted ? 'fill-current opacity-80' : 'fill-accent';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className="block shrink-0"
      aria-hidden="true"
    >
      <path d="M86.8 19.1 A48 48 0 1 0 86.8 80.9 L67.6 64.8 A23 23 0 1 1 67.6 35.2 Z" className={ring} />
      <path d="M4 2 L20 12 L12.4 13.4 L9 21 Z" transform="translate(52,8) rotate(-14) scale(2)" className={cursor} />
    </svg>
  );
}
