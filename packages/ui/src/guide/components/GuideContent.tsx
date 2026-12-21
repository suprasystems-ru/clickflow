import { scanGuideWithOcrPii } from '@clickflow/core/blur/ocr-pii/scan-guide';
import { applyGuideSynthesis } from '@clickflow/core/capture/ai/apply-guide-synthesis';
import { filterPersonalDataSlots } from '@clickflow/core/capture/ai/filter-personal-data';
import {
  generateEndToEndGuide,
  type RawCandidateStep,
  type RawTextBlock,
} from '@clickflow/core/capture/ai/generate-end-to-end-guide';
import { redactRectForSlot, textMatchesPii } from '@clickflow/core/capture/ai/pii-match';
import { readAiCredentials } from '@clickflow/core/capture/ai/read-ai-credentials';
import type { CaptureInsert } from '@clickflow/core/capture/capture-insert';
import { continueInsert } from '@clickflow/core/capture/continue-recording';
import { materializeSpeechBlocks } from '@clickflow/core/capture/voice/materialize-speech-blocks';
import { i18n, localStorage } from '@clickflow/core/env';
import { exportGuideAsDOCX } from '@clickflow/core/export/docx-export';
import { downloadBlob, downloadText } from '@clickflow/core/export/download';
import { blobToBase64, formatDate } from '@clickflow/core/export/utils';
import { isReplayable } from '@clickflow/core/guideme/session';
import { actionSteps, isBlock, stepNumbers } from '@clickflow/core/guides/blocks';
import { getMostCommonDomain, getMostCommonOrigin } from '@clickflow/core/guides/domain';
import {
  deleteStep,
  getGuide,
  getTranscripts,
  hasTranscript,
  onGuidesChanged,
  updateGuideDescription,
  updateGuideTitle,
  updateScreenshotEditsBatch,
  updateStepDescription,
} from '@clickflow/core/guides/service';
import type { SnapshotLike } from '@clickflow/core/guides/snapshot-diff';
import { sanitizeGuideTitle, stripTitleLineBreaks } from '@clickflow/core/guides/title';
import {
  exportTranscriptAsJson,
  formatOffset,
  formatStepTimestamp,
  mergeTranscripts,
  type TimelineLine,
  timelineOriginMs,
  visibleTranscriptLines,
} from '@clickflow/core/guides/transcript';
import type { Guide, GuideTranscript, Screenshot, Snapshot, Step } from '@clickflow/core/guides/types';
import { logger } from '@clickflow/core/logger';
import { renderScreenshot } from '@clickflow/core/screenshot/render';
import type { ScreenshotEdits } from '@clickflow/core/screenshot/types';
import { Camera, Check, Circle, Download, FileText, History, Loader2, Mic, Play, Shield, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TypeAnimation } from 'react-type-animation';
import { useAskAi } from '../../ai/hooks/use-ask-ai';
import { useGuideDescription } from '../../ai/hooks/use-guide-description';
import { AnnotationEditor } from '../../annotation/components/AnnotationEditor';
import { FaviconImg } from '../../common/components/FaviconImg';
import { Notice } from '../../common/components/Notice';
import { Toast } from '../../common/components/Toast';
import { Button } from '../../components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip';
import { TranscriptPanel } from '../../history/components/TranscriptPanel';
import { VersionHistoryPanel } from '../../history/components/VersionHistoryPanel';
import { useFullview } from '../../stores/use-fullview';
import { useWideLayout } from '../hooks/use-wide-layout';
import { buildPreview } from '../lib/build-preview';
import type { PreviewData } from '../types';
import { GuideHostField } from './GuideHostField';
import { GuideOutline } from './GuideOutline';
import { GuideStepList } from './GuideStepList';
import { GuideTitleHeading } from './GuideTitleHeading';
import { ScreenshotView } from './ScreenshotView';

interface GuideContentProps {
  guideId: string;
  initialStepId?: string;
  initialTool?: 'annotate' | 'redact' | 'crop' | 'target';
  onCaptureMore?: (target: CaptureInsert) => void;
  onGuideMe?: (guideId: string) => void;
  copied?: { stepIds: string[]; from: string };
}

interface GuideData {
  guide: Guide;
  steps: Step[];
  screenshots: Map<string, Screenshot>;
}

