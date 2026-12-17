export type PresetKey =
  | 'email'
  | 'phone'
  | 'ssn'
  | 'creditCard'
  | 'ipAddress'
  | 'macAddress'
  | 'inn'
  | 'kpp'
  | 'fullName'
  | 'companyName'
  | 'secretKey'
  | 'address';

export type PiiPresetKey = PresetKey;

export const PRESET_LABELS: Record<PresetKey, string> = {
  email: 'Электронная почта',
  phone: 'Телефоны',
  ssn: 'Номер страхового свидетельства',
  creditCard: 'Банковская карта',
  ipAddress: 'IP-адрес',
  macAddress: 'MAC-адрес',
  inn: 'ИНН',
  kpp: 'КПП',
  fullName: 'ФИО',
  companyName: 'Название компании',
  secretKey: 'Пароль / ключ',
  address: 'Почтовый адрес',
};

export const PII_PRESET_LABELS: Record<PiiPresetKey, string> = PRESET_LABELS;

export const DEFAULT_PRESETS: Record<PresetKey, boolean> = {
  email: true,
  phone: true,
  ssn: false,
  creditCard: true,
  ipAddress: false,
  macAddress: false,
  inn: true,
  kpp: true,
  fullName: true,
  companyName: true,
  secretKey: true,
  address: true,
};

export const DEFAULT_PII_PRESETS: Record<PiiPresetKey, boolean> = DEFAULT_PRESETS;

const OCTET = String.raw`(?:25[0-5]|2[0-4]\d|[01]\d\d|\d\d?)`;
const GAP = String.raw`[\s.-]?`;
const PHONE_SHAPES = [
  String.raw`\+\d{1,3}${GAP}\(?\d{2,5}\)?${GAP}\d{3,4}${GAP}\d{2,4}${GAP}\d{0,4}`,
  String.raw`\b8${GAP}\(?\d{3}\)?${GAP}\d{3}${GAP}\d{2}${GAP}\d{2}`,
  String.raw`\b0\d{1,4}${GAP}\d{3,4}${GAP}\d{3,4}`,
  String.raw`\(\d{3}\)${GAP}\d{3}${GAP}\d{4}`,
  String.raw`\b\d{3}[\s.-]\d{3}[\s.-]\d{4}`,
  String.raw`\b\d{10,11}`,
];

const NAME_WORD = '[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?';
const HOUSE_TAIL = String.raw`(?:\s*,\s*(?:д\.?\s*)?\d{1,4}(?:[\/\-ст]+\d{0,4})?)*(?:\s*,\s*стр\.?\s*\d+)?`;
const STREET_AFTER = String.raw`(?:улица|проспект|переулок|бульвар|шоссе|проезд|набережная|просп\.?)`;
const STREET_BEFORE = String.raw`(?:улица|ул\.|проспект|просп\.|пр-т|переулок|пер\.|бульвар|бул\.|шоссе|ш\.|проезд|набережная)`;

const SHAPES: Record<PresetKey, { source: string; caseless?: true }> = {
  email: { source: String.raw`\b[\w.%+-]+@[a-z\d.-]+\.[a-z]{2,}\b`, caseless: true },
  phone: { source: `(?:${PHONE_SHAPES.join('|')})\\b` },
  ssn: { source: String.raw`\b\d\d\d-?\d\d-?\d\d\d\d\b` },
  creditCard: { source: String.raw`\b\d(?:[ -]*?\d){12}\d{0,6}\b` },
  ipAddress: { source: String.raw`\b(?:${OCTET}\.){3}${OCTET}\b` },
  macAddress: { source: String.raw`\b[\da-f]{2}(?:[-:][\da-f]{2}){5}\b`, caseless: true },
  inn: { source: String.raw`\b(?:\d{10}|\d{12})\b` },
  kpp: { source: String.raw`\b\d{4}[\dA-Z]{2}\d{3}\b` },
  fullName: {
    source: String.raw`(?:${NAME_WORD}\s+){2}${NAME_WORD}|${NAME_WORD}\s+[А-ЯЁ]\.\s*[А-ЯЁ]\.`,
  },
  companyName: { source: String.raw`(?:ООО|ОАО|ЗАО|ПАО|АО|ИП)\s+[«"']?[^»"'\n]{2,40}[»"']?` },
  secretKey: { source: String.raw`\b(?:sk-[a-zA-Z0-9_-]{16,}|ghp_[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b` },
  address: { source: `${NAME_WORD}\\s+${STREET_AFTER}${HOUSE_TAIL}|${STREET_BEFORE}\\s+${NAME_WORD}${HOUSE_TAIL}` },
};

export function patternsFor(kinds: readonly PresetKey[]): RegExp[] {
  return kinds
    .filter((kind) => kind in SHAPES)
    .map((kind) => new RegExp(SHAPES[kind].source, SHAPES[kind].caseless ? 'gi' : 'g'));
}

export const piiPatternsFor = patternsFor;

export interface TextSpan {
  start: number;
  end: number;
}

export function sensitiveSpans(text: string, patterns: readonly RegExp[]): TextSpan[] {
  const hits: TextSpan[] = [];
  for (const pattern of patterns) {
    const re = pattern.flags.includes('g') ? pattern : new RegExp(pattern.source, `${pattern.flags}g`);
    re.lastIndex = 0;
    for (const hit of text.matchAll(re)) {
      hits.push({ start: hit.index, end: hit.index + hit[0].length });
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const joined: TextSpan[] = [];
  for (const hit of hits) {
    const open = joined.at(-1);
    if (open && hit.start <= open.end) open.end = Math.max(open.end, hit.end);
    else joined.push({ ...hit });
  }
  return joined;
}
