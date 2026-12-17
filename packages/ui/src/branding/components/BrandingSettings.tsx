import { i18n, localStorage } from '@clickflow/core/env';
import { BRAND_COLORS } from '@clickflow/core/export/branding';
import { TARGET_COLORS } from '@clickflow/core/screenshot/types';
import { ImageIcon, Palette, Target, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SettingsCard } from '../../common/components/SettingsCard';
import { Switch } from '../../common/components/Switch';
import { Input } from '../../components/ui/input';
import { useBrandingSettings } from '../hooks/use-branding-settings';
import { footerPresets } from '../lib/footer-presets';
import { ColorField } from './ColorField';

export function BrandingSettings({ onChange }: { onChange?: (patch: Record<string, unknown>) => void }) {
  const {
    targetColor,
    targetArrow,
    targetArrowColor,
    targetArrowLength,
    brandColor,
    setBrandColor,
    brandLogo,
    brandFooter,
    brandAttribution,
    setTargetColor,
    toggleArrow,
    setArrowColor,
    setArrowLength,
    pickLogo,
    removeLogo,
    setBrandFooter,
    toggleAttribution,
  } = useBrandingSettings(onChange);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [glowColor, setGlowColor] = useState(targetColor);
  const [glowRadius, setGlowRadius] = useState(16);
  const [glowIntensity, setGlowIntensity] = useState(2);

  useEffect(() => {
    localStorage
      .get(['targetGlowColor', 'targetGlowRadius', 'targetGlowIntensity'] as never)
      .then((stored: Record<string, unknown>) => {
        if (typeof stored.targetGlowColor === 'string' && stored.targetGlowColor.trim()) {
          setGlowColor(stored.targetGlowColor);
        }
        if (typeof stored.targetGlowRadius === 'number') setGlowRadius(stored.targetGlowRadius);
        if (typeof stored.targetGlowIntensity === 'number') setGlowIntensity(stored.targetGlowIntensity);
      });
  }, []);

  const saveGlow = (patch: Record<string, unknown>) => {
    void localStorage.set(patch as never);
    onChange?.(patch);
  };

  return (
    <>
      <SettingsCard
        icon={Palette}
        title={i18n.t('settings.brandColor')}
        hint={i18n.t('settings.brandColorHint')}
        action={<ColorField value={brandColor} presets={BRAND_COLORS} onChange={setBrandColor} />}
      />

      <SettingsCard
        icon={Target}
        title={i18n.t('settings.targetColor')}
        hint={i18n.t('settings.targetColorHint')}
        action={<ColorField value={targetColor} presets={TARGET_COLORS} onChange={setTargetColor} />}
      >
        <div className="space-y-3 pt-2 border-t border-secondary">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-foreground">Цвет свечения рамки</p>
              <p className="text-[11px] text-muted-foreground">Неоновое свечение вокруг выделенной кнопки</p>
            </div>
            <ColorField
              value={glowColor}
              presets={TARGET_COLORS}
              onChange={(c) => {
                setGlowColor(c);
                saveGlow({ targetGlowColor: c });
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-[11px] font-semibold text-foreground shrink-0">
              Радиус свечения ({glowRadius} px)
            </span>
            <input
              type="range"
              min={0}
              max={40}
              step={2}
              value={glowRadius}
              onChange={(e) => {
                const val = Number(e.target.value);
                setGlowRadius(val);
                saveGlow({ targetGlowRadius: val });
              }}
              className="w-44 accent-accent cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-[11px] font-semibold text-foreground shrink-0">
              Яркость свечения ({glowIntensity}x)
            </span>
            <input
              type="range"
              min={0}
              max={5}
              step={1}
              value={glowIntensity}
              onChange={(e) => {
                const val = Number(e.target.value);
                setGlowIntensity(val);
                saveGlow({ targetGlowIntensity: val });
              }}
              className="w-44 accent-accent cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-secondary pt-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-foreground">{i18n.t('settings.targetArrow')}</p>
              <p className="text-[11px] text-muted-foreground">{i18n.t('settings.targetArrowHint')}</p>
            </div>
            <Switch checked={targetArrow} label={i18n.t('settings.targetArrow')} onChange={toggleArrow} />
          </div>

          {targetArrow && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-foreground">{i18n.t('settings.targetArrowColor')}</p>
                  <p className="text-[11px] text-muted-foreground">{i18n.t('settings.targetArrowColorHint')}</p>
                </div>
                <ColorField value={targetArrowColor} presets={TARGET_COLORS} onChange={(c) => setArrowColor(c)} />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-[11px] font-semibold text-foreground shrink-0">
                  {i18n.t('settings.targetArrowLength')} ({targetArrowLength.toFixed(1)} см)
                </span>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={0.1}
                  value={targetArrowLength}
                  onChange={(e) => setArrowLength(Number(e.target.value))}
                  className="w-44 accent-accent cursor-pointer"
                />
              </div>
            </>
          )}
        </div>
      </SettingsCard>

      <SettingsCard
        icon={ImageIcon}
        title={i18n.t('settings.logoAndFooter')}
        hint={i18n.t('settings.logoAndFooterHint')}
      >
        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('settings.brandLogo')}</label>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            className="hidden"
            onChange={(e) => pickLogo(e.target.files?.[0])}
          />
          <div className="flex items-center gap-2.5">
            {brandLogo && (
              <img
                src={brandLogo.dataUrl}
                alt=""
                className="h-9 max-w-[92px] object-contain rounded border border-border bg-secondary p-1"
              />
            )}
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="border border-border rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:border-accent transition-colors"
            >
              {brandLogo ? i18n.t('settings.replaceLogo') : i18n.t('settings.uploadLogo')}
            </button>
            {brandLogo && (
              <button
                onClick={removeLogo}
                aria-label={i18n.t('settings.removeLogo')}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">
            {i18n.t('settings.footerLine')}
          </label>
          <Input
            value={brandFooter}
            onChange={(e) => setBrandFooter(e.target.value)}
            placeholder={i18n.t('settings.footerLinePlaceholder')}
            className="h-8 text-[13px] rounded-lg border-border"
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {footerPresets().map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setBrandFooter(preset)}
                className={`px-2 py-1 rounded-md border text-[10px] transition-colors ${
                  brandFooter === preset
                    ? 'border-chip-on-border bg-chip-on text-chip-on-foreground'
                    : 'border-chip-border bg-chip text-muted-foreground hover:border-chip-hover-border hover:bg-chip-hover hover:text-foreground'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="text-[11px] font-semibold text-foreground">{i18n.t('settings.attribution')}</div>
          <Switch checked={brandAttribution} label={i18n.t('settings.attribution')} onChange={toggleAttribution} />
        </div>
      </SettingsCard>
    </>
  );
}