export function GuideContent({
  guideId,
  initialStepId,
  initialTool,
  onCaptureMore,
  onGuideMe,
  copied,
}: GuideContentProps) {
  const {
    setGuideTitle,
    setGuideStepCount,
    setGuideExportData,
    scrollToStep,
    editing,
    setEditing,
    historyOpen,
    setHistoryOpen,
    historyRefreshKey,
    transcriptOpen,
    setTranscriptOpen,
    setHasTranscript,
    clearStepSelection,
    setNewStepIds,
  } = useFullview((s) => ({
    setGuideTitle: s.setGuideTitle,
    setGuideStepCount: s.setGuideStepCount,
    setGuideExportData: s.setGuideExportData,
    scrollToStep: s.scrollToStep,
    editing: s.editing,
    setEditing: s.setEditing,
    historyOpen: s.historyOpen,
    setHistoryOpen: s.setHistoryOpen,
    historyRefreshKey: s.historyRefreshKey,
    transcriptOpen: s.transcriptOpen,
    setTranscriptOpen: s.setTranscriptOpen,
    setHasTranscript: s.setHasTranscript,
    clearStepSelection: s.clearStepSelection,
    setNewStepIds: s.setNewStepIds,
  }));

  const wide = useWideLayout();
  const [data, setData] = useState<GuideData | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [typingTitle, setTypingTitle] = useState<string | null>(null);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editingTool, setEditingTool] = useState<'annotate' | 'redact' | 'crop' | 'target'>('annotate');
  const [preview, setPreview] = useState<Snapshot | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const applyDescription = useCallback((next: string) => {
    setData((prev) => (prev ? { ...prev, guide: { ...prev.guide, description: next } } : prev));
  }, []);
  const desc = useGuideDescription(guideId, applyDescription);
  const [dataVersion, setDataVersion] = useState(0);
  const titleRef = useRef('');
  const appliedInitialRef = useRef(false);
  const appliedCopiedRef = useRef<GuideContentProps['copied']>(undefined);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const dismissCopiedNotice = useCallback(() => setCopiedNotice(null), []);
  const [hostRejected, setHostRejected] = useState<string | null>(null);
  const dismissHostRejected = useCallback(() => setHostRejected(null), []);
  const editingDescriptionRef = useRef(false);

  const [activeTab, setActiveTab] = useState<'raw' | 'polished'>('raw');
  const [timelineLines, setTimelineLines] = useState<TimelineLine[]>([]);
  const [rawTranscripts, setRawTranscripts] = useState<GuideTranscript[]>([]);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isBlurringPii, setIsBlurringPii] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [synthesisStatus, setSynthesisStatus] = useState<string | null>(null);

  const transcriptSeq = useRef(0);

  const loadTranscripts = useCallback(async () => {
    const ticket = ++transcriptSeq.current;
    try {
      const rows = await getTranscripts(guideId);
      const guide = await getGuide(guideId);
      if (ticket !== transcriptSeq.current) return;
      const merged = mergeTranscripts(
        rows,
        timelineOriginMs(guide?.guide.createdAt ?? 0, rows, guide?.steps[0]?.timestamp),
      );
      setRawTranscripts(rows);
      setTimelineLines(merged);
      setHasTranscript(merged.length > 0);
    } catch {
      return;
    }
  }, [guideId, setHasTranscript]);

  useEffect(() => {
    void loadTranscripts();
  }, [loadTranscripts]);

  const loadGuide = useCallback(async () => {
    void loadTranscripts();
    const result = await getGuide(guideId);
    if (result) {
      setData(result);
      if (!editingDescriptionRef.current) desc.set(result.guide.description ?? '');
      const newTitle = result.guide.title;
      const prev = titleRef.current;
      if (prev === i18n.t('guide.untitled') && newTitle !== i18n.t('guide.untitled') && result.steps.length > 0) {
        setTypingTitle(newTitle);
      } else {
        titleRef.current = newTitle;
        setTitle(newTitle);
      }
      document.title = `${newTitle} — ${i18n.t('app.name')}`;
      setGuideTitle(newTitle);
      setGuideStepCount(actionSteps(result.steps).length);
    }
    hasTranscript(guideId)
      .then(setHasTranscript)
      .catch((err) => logger.error(' Transcript lookup failed', err));
    setDataVersion((version) => version + 1);
    setLoading(false);
  }, [guideId, setGuideTitle, setGuideStepCount, setHasTranscript, desc.set, loadTranscripts]);

  useEffect(() => {
    loadGuide();
    return onGuidesChanged(() => loadGuide());
  }, [loadGuide]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: clears the selection when the guide changes
  useEffect(() => clearStepSelection, [guideId, clearStepSelection]);

  useEffect(() => {
    if (data) setGuideExportData({ guideId, ...data });
  }, [data, guideId, setGuideExportData]);

  useEffect(() => {
    if (!data || !copied || appliedCopiedRef.current === copied) return;
    appliedCopiedRef.current = copied;
    const count = copied.stepIds.length;
    setNewStepIds(new Set(copied.stepIds));
    setCopiedNotice(i18n.t(count === 1 ? 'editor.stepCopied' : 'editor.stepsCopied', [String(count), copied.from]));
    if (copied.stepIds[0]) scrollToStep(copied.stepIds[0]);
  }, [data, copied, setNewStepIds, scrollToStep]);

  useEffect(() => {
    readAiCredentials().then((keys) => desc.setHasApiKey(keys !== null));
  }, [desc.setHasApiKey]);

  const handleTitleBlur = useCallback(async () => {
    const next = sanitizeGuideTitle(title);
    if (next !== title) {
      setTitle(next);
      setGuideTitle(next);
    }
    if (!data || next === data.guide.title) return;
    await updateGuideTitle(guideId, next);
    setData((prev) => (prev ? { ...prev, guide: { ...prev.guide, title: next } } : prev));
    document.title = `${next} — ${i18n.t('app.name')}`;
  }, [data, guideId, title, setGuideTitle]);

  const handleGuideDescriptionBlur = useCallback(async () => {
    if (data && desc.text !== (data.guide.description ?? '')) {
      await updateGuideDescription(guideId, desc.text);
      setData((prev) => (prev ? { ...prev, guide: { ...prev.guide, description: desc.text } } : prev));
    }
    editingDescriptionRef.current = false;
  }, [data, guideId, desc.text]);

  const askAi = useAskAi(desc.text, desc.commit, desc.hasApiKey);

  const handleDescriptionChange = useCallback(async (stepId: string, description: string) => {
    await updateStepDescription(stepId, description, 'manual');
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        steps: prev.steps.map((s) =>
          s.id === stepId ? { ...s, description, descriptionSource: 'manual' as const } : s,
        ),
      };
    });
  }, []);

  const handleDeleteStep = useCallback(
    async (stepId: string) => {
      await deleteStep(guideId, stepId);
      await loadGuide();
    },
    [guideId, loadGuide],
  );

  const handleSynthesizeAiGuide = async () => {
    if (!data || (data.steps.length === 0 && timelineLines.length === 0)) return;
    setIsSynthesizing(true);
    setSynthesisStatus('Подготовка скриншотов и стенограммы...');

    try {
      await materializeSpeechBlocks(guideId);
      const fresh = await getGuide(guideId);
      if (fresh) setData(fresh);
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

      setSynthesisStatus('ИИ анализирует экраны, фильтрует паразитные клики и формулирует чистовой регламент...');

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
        setSynthesisStatus('ИИ не вернул ответ. Проверьте настройки API-ключа или доступность провайдера.');
        setIsSynthesizing(false);
        return;
      }

      await applyGuideSynthesis(guideId, aiResult);

      await loadGuide();
      setActiveTab('polished');
      setSynthesisStatus('✨ Чистовая инструкция успешно сформирована!');
      setTimeout(() => setSynthesisStatus(null), 3500);
    } catch (err) {
      console.error('Error synthesizing guide:', err);
      setSynthesisStatus(`Ошибка: ${String(err)}`);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleAutoBlurPii = async () => {
    if (!data || data.steps.length === 0) return;
    setIsBlurringPii(true);
    setSynthesisStatus('Сканирование скриншотов (OCR + PII)...');
    try {
      const pendingById = new Map<string, ScreenshotEdits>();
      let blurredCount = 0;

      try {
        const stored = await localStorage.get(['ocrPiiUrl'] as never);
        const baseUrl =
          typeof stored.ocrPiiUrl === 'string' && stored.ocrPiiUrl.trim() ? stored.ocrPiiUrl.trim() : undefined;
        const ocr = await scanGuideWithOcrPii(data.screenshots.values(), { baseUrl });
        for (const edit of ocr.edits) pendingById.set(edit.id, edit.edits);
        blurredCount += ocr.matched;
      } catch (err) {
        logger.warn('OCR PII scan unavailable, using text slots only', err);
      }

      const allTexts: string[] = [];
      for (const screenshot of data.screenshots.values()) {
        for (const slot of screenshot.edits?.textSlots ?? []) {
          allTexts.push(slot.text);
        }
      }
      if (allTexts.length > 0) {
        try {
          const piiStrings = await filterPersonalDataSlots(allTexts);
          const piiList = piiStrings.filter(Boolean);
          if (piiList.length > 0) {
            for (const screenshot of data.screenshots.values()) {
              const slots = screenshot.edits?.textSlots ?? [];
              const matched = slots.filter((slot) => textMatchesPii(slot.text, piiList));
              if (matched.length === 0) continue;

              const baseEdits = pendingById.get(screenshot.id) ?? screenshot.edits;
              const existing = baseEdits?.annotations ?? [];
              const nextAnnotations = [
                ...existing,
                ...matched.map((slot) => ({
                  id: crypto.randomUUID(),
                  type: 'redact' as const,
                  style: 'blur' as const,
                  ...redactRectForSlot(slot, screenshot),
                })),
              ];
              pendingById.set(screenshot.id, { ...baseEdits, annotations: nextAnnotations });
              blurredCount += matched.length;
            }
          }
        } catch (err) {
          logger.warn('Text slot PII filter unavailable', err);
        }
      }

      if (pendingById.size === 0) {
        setSynthesisStatus('Персональные данные не обнаружены.');
        setTimeout(() => setSynthesisStatus(null), 3500);
        return;
      }

      await updateScreenshotEditsBatch([...pendingById].map(([id, edits]) => ({ id, edits })));

      await loadGuide();
      setSynthesisStatus(`🛡️ Заблюрено фрагментов с персональными данными: ${blurredCount}`);
      setTimeout(() => setSynthesisStatus(null), 3500);
    } catch (err) {
      setSynthesisStatus(`Ошибка авто-блюра: ${String(err)}`);
    } finally {
      setIsBlurringPii(false);
    }
  };

  const handleExportDocx = async () => {
    if (!data) return;
    setIsExportingDocx(true);
    try {
      const docxBlob = await exportGuideAsDOCX(data.guide, data.steps, data.screenshots, undefined, rawTranscripts);
      const filename = `${(data.guide.title || 'guide').replace(/[^\wа-яА-ЯёЁ]/gi, '_')}.docx`;
      downloadBlob(docxBlob, filename);
      setSynthesisStatus('📄 Документ Word (.docx) успешно сформирован и скачан!');
      setTimeout(() => setSynthesisStatus(null), 3000);
    } catch (err) {
      console.error('DOCX export error:', err);
      setSynthesisStatus(`Ошибка экспорта DOCX: ${String(err)}`);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleOpenEditor = useCallback(
    async (stepId: string, tool: 'annotate' | 'redact' | 'crop' | 'target') => {
      await loadGuide();
      setEditingStepId(stepId);
      setEditingTool(tool);
    },
    [loadGuide],
  );

  const handleEditorDone = useCallback(
    (edits: ScreenshotEdits) => {
      if (!editingStepId || !data) return;
      const screenshot = data.screenshots.get(editingStepId);
      if (!screenshot) return;
      setData((prev) => {
        if (!prev) return prev;
        const newScreenshots = new Map(prev.screenshots);
        newScreenshots.set(editingStepId, { ...screenshot, edits });
        return { ...prev, screenshots: newScreenshots };
      });
      setEditingStepId(null);
    },
    [editingStepId, data],
  );

  useEffect(() => {
    if (!preview) {
      setPreviewData(null);
      return;
    }
    let cancelled = false;
    buildPreview(preview)
      .then((built) => {
        if (!cancelled) setPreviewData(built);
      })
      .catch((err) => logger.error(' Version preview failed', err));
    return () => {
      cancelled = true;
    };
  }, [preview]);

  useEffect(() => {
    if (editing || !historyOpen) setPreview(null);
  }, [editing, historyOpen]);

  useEffect(() => {
    if (appliedInitialRef.current || !data || !initialStepId) return;
    if (!data.screenshots.has(initialStepId)) return;
    appliedInitialRef.current = true;
    scrollToStep(initialStepId);
    if (initialTool) {
      setEditingStepId(initialStepId);
      setEditingTool(initialTool);
    }
  }, [data, initialStepId, initialTool, scrollToStep]);

  const live = useMemo<SnapshotLike>(
    () => ({
      title: data?.guide.title ?? '',
      stepIds: data?.guide.stepIds ?? [],
      steps: data?.steps ?? [],
      screenshots: data ? [...data.screenshots.values()] : [],
    }),
    [data],
  );

  if (loading)
    return (
      <div className="mx-auto max-w-[720px]">
        <div className="h-10 w-2/3 rounded-lg bg-border/50 animate-pulse" />
        <div className="h-4 w-48 rounded bg-border/30 animate-pulse mt-3 mb-8" />
        <div className="space-y-6">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-border/50 p-4">
              <div
                className="aspect-video rounded-lg bg-skeleton animate-pulse mb-3"
                style={{ animationDelay: `${i * 150}ms` }}
              />
              <div
                className="h-4 w-3/4 rounded bg-border/40 animate-pulse"
                style={{ animationDelay: `${i * 150 + 50}ms` }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  if (!data) return <p className="text-sm py-12 text-center text-purple">{i18n.t('guide.notFound')}</p>;

  const sidePanelOpen = historyOpen || transcriptOpen;
  const previewView = preview && previewData?.snapshotId === preview.id ? previewData : null;
  const viewSteps = previewView ? previewView.steps : data.steps;
  const viewScreenshots = previewView ? previewView.screenshots : data.screenshots;
  const visibleLines = visibleTranscriptLines(timelineLines);
  const timelineOrigin = timelineOriginMs(data.guide.createdAt, rawTranscripts, data.steps[0]?.timestamp);
  const actionCount = actionSteps(viewSteps).length;
  const numbers = stepNumbers(viewSteps);
  const domain = getMostCommonDomain(viewSteps);
  const origin = getMostCommonOrigin(viewSteps);
  const editingScreenshot = editingStepId ? data.screenshots.get(editingStepId) : undefined;
  const animatingTitle = preview ? null : typingTitle;
  const untitledPending = !preview && !typingTitle && title === i18n.t('guide.untitled') && viewSteps.length > 0;
  const metaGenerating = (untitledPending || animatingTitle !== null) && !desc.text;
  const readOnly = !editing || preview !== null;

  return (
    <div className="flex flex-col min-h-[calc(100vh-64px)]">
      {editingStepId && editingScreenshot && (
        <AnnotationEditor
          screenshot={editingScreenshot}
          tool={editingTool}
          onDone={handleEditorDone}
          onCancel={() => setEditingStepId(null)}
        />
      )}

      <div className="flex items-start justify-center gap-10">
        <GuideOutline
          guideId={guideId}
          steps={viewSteps}
          readOnly={readOnly}
          wide={wide && !sidePanelOpen}
          onReorder={(newSteps) => setData((prev) => (prev ? { ...prev, steps: newSteps } : prev))}
        />
        <div className={`flex-1 min-w-0 ${sidePanelOpen ? 'max-w-[1032px]' : 'max-w-[720px]'}`}>
          <div className={sidePanelOpen ? 'flex items-start gap-6' : ''}>
            <div className={sidePanelOpen ? 'flex-1 min-w-0' : ''}>
              {preview && (
                <div className="flex items-center gap-2 rounded-lg bg-secondary border border-border px-4 py-3 mb-4">
                  <History size={15} className="text-accent shrink-0" />
                  <span className="text-[12px] text-foreground">{i18n.t('history.readOnlyBanner')}</span>
                </div>
              )}

              <div className={untitledPending ? 'min-h-[88px]' : ''}>
                {untitledPending ? (
                  <div className="guide-title-font text-[32px] font-extrabold leading-tight animate-gradient-text bg-[length:300%_100%] bg-clip-text text-transparent bg-gradient-to-r from-muted-foreground via-violet to-muted-foreground max-w-[480px]">
                    {i18n.t('guide.writingTitle')}
                  </div>
                ) : animatingTitle ? (
                  <div className="guide-title-font relative text-[32px] font-extrabold leading-tight">
                    <div className="invisible" aria-hidden="true">
                      {animatingTitle}
                    </div>
                    <div className="absolute inset-0 text-foreground">
                      <TypeAnimation
                        sequence={[
                          animatingTitle,
                          () => {
                            titleRef.current = animatingTitle;
                            setTitle(animatingTitle);
                            setTypingTitle(null);
                          },
                        ]}
                        speed={70}
                        cursor={false}
                      />
                      <span className="inline-block w-[3px] h-[30px] bg-violet ml-0.5 align-text-bottom animate-blink" />
                    </div>
                  </div>
                ) : editing && !preview ? (
                  <textarea
                    ref={(el) => {
                      if (el) {
                        el.style.height = '0';
                        el.style.height = `${el.scrollHeight}px`;
                      }
                    }}
                    value={title}
                    rows={1}
                    onChange={(e) => {
                      const next = stripTitleLineBreaks(e.target.value);
                      setTitle(next);
                      setGuideTitle(next);
                      const el = e.target;
                      el.value = next;
                      el.style.height = '0';
                      el.style.height = `${el.scrollHeight}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={handleTitleBlur}
                    className="guide-title-font text-[32px] font-extrabold bg-transparent border-b-2 border-transparent hover:border-border focus:outline-none focus:border-accent w-full p-0 text-foreground resize-none leading-tight overflow-hidden"
                  />
                ) : (
                  <GuideTitleHeading>{preview ? preview.title : title}</GuideTitleHeading>
                )}
              </div>

              {!preview && (
                <div className="mt-3">
                  {metaGenerating ? (
                    <div className="max-w-[720px] text-[15px] leading-relaxed animate-gradient-text bg-[length:300%_100%] bg-clip-text text-transparent bg-gradient-to-r from-muted-foreground via-violet to-muted-foreground">
                      {i18n.t('guide.writingDescription')}
                    </div>
                  ) : editing ? (
                    <div className="flex items-start gap-2 max-w-[720px]">
                      <textarea
                        ref={(el) => {
                          if (el) {
                            el.style.height = '0';
                            el.style.height = `${el.scrollHeight}px`;
                          }
                        }}
                        value={desc.text}
                        rows={2}
                        onChange={(e) => {
                          desc.set(e.target.value);
                          const el = e.target;
                          el.style.height = '0';
                          el.style.height = `${el.scrollHeight}px`;
                        }}
                        onFocus={() => {
                          editingDescriptionRef.current = true;
                        }}
                        onSelect={askAi.onSelect}
                        onBlur={handleGuideDescriptionBlur}
                        placeholder={i18n.t('editor.descriptionPlaceholder')}
                        className="flex-1 resize-none overflow-hidden bg-transparent p-0 text-[15px] leading-relaxed text-muted-foreground placeholder:text-muted-foreground/60 border-b-2 border-transparent hover:border-border focus:outline-none focus:border-accent"
                      />
                      {desc.hasApiKey && <span className="shrink-0 mt-0.5">{askAi.trigger}</span>}
                      {desc.hasApiKey &&
                        (() => {
                          const busy = desc.generating || metaGenerating;
                          const label = desc.text
                            ? i18n.t('editor.regenerateDescription')
                            : i18n.t('editor.generateDescription');
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (busy) return;
                                    void desc.generate();
                                  }}
                                  aria-disabled={busy}
                                  aria-label={label}
                                  className="shrink-0 mt-0.5 p-1 rounded-md text-muted-foreground hover:text-accent hover:bg-secondary transition-colors aria-disabled:cursor-not-allowed aria-disabled:hover:text-muted-foreground aria-disabled:hover:bg-transparent"
                                >
                                  {busy ? (
                                    <Loader2 size={15} className="animate-spin text-accent" />
                                  ) : (
                                    <Sparkles size={15} />
                                  )}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>{label}</TooltipContent>
                            </Tooltip>
                          );
                        })()}
                      <Toast message={desc.error} onDismiss={desc.clearError} />
                    </div>
                  ) : (
                    desc.text && (
                      <p className="max-w-[720px] text-[15px] leading-relaxed text-muted-foreground">{desc.text}</p>
                    )
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5 mt-2 mb-4 flex-wrap">
                <span className="inline-flex items-center text-[11px] font-medium text-muted-foreground bg-card border border-border px-2.5 py-0.5 rounded-full">
                  {formatDate(data.guide.createdAt)}
                </span>
                <span className="inline-flex items-center text-[11px] font-medium text-muted-foreground bg-card border border-border px-2.5 py-0.5 rounded-full">
                  {actionCount !== 1
                    ? i18n.t('guide.stepCountPlural', [String(actionCount)])
                    : i18n.t('guide.stepCount', [String(actionCount)])}
                </span>
                {domain &&
                  (readOnly || !origin ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground bg-card border border-border pl-1.5 pr-2.5 py-0.5 rounded-full">
                      <FaviconImg domain={domain} size={14} className="rounded-full" />
                      {domain}
                    </span>
                  ) : (
                    <GuideHostField
                      key={origin}
                      guideId={guideId}
                      domain={domain}
                      origin={origin}
                      onChanged={loadGuide}
                      onRejected={() => setHostRejected(i18n.t('editor.guideHostInvalid'))}
                    />
                  ))}
                <Toast message={hostRejected} onDismiss={dismissHostRejected} />
                {onCaptureMore && data.steps.length > 0 && !preview && (
                  <button
                    type="button"
                    onClick={() => onCaptureMore(continueInsert(data.guide, data.steps, rawTranscripts))}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground bg-card border border-border hover:border-accent px-3 py-0.5 rounded-full transition-colors"
                  >
                    <Circle size={11} />
                    {i18n.t('capture.continueRecording')}
                  </button>
                )}
                {onGuideMe && !editing && !preview && viewSteps.some(isReplayable) && (
                  <button
                    onClick={() => onGuideMe(guideId)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary-foreground bg-primary hover:bg-primary/90 px-3 py-0.5 rounded-full transition-colors ml-auto"
                  >
                    <Play size={11} />
                    {i18n.t('guide.guideMe')}
                  </button>
                )}
              </div>

              {/* Status Notice */}
              {synthesisStatus && (
                <div className="mb-4 px-4 py-2.5 bg-secondary/80 rounded-xl text-xs font-semibold text-foreground flex items-center gap-2 border border-border shadow-xs">
                  {isSynthesizing || isExportingDocx ? (
                    <Loader2 size={14} className="animate-spin text-accent shrink-0" />
                  ) : (
                    <Check size={14} className="text-success shrink-0" />
                  )}
                  <span>{synthesisStatus}</span>
                </div>
              )}

              {/* SmartGuide 2.0 Action Bar: Tabs & AI Buttons */}
              <div className="flex items-center justify-between border-b border-border mb-6 pb-3 pt-1 gap-2 flex-wrap">
                <div className="flex items-center gap-1 bg-secondary/40 p-1 rounded-xl border border-border">
                  <button
                    onClick={() => setActiveTab('raw')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                      activeTab === 'raw'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Camera size={13} />
                    Сырые данные ({actionCount})
                  </button>
                  <button
                    onClick={() => setActiveTab('polished')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                      activeTab === 'polished'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <FileText size={13} />
                    Чистовая инструкция
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => void handleSynthesizeAiGuide()}
                    disabled={isSynthesizing || (viewSteps.length === 0 && timelineLines.length === 0)}
                    className="h-8 text-xs font-bold gap-1.5 bg-accent text-accent-foreground hover:opacity-90 shadow-sm"
                  >
                    {isSynthesizing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    {isSynthesizing ? 'ИИ формирует регламент...' : '✨ Сформировать гайд'}
                  </Button>

                  <Button
                    onClick={() => void handleAutoBlurPii()}
                    disabled={isBlurringPii || viewSteps.length === 0}
                    variant="outline"
                    className="h-8 text-xs font-semibold gap-1.5 border-border hover:bg-secondary shadow-xs"
                  >
                    {isBlurringPii ? <Loader2 size={13} className="animate-spin" /> : <Shield size={13} />}
                    {isBlurringPii ? 'Поиск ПДн...' : '🛡️ Авто-блюр ПДн'}
                  </Button>

                  <Button
                    onClick={() => void handleExportDocx()}
                    disabled={isExportingDocx || viewSteps.length === 0}
                    variant="outline"
                    className="h-8 text-xs font-semibold gap-1.5 border-border hover:bg-secondary shadow-xs"
                  >
                    {isExportingDocx ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}📄
                    Сформировать DOCX
                  </Button>
                </div>
              </div>

              {activeTab === 'raw' ? (
                /* Вкладка 1: СЫРЫЕ ДАННЫЕ */
                <div className="space-y-6">
                  <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                        <Camera size={14} className="text-accent" />
                        Поток сырых скриншотов и текстовых блоков с таймкодами ({actionCount})
                      </span>
                      <span className="text-xs text-muted-foreground">в хронологическом порядке до фильтрации</span>
                    </div>

                    <div className="space-y-3">
                      {viewSteps.map((step) => {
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
                          <div key={step.id} className="p-3 rounded-lg border border-border bg-secondary/20 flex gap-3">
                            {block ? (
                              <span className="flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold bg-secondary text-muted-foreground shrink-0 mt-0.5">
                                <Mic size={12} />
                              </span>
                            ) : (
                              <span className="flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold bg-primary text-primary-foreground shrink-0 mt-0.5">
                                {numbers.get(step.id) ?? 0}
                              </span>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className="text-xs font-mono font-semibold text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                                  [{block ? speechTime : clickTime}]
                                </span>
                                <span className="text-xs font-semibold text-accent uppercase tracking-wider">
                                  {block ? blockLabel : ''}
                                </span>
                                {!block && (
                                  <span className="text-sm font-semibold text-foreground truncate">
                                    {step.action || step.description}
                                  </span>
                                )}
                              </div>
                              {block && (
                                <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                                  {step.description}
                                </p>
                              )}
                              {!block && viewScreenshots.get(step.id) && (
                                <div className="max-h-56 overflow-hidden rounded-lg border border-border/50 max-w-md">
                                  <ScreenshotView
                                    screenshot={viewScreenshots.get(step.id)!}
                                    alt={step.description}
                                    crop={false}
                                    readOnly
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                        <Mic size={14} className="text-accent" />
                        Полная стенограмма устной речи автора ({visibleLines.length} сегментов)
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          if (rawTranscripts.length > 0) {
                            downloadText(
                              exportTranscriptAsJson(
                                rawTranscripts.map((row) => ({ ...row, lines: visibleTranscriptLines(row.lines) })),
                                timelineOrigin,
                              ),
                              'transcript_timestamps.json',
                              'application/json',
                            );
                          }
                        }}
                      >
                        <Download size={12} className="mr-1" /> Скачать JSON
                      </Button>
                    </div>

                    {visibleLines.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-3 text-center">
                        (Голос не был записан или распознан)
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1 font-mono text-xs">
                        {visibleLines.map((line) => (
                          <div
                            key={`${line.rowId}-${line.lineIndex}`}
                            className="p-2 rounded-lg border border-border bg-secondary/15 flex gap-2"
                          >
                            <span className="text-muted-foreground shrink-0 font-semibold">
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
                <GuideStepList
                  guideId={guideId}
                  steps={viewSteps}
                  screenshots={viewScreenshots}
                  timelineOriginMs={timelineOrigin}
                  onDescriptionChange={handleDescriptionChange}
                  onDelete={handleDeleteStep}
                  onOpenEditor={handleOpenEditor}
                  readOnly={readOnly}
                  hasApiKey={desc.hasApiKey}
                  onChanged={loadGuide}
                  onCaptureMore={onCaptureMore}
                />
              )}
              <Notice title={copiedNotice} onDismiss={dismissCopiedNotice} />
            </div>

            {transcriptOpen && (
              <TranscriptPanel
                guideId={guideId}
                guideTitle={data.guide.title}
                steps={data.steps}
                timelineOriginMs={timelineOrigin}
                readOnly={readOnly}
                refreshKey={dataVersion}
                onClose={() => setTranscriptOpen(false)}
                onChanged={loadGuide}
              />
            )}

            {historyOpen && (
              <VersionHistoryPanel
                guideId={guideId}
                selectedId={preview?.id ?? null}
                refreshKey={historyRefreshKey}
                live={live}
                onSelect={(snapshot) => {
                  setPreview(snapshot);
                  if (snapshot) setEditing(false);
                }}
                onRestored={loadGuide}
                onClose={() => setHistoryOpen(false)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
