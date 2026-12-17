import { shortcutLabel } from '@clickflow/core/capture/shortcut-label';
import { i18n } from '@clickflow/core/env';
import { Button } from '@clickflow/ui';
import { X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { localStorage } from '@/lib/browser-api/local-storage';
import { commandShortcut } from '@/lib/command-shortcut';
import { DEFAULT_PLAIN_SCREENSHOT_BINDING, parsePlainScreenshotBinding } from '@/lib/plain-screenshot-binding';

const MOUSE_LABEL_KEYS = [
  'settings.plainScreenshotMiddle',
  'settings.plainScreenshotRight',
  'settings.plainScreenshotBack',
  'settings.plainScreenshotForward',
] as const;

const MAC = navigator.userAgent.includes('Mac');

export function PlainScreenshotKey() {
  const [binding, setBinding] = useState('');
  const [listening, setListening] = useState(false);

  useEffect(() => {
    localStorage
      .get(['plainScreenshotButton'])
      .then(({ plainScreenshotButton }) => {
        setBinding(plainScreenshotButton === undefined ? DEFAULT_PLAIN_SCREENSHOT_BINDING : plainScreenshotButton);
      })
      .catch(() => undefined);
  }, []);

  const save = useCallback((next: string) => {
    setBinding(next);
    setListening(false);
    void localStorage.set({ plainScreenshotButton: next }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setListening(false);
        return;
      }
      const next = commandShortcut(event, MAC);
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      save(next);
    };
    const onMouseDown = (event: MouseEvent) => {
      const next =
        event.button === 1
          ? 'mouse:middle'
          : event.button === 2
            ? 'mouse:right'
            : event.button === 3
              ? 'mouse:back'
              : event.button === 4
                ? 'mouse:forward'
                : '';
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      save(next);
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [listening, save]);

  const parsed = parsePlainScreenshotBinding(binding);
  const mouseLabelKey = parsed?.kind === 'mouse' ? (MOUSE_LABEL_KEYS[parsed.button - 1] ?? null) : null;
  const value =
    parsed?.kind === 'keyboard' ? (
      <span className="rounded-md border border-lavender bg-card px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-foreground">
        {shortcutLabel(parsed.shortcut, MAC)}
      </span>
    ) : mouseLabelKey ? (
      <span className="rounded-md border border-lavender bg-card px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-foreground">
        {i18n.t(mouseLabelKey)}
      </span>
    ) : (
      <span className="rounded-full bg-badge-edited px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap text-badge-edited-foreground">
        {i18n.t('settings.shortcutNotSet')}
      </span>
    );

  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-secondary">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-foreground">{i18n.t('settings.plainScreenshot')}</p>
        <p className="text-[11px] text-muted-foreground">{i18n.t('settings.plainScreenshotHint')}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          aria-pressed={listening}
          onClick={() => setListening((current) => !current)}
          onBlur={() => setListening(false)}
          className={`rounded-lg p-0.5 transition-colors ${listening ? 'ring-2 ring-accent/25' : 'hover:bg-secondary'}`}
        >
          {listening ? (
            <span className="px-2 text-[11px] font-semibold text-accent">
              {i18n.t('settings.plainScreenshotPress')}
            </span>
          ) : (
            value
          )}
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={i18n.t('desktop.shortcutClear')}
          onClick={() => save('')}
          disabled={!binding}
          className="h-7 w-7 rounded-lg text-muted-foreground hover:text-accent"
        >
          <X size={13} />
        </Button>
      </div>
    </div>
  );
}
