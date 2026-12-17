import { describe, expect, it } from 'vitest';
import { parsePlainScreenshotBinding } from '../plain-screenshot-binding';

describe('parsePlainScreenshotBinding', () => {
  it('maps mouse bindings to DOM event button numbers', () => {
    expect(parsePlainScreenshotBinding('mouse:middle')).toEqual({ kind: 'mouse', button: 1 });
    expect(parsePlainScreenshotBinding('mouse:right')).toEqual({ kind: 'mouse', button: 2 });
    expect(parsePlainScreenshotBinding('mouse:back')).toEqual({ kind: 'mouse', button: 3 });
    expect(parsePlainScreenshotBinding('mouse:forward')).toEqual({ kind: 'mouse', button: 4 });
  });

  it('recognizes keyboard combinations', () => {
    expect(parsePlainScreenshotBinding('Ctrl+Shift+S')).toEqual({ kind: 'keyboard', shortcut: 'Ctrl+Shift+S' });
    expect(parsePlainScreenshotBinding('Alt+F5')).toEqual({ kind: 'keyboard', shortcut: 'Alt+F5' });
  });

  it('treats an empty or malformed binding as disabled', () => {
    expect(parsePlainScreenshotBinding('')).toBeNull();
    expect(parsePlainScreenshotBinding(undefined)).toBeNull();
    expect(parsePlainScreenshotBinding('mouse:left')).toBeNull();
    expect(parsePlainScreenshotBinding('S')).toBeNull();
  });
});
