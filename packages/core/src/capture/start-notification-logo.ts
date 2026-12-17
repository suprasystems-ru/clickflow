const WORDMARK_FONT = 'Segoe UI, system-ui, -apple-system, Segoe UI Variable, Roboto, Arial, sans-serif';

export function startNotificationLogo(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 124" width="430" height="124" role="img" aria-label="ClickFlow">
    <text x="42" y="82" fill="#FAF7F2" font-family="${WORDMARK_FONT}" font-size="64" font-weight="800" letter-spacing="-2.24">ClickFlow</text>
    <path d="M4 2 L20 12 L12.4 13.4 L9 21 Z" transform="translate(16,14) rotate(-14) scale(2.4)" fill="#FF5A36" stroke="#101935" stroke-width="1.35" stroke-linejoin="round"/>
  </svg>`;
}
