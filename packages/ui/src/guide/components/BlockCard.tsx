import { i18n } from '@clickflow/core/env';
import { CALLOUT_VARIANTS, calloutAccent, DEFAULT_CALLOUT_COLOR, variantLabel } from '@clickflow/core/guides/blocks';
import { updateCallout } from '@clickflow/core/guides/service';
import type { CalloutVariant, Step } from '@clickflow/core/guides/types';
import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../../common/components/ConfirmDialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip';

interface BlockCardProps {
  step: Step;
  onDescriptionChange?: (stepId: string, description: string) => void;
  onDelete?: (stepId: string) => void;
  onChanged?: () => void;
  readOnly?: boolean;
}

export function BlockCard({ step, onDescriptionChange, onDelete, onChanged, readOnly }: BlockCardProps) {
  const [description, setDescription] = useState(step.description);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setDescription(step.description);
  }, [step.description]);

  const isHeading = step.blockType === 'heading';
  const isText = step.blockType === 'text';
  const accent = calloutAccent(step);
  const variant = step.calloutVariant ?? 'info';

  const pickVariant = async (next: CalloutVariant) => {
    await updateCallout(step.id, next, next === 'custom' ? (step.calloutColor ?? DEFAULT_CALLOUT_COLOR) : undefined);
    onChanged?.();
  };

  const pickColor = async (color: string) => {
    await updateCallout(step.id, 'custom', color);
    onChanged?.();
  };

  const textClass = isHeading
    ? 'text-[15px] font-bold leading-tight text-foreground'
    : isText
      ? 'text-[13px] leading-relaxed text-foreground'
      : 'text-[13px] font-medium leading-snug text-foreground';
  const placeholder = isHeading
    ? i18n.t('blocks.headingPlaceholder')
    : isText
      ? i18n.t('blocks.textPlaceholder')
      : i18n.t('blocks.calloutPlaceholder');
  const deleteLabel = isHeading
    ? i18n.t('blocks.deleteHeading')
    : isText
      ? i18n.t('blocks.deleteText')
      : i18n.t('blocks.deleteCallout');
  const containerClass = isHeading
    ? 'border-b border-foreground pb-1.5'
    : isText
      ? 'py-1'
      : 'rounded-lg px-3 py-2.5 border-l-[3px]';

  return (
    <div className="mb-3">
      <div
        className={containerClass}
        style={
          isHeading || isText
            ? undefined
            : { borderLeftColor: accent, background: `color-mix(in srgb, ${accent} 12%, var(--card))` }
        }
      >
        {readOnly ? (
          <p className={`${textClass} whitespace-pre-wrap`}>{step.description}</p>
        ) : (
          <textarea
            className={`${textClass} w-full resize-none outline-none border-0 bg-transparent p-0`}
            value={description}
            rows={1}
            ref={(el) => {
              if (el) {
                el.style.height = '0';
                el.style.height = `${el.scrollHeight}px`;
              }
            }}
            onChange={(e) => {
              setDescription(e.target.value);
              e.target.style.height = '0';
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onBlur={() => {
              if (description !== step.description) onDescriptionChange?.(step.id, description);
            }}
            placeholder={placeholder}
          />
        )}
      </div>
      {!readOnly && (
        <div className="flex items-center gap-1 mt-1">
          {!isHeading &&
            !isText &&
            CALLOUT_VARIANTS.map((option) => (
              <Tooltip key={option}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => pickVariant(option)}
                    aria-label={variantLabel(option)}
                    aria-pressed={variant === option}
                    className={`w-3.5 h-3.5 rounded-full border ${variant === option ? 'border-foreground' : 'border-border'}`}
                    style={{
                      background:
                        option === 'custom' && variant !== 'custom'
                          ? 'linear-gradient(135deg,#DC2626,#4F46E5,#059669)'
                          : calloutAccent({ ...step, calloutVariant: option }),
                    }}
                  />
                </TooltipTrigger>
                <TooltipContent>{variantLabel(option)}</TooltipContent>
              </Tooltip>
            ))}
          {!isHeading && !isText && variant === 'custom' && (
            <Tooltip>
              <TooltipTrigger asChild>
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => pickColor(e.target.value)}
                  aria-label={variantLabel('custom')}
                  className="w-5 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
              </TooltipTrigger>
              <TooltipContent>{variantLabel('custom')}</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={deleteLabel}
                className="ml-auto p-1 rounded-md transition-colors text-border hover:text-destructive"
              >
                <Trash2 size={13} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{deleteLabel}</TooltipContent>
          </Tooltip>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        heading={deleteLabel}
        destructive
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete?.(step.id);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
