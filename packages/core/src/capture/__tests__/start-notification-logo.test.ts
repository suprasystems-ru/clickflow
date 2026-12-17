import { describe, expect, it } from 'vitest';
import { startNotificationLogo } from '../start-notification-logo';

describe('startNotificationLogo', () => {
  it('uses the ClickFlow Cursor C lockup instead of the old ClickFlow mascot', () => {
    const logo = startNotificationLogo();

    expect(logo).toContain('ClickFlow');
    expect(logo).toContain('M4 2 L20 12 L12.4 13.4 L9 21 Z');
    expect(logo).toContain('#FF5A36');
    expect(logo).not.toContain('M30 95 L30 80');
  });
});
