import { checkOcrPiiHealth, pullOcrModel, saveOcrConfig } from '@clickflow/core/blur/ocr-pii/api';
import { DEFAULT_OCR_PII_URL } from '@clickflow/core/blur/ocr-pii/client';
import type { OcrBackend, OcrPiiHealth } from '@clickflow/core/blur/ocr-pii/types';
import { i18n, localStorage } from '@clickflow/core/env';
import { Shield } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SettingsCard } from '../../common/components/SettingsCard';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

interface OcrSettingsProps {
  onChange?: (patch: Record<string, unknown>) => void;
}

export function OcrSettings({ onChange }: OcrSettingsProps) {
  const [url, setUrl] = useState(DEFAULT_OCR_PII_URL);
  const [backend, setBackend] = useState<OcrBackend>('ocria-nano');
  const [language, setLanguage] = useState('rus+eng');
  const [tessdataPath, setTessdataPath] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [cacheDir, setCacheDir] = useState('');
  const [piiModelDir, setPiiModelDir] = useState('');
  const [health, setHealth] = useState<OcrPiiHealth | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [licenseAccepted, setLicenseAccepted] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    localStorage
      .get([
        'ocrPiiUrl',
        'ocrPiiBackend',
        'ocrPiiLanguage',
        'ocrPiiTessdataPath',
        'ocrPiiServerUrl',
        'ocrPiiCacheDir',
        'ocrPiiPiiModelDir',
      ] as never)
      .then((stored: Record<string, unknown>) => {
        const nextUrl =
          typeof stored.ocrPiiUrl === 'string' && stored.ocrPiiUrl.trim() ? stored.ocrPiiUrl : DEFAULT_OCR_PII_URL;
        setUrl(nextUrl);
        if (stored.ocrPiiBackend === 'tesseract' || stored.ocrPiiBackend === 'server') {
          setBackend(stored.ocrPiiBackend);
        }
        if (typeof stored.ocrPiiLanguage === 'string' && stored.ocrPiiLanguage.trim())
          setLanguage(stored.ocrPiiLanguage);
        if (typeof stored.ocrPiiTessdataPath === 'string') setTessdataPath(stored.ocrPiiTessdataPath);
        if (typeof stored.ocrPiiServerUrl === 'string') setServerUrl(stored.ocrPiiServerUrl);
        if (typeof stored.ocrPiiCacheDir === 'string') setCacheDir(stored.ocrPiiCacheDir);
        if (typeof stored.ocrPiiPiiModelDir === 'string') setPiiModelDir(stored.ocrPiiPiiModelDir);
        void checkOcrPiiHealth(nextUrl).then(setHealth);
      });
  }, []);

  const save = (key: string, value: string) => {
    void localStorage.set({ [key]: value } as never);
    onChange?.({ [key]: value });
  };

  const refresh = async () => {
    setHealth(await checkOcrPiiHealth(url));
  };

  const applyConfig = async () => {
    setApplying(true);
    setStatus(null);
    try {
      await saveOcrConfig(url, {
        backend,
        language,
        tessdata_path: tessdataPath,
        server_url: serverUrl,
        cache_dir: cacheDir,
        pii_model_dir: piiModelDir,
      });
      setStatus(i18n.t('ocr.applied'));
      setHealth(await checkOcrPiiHealth(url));
    } catch (error) {
      setStatus(i18n.t('ocr.applyFailed', [error instanceof Error ? error.message : String(error)]));
    } finally {
      setApplying(false);
    }
  };

  const downloadModel = async () => {
    setDownloading(true);
    setStatus(null);
    try {
      const result = await pullOcrModel(url, { spec: 'ocria-nano', acceptLicense: true });
      setStatus(i18n.t('ocr.downloaded', [result.installed]));
      setConfirmOpen(false);
      setLicenseAccepted(false);
      setHealth(await checkOcrPiiHealth(url));
    } catch (error) {
      setStatus(i18n.t('ocr.downloadFailed', [error instanceof Error ? error.message : String(error)]));
    } finally {
      setDownloading(false);
    }
  };

  const online = health !== null && health.status === 'ok';
  const statusKey = health === null ? 'ocr.statusOffline' : online ? 'ocr.statusOnline' : 'ocr.statusDegraded';

  return (
    <SettingsCard icon={Shield} title={i18n.t('ocr.title')} hint={i18n.t('ocr.hint')}>
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.serviceUrl')}</label>
          <Input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              save('ocrPiiUrl', e.target.value);
            }}
            placeholder={DEFAULT_OCR_PII_URL}
            className="h-8 text-[13px] rounded-lg border-border"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">{i18n.t('ocr.serviceHint')}</p>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.backend')}</label>
          <select
            value={backend}
            onChange={(e) => {
              const next = e.target.value as OcrBackend;
              setBackend(next);
              save('ocrPiiBackend', next);
            }}
            className="w-full h-8 rounded-lg border border-border bg-transparent px-2 text-[13px] text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="ocria-nano">{i18n.t('ocr.backendOcria')}</option>
            <option value="tesseract">{i18n.t('ocr.backendTesseract')}</option>
            <option value="server">{i18n.t('ocr.backendServer')}</option>
          </select>
          <p className="mt-1 text-[11px] text-muted-foreground">{i18n.t('ocr.alternativesHint')}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.language')}</label>
            <Input
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                save('ocrPiiLanguage', e.target.value);
              }}
              placeholder="rus+eng"
              className="h-8 text-[13px] rounded-lg border-border"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.tessdataPath')}</label>
            <Input
              value={tessdataPath}
              onChange={(e) => {
                setTessdataPath(e.target.value);
                save('ocrPiiTessdataPath', e.target.value);
              }}
              placeholder="C:\\Program Files\\Tesseract-OCR\\tessdata"
              className="h-8 text-[13px] rounded-lg border-border"
            />
          </div>
        </div>

        {backend === 'server' && (
          <div>
            <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.serverUrl')}</label>
            <Input
              value={serverUrl}
              onChange={(e) => {
                setServerUrl(e.target.value);
                save('ocrPiiServerUrl', e.target.value);
              }}
              placeholder="http://127.0.0.1:9000/ocr"
              className="h-8 text-[13px] rounded-lg border-border"
            />
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.cacheDir')}</label>
          <Input
            value={cacheDir}
            onChange={(e) => {
              setCacheDir(e.target.value);
              save('ocrPiiCacheDir', e.target.value);
            }}
            placeholder="C:\\Users\\you\\.cache\\clickflow"
            className="h-8 text-[13px] rounded-lg border-border"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">{i18n.t('ocr.cacheDirHint')}</p>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">{i18n.t('ocr.piiModelDir')}</label>
          <Input
            value={piiModelDir}
            onChange={(e) => {
              setPiiModelDir(e.target.value);
              save('ocrPiiPiiModelDir', e.target.value);
            }}
            placeholder="tools\\ocr-pii\\models\\pii-small"
            className="h-8 text-[13px] rounded-lg border-border"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">{i18n.t('ocr.piiModelHint')}</p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-foreground">{i18n.t('ocr.status')}</p>
            <p className={`text-[11px] ${online ? 'text-success' : 'text-muted-foreground'}`}>{i18n.t(statusKey)}</p>
            {health && (
              <p className="text-[10px] text-muted-foreground font-mono truncate">
                {i18n.t('ocr.statusBackend')}: {health.ocr_backend ?? '—'} · {i18n.t('ocr.statusModel')}:{' '}
                {health.ocr_model_installed
                  ? i18n.t('ocr.statusModelReady')
                  : health.ocr_backend === 'ocria-nano'
                    ? i18n.t('ocr.statusModelMissing')
                    : i18n.t('ocr.statusModelReady')}
              </p>
            )}
          </div>
          <Button variant="outline" size="sm" className="h-7 text-xs shrink-0" onClick={() => void refresh()}>
            {i18n.t('ocr.refresh')}
          </Button>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          disabled={applying}
          onClick={() => void applyConfig()}
        >
          {applying ? i18n.t('ocr.applying') : i18n.t('ocr.apply')}
        </Button>

        <div className="rounded-lg border border-border px-2.5 py-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-foreground">{i18n.t('ocr.downloadTitle')}</p>
            {!confirmOpen && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs shrink-0"
                disabled={downloading}
                onClick={() => setConfirmOpen(true)}
              >
                {downloading ? i18n.t('ocr.downloading') : i18n.t('ocr.downloadButton')}
              </Button>
            )}
          </div>
          <p className="text-[10.5px] text-muted-foreground leading-snug">{i18n.t('ocr.downloadHint')}</p>
          {confirmOpen && (
            <div className="space-y-2 border-t border-border pt-2">
              <label className="flex items-start gap-2 text-[11px] text-foreground">
                <input
                  type="checkbox"
                  checked={licenseAccepted}
                  onChange={(e) => setLicenseAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>{i18n.t('ocr.downloadConfirm')}</span>
              </label>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  disabled={!licenseAccepted || downloading}
                  onClick={() => void downloadModel()}
                >
                  {downloading ? i18n.t('ocr.downloading') : i18n.t('ocr.downloadButton')}
                </Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setConfirmOpen(false)}>
                  {i18n.t('common.cancel')}
                </Button>
              </div>
            </div>
          )}
        </div>

        {status && <p className="text-[11px] text-muted-foreground">{status}</p>}
      </div>
    </SettingsCard>
  );
}
