import { applyGuideSynthesis } from '@clickflow/core/capture/ai/apply-guide-synthesis';
import {
  generateEndToEndGuide,
  type RawCandidateStep,
  type RawTextBlock,
} from '@clickflow/core/capture/ai/generate-end-to-end-guide';
import { materializeSpeechBlocks } from '@clickflow/core/capture/voice/materialize-speech-blocks';
import { exportGuideAsDOCX } from '@clickflow/core/export/docx-export';
import { downloadBlob, downloadText } from '@clickflow/core/export/download';
import { blobToBase64 } from '@clickflow/core/export/utils';
import { getMostCommonDomain } from '@clickflow/core/guides/domain';
import {
  exportTranscriptAsJson,
  formatOffset,
  formatStepTimestamp,
  mergeTranscripts,
  stepSpeechRange,
  type TimelineLine,
  timelineOriginMs,
  visibleTranscriptLines,
} from '@clickflow/core/guides/transcript';
import {
  BlockCard,
  Button,
  EmptyGuideState,
  FaviconImg,
  ScreenshotView,
  StepCard,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@clickflow/ui';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  Download,
  FileText,
  Folder,
  Loader2,
  Maximize2,
  Play,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { actionSteps, isBlock, stepNumbers } from '@/core/guides/blocks';
import { getGuide, getTranscripts, onGuidesChanged } from '@/core/guides/service';
import type { Guide, GuideTranscript, Screenshot, Step } from '@/core/guides/types';
import { dominantRatio } from '@/core/screenshot/geometry';
import { renderScreenshot } from '@/core/screenshot/render';
import { createTab } from '@/lib/browser-api/create-tab';
import { focusWindow } from '@/lib/browser-api/focus-window';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { queryTabs } from '@/lib/browser-api/query-tabs';
import { updateTab } from '@/lib/browser-api/update-tab';
import { i18n } from '@/lib/i18n';
import { createInstructionFolderNative } from '@/lib/whisper-service/create-instruction-folder-native';
import { openRecordingsFolder } from '@/lib/whisper-service/open-recordings-folder';
import { saveInstructionAssetNative } from '@/lib/whisper-service/save-instruction-asset-native';

interface GuideEditorProps {
  guideId: string;
  onBack: () => void;
  onGuideMe?: (guideId: string) => void;
  onContinue?: (guideId: string) => void;
}

interface OpenInFullViewOptions {
  stepId?: string;
  tool?: 'annotate' | 'redact' | 'crop' | 'target';
}

interface GuideData {
  guide: Guide;
  steps: Step[];
  screenshots: Map<string, Screenshot>;
}

export function GuideEditor({ guideId, onBack, onContinue }: GuideEditorProps) {
  const [data, setData] = useState<GuideData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<'raw' | 'polished'>('raw');
  const [rawTranscripts, setRawTranscripts] = useState<GuideTranscript[]>([]);
  const [timelineLines, setTimelineLines] = useState<TimelineLine[]>([]);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [instructionFolder, setInstructionFolder] = useState<string>('');

  const applyGuide = useCallback((result: GuideData) => {
    setData(result);
  }, []);

  const transcriptSeq = useRef(0);

  const loadTranscripts = useCallback(async () => {
    const ticket = ++transcriptSeq.current;
    try {
      const rows = await getTranscripts(guideId);
      const guide = await getGuide(guideId);
      if (ticket !== transcriptSeq.current) return;
      setRawTranscripts(rows);
      setTimelineLines(
        mergeTranscripts(rows, timelineOriginMs(guide?.guide.createdAt ?? 0, rows, guide?.steps[0]?.timestamp)),
      );
    } catch {
      return;
    }
  }, [guideId]);

  const loadGuide = useCallback(async () => {
    const result = await getGuide(guideId);
    if (!result) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    applyGuide(result);
    void loadTranscripts();
    setLoading(false);
  }, [guideId, applyGuide, loadTranscripts]);

  useEffect(() => {
    loadGuide();
  }, [loadGuide]);

  useEffect(() => {
    return onGuidesChanged(loadGuide);
  }, [loadGuide]);

  const openInFullView = useCallback((targetGuideId: string, options?: OpenInFullViewOptions) => {
    const params = new URLSearchParams({ guideId: targetGuideId });
    if (options?.stepId) params.set('stepId', options.stepId);
    if (options?.tool) params.set('tool', options.tool);
    const url = getExtensionURL(`/fullview.html?${params.toString()}`);
    queryTabs({ url: getExtensionURL('/fullview.html') }).then(([tab]) => {
      if (tab?.id) {
        updateTab(tab.id, { active: true, url });
        if (tab.windowId) focusWindow(tab.windowId);
      } else {
        createTab({ url });
      }
    });
  }, []);

  const handleDownloadTranscriptJson = () => {
    if (rawTranscripts.length === 0) return;
    const jsonStr = exportTranscriptAsJson(
      rawTranscripts.map((row) => ({ ...row, lines: visibleTranscriptLines(row.lines) })),
      timelineOriginMs(data?.guide.createdAt ?? 0, rawTranscripts, data?.steps[0]?.timestamp),
    );
    downloadText(jsonStr, 'transcript_timestamps.json', 'application/json');
  };

  const handleCopyTranscript = async () => {
    const lines = visibleTranscriptLines(timelineLines);
    if (lines.length === 0) return;
    const text = lines
      .map((l) => `[${formatOffset(l.offsetSeconds)} – ${formatOffset(l.endOffsetSeconds)}] ${l.text}`)
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 2000);
  };

  // 1. «✨ Сформировать гайд» с помощью мультимодальной нейросети
  const handleSynthesizeAiGuide = async () => {
    if (!data || (data.steps.length === 0 && timelineLines.length === 0)) return;
    setIsSynthesizing(true);
    setStatusNotice('Подготовка скриншотов и стенограммы...');

    try {
      await materializeSpeechBlocks(guideId);
      const fresh = await getGuide(guideId);
      if (fresh) applyGuide(fresh);
      const sourceGuide = fresh ?? data;
      const originMs = timelineOriginMs(sourceGuide.guide.createdAt, rawTranscripts, sourceGuide.steps[0]?.timestamp);
      const candidates: RawCandidateStep[] = [];
      const textBlocks: RawTextBlock[] = [];

      for (const step of sourceGuide.steps) {
        if (isBlock(step)) {
          if (step.blockType === 'text') {
            const rangeLabel =
              step.transcriptStart !== undefined && step.transcriptEnd !== undefined
                ? `${formatOffset((step.timestamp - originMs) / 1000)}–${formatOffset(
                    (step.timestamp - originMs) / 1000 + (step.transcriptEnd - step.transcriptStart),
                  )}`
                : formatStepTimestamp(step.timestamp, originMs);
            textBlocks.push({
              blockId: step.id,
              timestamp: step.timestamp,
              timeLabel: rangeLabel,
              text: step.description,
            });
          }
          continue;
        }
        let dataUrl: string | undefined;
        const screenshot = sourceGuide.screenshots.get(step.id);
        if (screenshot) {
          try {
            const rendered = await renderScreenshot(screenshot, { format: 'image/jpeg', quality: 0.8, maxWidth: 1024 });
            const b64 = await blobToBase64(rendered);
            dataUrl = `data:image/jpeg;base64,${b64}`;
          } catch {
            // keep dataUrl undefined if render fails
          }
        }
        candidates.push({
          stepId: step.id,
          timestamp: step.timestamp,
          timeLabel: formatStepTimestamp(step.timestamp, originMs),
          dataUrl,
        });
      }

      setStatusNotice('ИИ анализирует экраны, фильтрует паразитные клики и пишет чистовую инструкцию...');

      const aiResult = await generateEndToEndGuide({
        guideTitle: sourceGuide.guide.title,
        candidates,
        textBlocks,
        transcripts: visibleTranscriptLines(timelineLines).map((l) => ({
          start: l.offsetSeconds,
          end: l.endOffsetSeconds,
          text: l.text,
        })),
      });

      if (!aiResult) {
        setStatusNotice('ИИ не вернул ответ. Проверьте настройки API-ключа или доступность провайдера.');
        setIsSynthesizing(false);
        return;
      }

      // Create structured folder on disk
      const folderName = `инструкция_${(sourceGuide.guide.title || 'guide').replace(/[^\wа-яА-ЯёЁ]/gi, '_')}_${Date.now()}`;
      setInstructionFolder(folderName);
      await createInstructionFolderNative(folderName);

      // Save raw assets on disk
      setStatusNotice('Сохранение сырых данных и скриншотов на диск D:\\...');
      for (let idx = 0; idx < candidates.length; idx++) {
        const c = candidates[idx]!;
        if (c.dataUrl) {
          const b64 = c.dataUrl.split(',')[1] ?? '';
          await saveInstructionAssetNative(
            folderName,
            'screenshots',
            `shot_${String(idx + 1).padStart(3, '0')}_${c.timeLabel.replace(':', '-')}.png`,
            b64,
          );
        }
      }

      // Save transcribe JSON to disk
      if (rawTranscripts.length > 0) {
        const rawJsonB64 = btoa(unescape(encodeURIComponent(exportTranscriptAsJson(rawTranscripts, originMs))));
        await saveInstructionAssetNative(folderName, 'transcribe', 'transcript_timestamps.json', rawJsonB64);
      }

      // Save raw session and structured guide JSON to disk
      const rawSessionB64 = btoa(
        unescape(encodeURIComponent(JSON.stringify({ guide: sourceGuide.guide, steps: sourceGuide.steps }, null, 2))),
      );
      await saveInstructionAssetNative(folderName, 'guide', 'raw_session.json', rawSessionB64);

      const guideJsonB64 = btoa(unescape(encodeURIComponent(JSON.stringify(aiResult, null, 2))));
      await saveInstructionAssetNative(folderName, 'guide', 'guide.json', guideJsonB64);

      await applyGuideSynthesis(guideId, aiResult);

      await loadGuide();
      setActiveTab('polished');
      setStatusNotice('✨ Чистовая инструкция успешно сформирована!');
      setTimeout(() => setStatusNotice(null), 3000);
    } catch (err) {
      console.error('Error synthesizing guide:', err);
      setStatusNotice(`Ошибка формирования: ${String(err)}`);
    } finally {
      setIsSynthesizing(false);
    }
  };

  // 2. «📄 Сформировать DOCX» с картинками и таймкодами
  const handleExportDocx = async () => {
    if (!data) return;
    setIsExportingDocx(true);
    try {
      const docxBlob = await exportGuideAsDOCX(data.guide, data.steps, data.screenshots, undefined, rawTranscripts);

      const filename = `${(data.guide.title || 'guide').replace(/[^\wа-яА-ЯёЁ]/gi, '_')}.docx`;
      // Download to browser Downloads
      downloadBlob(docxBlob, filename);

      // Also save to disk folder if folder exists
      if (instructionFolder) {
        const arrayBuf = await docxBlob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
        const b64 = btoa(binary);
        await saveInstructionAssetNative(instructionFolder, 'guide', 'guide.docx', b64);
      }

      setStatusNotice('📄 Документ Word (.docx) успешно сформирован и скачан!');
      setTimeout(() => setStatusNotice(null), 3000);
    } catch (err) {
      console.error('DOCX export error:', err);
      setStatusNotice(`Ошибка экспорта DOCX: ${String(err)}`);
    } finally {
      setIsExportingDocx(false);
    }
  };

  if (loading) return <p className="text-sm text-purple p-4">{i18n.t('common.loading')}</p>;

  if (notFound || !data) {
    return (
      <div className="p-4">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-purple hover:text-foreground mb-4">
          <ArrowLeft size={18} />
          {i18n.t('common.back')}
        </button>
        <p className="text-sm text-destructive">{i18n.t('guide.notFound')}</p>
      </div>
    );
  }

  const actionCount = actionSteps(data.steps).length;
  const numbers = stepNumbers(data.steps);
  const domain = getMostCommonDomain(data.steps);
  const timelineOrigin = timelineOriginMs(data.guide.createdAt, rawTranscripts, data.steps[0]?.timestamp);
  const visibleLines = visibleTranscriptLines(timelineLines);

  return (
    <div className="min-h-screen bg-card flex flex-col">
      {/* Header Bar */}
      <div className="px-4 pt-3 pb-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <button onClick={onBack} className="shrink-0 p-1 rounded text-purple hover:text-foreground">
                <ArrowLeft size={18} />
              </button>
            </TooltipTrigger>
            <TooltipContent align="start">{i18n.t('editor.backToLibrary')}</TooltipContent>
          </Tooltip>

          <div className="flex-1 min-w-0">
            <Tooltip>
              <TooltipTrigger asChild>
                <h2 className="guide-title-font text-[13px] font-bold truncate text-foreground leading-tight">
                  {data.guide.title}
                </h2>
              </TooltipTrigger>
              <TooltipContent align="start">{data.guide.title}</TooltipContent>
            </Tooltip>
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground leading-tight">
              <span>{actionCount} шагов</span>
              {domain && (
                <>
                  <span className="text-border">·</span>
                  <FaviconImg domain={domain} size={10} className="rounded-full" />
                  <span className="truncate">{domain}</span>
                </>
              )}
            </div>
          </div>

          {onContinue && data.steps.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onContinue(guideId)}
                  className="shrink-0 flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-purple transition-colors hover:border-accent hover:text-accent"
                >
                  <Play size={12} />
                  {i18n.t('capture.continueRecording')}
                </button>
              </TooltipTrigger>
              <TooltipContent align="end">{i18n.t('capture.continueRecording')}</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => void openRecordingsFolder(instructionFolder)}
                className="shrink-0 flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-purple transition-colors hover:border-accent hover:text-accent"
                title="Папка с файлами инструкции"
              >
                <Folder size={12} />
                Папка
              </button>
            </TooltipTrigger>
            <TooltipContent align="end">Открыть папку на диске D:\</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => openInFullView(guideId)}
                className="shrink-0 flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold text-purple transition-colors hover:border-accent hover:text-accent"
              >
                <Maximize2 size={12} />
                {i18n.t('editor.openInDashboard')}
              </button>
            </TooltipTrigger>
            <TooltipContent align="end">{i18n.t('editor.openInDashboardHint')}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Tabs Switcher: «Сырые данные» vs «Чистовая инструкция» */}
      <div className="flex items-center justify-between border-b border-border px-4 bg-secondary/30">
        <div className="flex">
          <button
            onClick={() => setActiveTab('raw')}
            className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'raw'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Camera size={13} />
            Сырые данные ({actionCount})
          </button>
          <button
            onClick={() => setActiveTab('polished')}
            className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'polished'
                ? 'border-accent text-accent'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileText size={13} />
            Чистовая инструкция
          </button>
        </div>

        {/* Primary Tab Action Button */}
        <div>
          {activeTab === 'raw' ? (
            <Button
              onClick={handleSynthesizeAiGuide}
              disabled={isSynthesizing || (data.steps.length === 0 && timelineLines.length === 0)}
              className="h-7 text-xs font-semibold gap-1.5 bg-accent text-accent-foreground hover:opacity-90 shadow-xs"
            >
              {isSynthesizing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
              {isSynthesizing ? 'ИИ думает...' : 'Сформировать гайд'}
            </Button>
          ) : (
            <Button
              onClick={handleExportDocx}
              disabled={isExportingDocx || data.steps.length === 0}
              className="h-7 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:opacity-90 shadow-xs"
            >
              {isExportingDocx ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
              {isExportingDocx ? 'Генерация Word...' : 'Сформировать DOCX'}
            </Button>
          )}
        </div>
      </div>

      {statusNotice && (
        <div className="px-4 py-2 bg-secondary/60 text-xs font-medium text-foreground flex items-center gap-2 border-b border-border">
          {isSynthesizing || isExportingDocx ? (
            <Loader2 size={13} className="animate-spin text-accent shrink-0" />
          ) : (
            <Check size={13} className="text-success shrink-0" />
          )}
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Main Content Area */}
      <div className="px-4 pt-2 pb-4 flex-1 flex flex-col">
        {activeTab === 'raw' ? (
          /* Вкладка 1: СЫРЫЕ ДАННЫЕ */
          <div className="flex-1 flex flex-col space-y-4">
            {/* 1. Raw Screenshots Stream */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                <span>📷 Поток сырых скриншотов и текстовых блоков ({actionCount})</span>
                <span className="text-[10px] font-mono">в хронологическом порядке</span>
              </div>

              {data.steps.length === 0 ? (
                <EmptyGuideState />
              ) : (
                <div className="space-y-2.5 max-h-[40vh] overflow-y-auto pr-1">
                  {data.steps.map((step) => {
                    const clickTime = formatStepTimestamp(step.timestamp, timelineOrigin);
                    const block = isBlock(step);
                    const speechTime =
                      step.transcriptStart !== undefined && step.transcriptEnd !== undefined
                        ? `${formatOffset((step.timestamp - timelineOrigin) / 1000)}–${formatOffset(
                            (step.timestamp - timelineOrigin) / 1000 + (step.transcriptEnd - step.transcriptStart),
                          )}`
                        : clickTime;
                    const blockLabel =
                      step.blockType === 'heading'
                        ? i18n.t('blocks.heading')
                        : step.blockType === 'callout'
                          ? i18n.t('blocks.callout')
                          : i18n.t('blocks.text');
                    return (
                      <div
                        key={step.id}
                        className="p-2 rounded-lg border border-border bg-card/60 flex items-start gap-2.5"
                      >
                        {block ? (
                          <span className="flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold bg-secondary text-muted-foreground shrink-0 mt-0.5">
                            T
                          </span>
                        ) : (
                          <span className="flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground shrink-0 mt-0.5">
                            {numbers.get(step.id) ?? 0}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-[10px] font-mono font-semibold text-muted-foreground bg-secondary px-1.5 py-0.2 rounded">
                              [{block ? speechTime : clickTime}]
                            </span>
                            {block && (
                              <span className="text-[10px] font-semibold text-accent uppercase tracking-wider">
                                {blockLabel}
                              </span>
                            )}
                            {!block && (
                              <span className="text-xs font-semibold text-foreground truncate">
                                {step.action || step.description}
                              </span>
                            )}
                          </div>
                          {block && (
                            <p className="text-[11px] text-foreground whitespace-pre-wrap leading-snug">
                              {step.description}
                            </p>
                          )}
                          {!block && data.screenshots.get(step.id) && (
                            <div className="max-h-24 overflow-hidden rounded border border-border/40">
                              <ScreenshotView
                                screenshot={data.screenshots.get(step.id)!}
                                alt={step.description}
                                className="w-full object-cover"
                                crop
                                readOnly
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Raw Transcripts Stream */}
            <div className="flex-1 flex flex-col space-y-2 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  🎙️ Полная стенограмма речи ({visibleLines.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyTranscript}
                    disabled={visibleLines.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border border-border hover:bg-secondary transition-colors"
                  >
                    {copiedTranscript ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                    {copiedTranscript ? 'Скопировано' : 'Копировать'}
                  </button>
                  <button
                    onClick={handleDownloadTranscriptJson}
                    disabled={rawTranscripts.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border border-border hover:bg-secondary transition-colors"
                  >
                    <Download size={11} />
                    JSON
                  </button>
                </div>
              </div>

              {visibleLines.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  (Речь не была записана или микрофон был отключен)
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[35vh] overflow-y-auto pr-1">
                  {visibleLines.map((line) => (
                    <div
                      key={`${line.rowId}-${line.lineIndex}`}
                      className="p-1.5 rounded-lg border border-border bg-card/40 text-[11px] leading-snug"
                    >
                      <span className="font-mono text-muted-foreground mr-1.5 text-[10px]">
                        [{formatOffset(line.offsetSeconds)} – {formatOffset(line.endOffsetSeconds)}]
                      </span>
                      <span className="text-foreground">{line.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Вкладка 2: ЧИСТОВАЯ ИНСТРУКЦИЯ */
          <div className="flex-1 flex flex-col space-y-3">
            {data.guide.description && (
              <div className="p-3 rounded-lg bg-secondary/30 border border-border">
                <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                  Цель и введение
                </p>
                <p className="text-[13px] text-foreground leading-relaxed whitespace-pre-wrap">
                  {data.guide.description}
                </p>
              </div>
            )}

            <div className="space-y-4">
              {data.steps.map((step) =>
                isBlock(step) ? (
                  <BlockCard key={step.id} step={step} readOnly />
                ) : (
                  <StepCard
                    key={step.id}
                    step={step}
                    number={numbers.get(step.id) ?? 0}
                    screenshot={data.screenshots.get(step.id)}
                    stepClickTime={formatStepTimestamp(step.timestamp, timelineOrigin)}
                    speechRange={stepSpeechRange(timelineLines, step.id) ?? undefined}
                    placeholderRatio={dominantRatio(data.screenshots)}
                    frameRatio={dominantRatio(data.screenshots)}
                    readOnly
                  />
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
