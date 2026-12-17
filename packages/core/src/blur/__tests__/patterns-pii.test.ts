// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESETS, PRESET_LABELS, type PresetKey, patternsFor, sensitiveSpans } from '../patterns';

const regexFor = (kind: PresetKey, text: string): RegExpExecArray | null => {
  const [re] = patternsFor([kind]);
  re!.lastIndex = 0;
  return re!.exec(text);
};

describe('extended preset coverage', () => {
  const keys: PresetKey[] = [
    'email',
    'phone',
    'ssn',
    'creditCard',
    'ipAddress',
    'macAddress',
    'inn',
    'kpp',
    'fullName',
    'companyName',
    'secretKey',
    'address',
  ];

  it('has a label and an enabled-by-default decision for every key', () => {
    for (const key of keys) {
      expect(PRESET_LABELS[key]).toBeTruthy();
      expect(typeof DEFAULT_PRESETS[key]).toBe('boolean');
    }
  });

  it('produces a regex for every key', () => {
    expect(patternsFor(keys)).toHaveLength(keys.length);
  });
});

describe('fullName regex', () => {
  it('matches a full three-part Russian name', () => {
    expect(regexFor('fullName', 'Клиент: Иванов Иван Иванович')?.[0]).toBe('Иванов Иван Иванович');
  });

  it('matches a name with initials', () => {
    expect(regexFor('fullName', 'Иванов И.И.')).not.toBeNull();
  });

  it('matches hyphenated surnames', () => {
    expect(regexFor('fullName', 'Смирнов-Волконский Пётр Сергеевич')).not.toBeNull();
  });

  it('does not match a two-word menu label', () => {
    expect(regexFor('fullName', 'Виды наклеек')).toBeNull();
    expect(regexFor('fullName', 'Доставка и оплата')).toBeNull();
    expect(regexFor('fullName', 'Вход в личный кабинет')).toBeNull();
  });
});

describe('companyName regex', () => {
  it('matches common Russian legal forms', () => {
    expect(regexFor('companyName', 'ООО «Ромашка»')).not.toBeNull();
    expect(regexFor('companyName', 'ЗАО Северный Ветер')).not.toBeNull();
    expect(regexFor('companyName', 'ИП Иванов Иван Иванович')).not.toBeNull();
  });

  it('does not match ordinary words', () => {
    expect(regexFor('companyName', 'Настройки')).toBeNull();
  });
});

describe('inn and kpp regexes', () => {
  it('matches 10- and 12-digit tax ids', () => {
    expect(regexFor('inn', 'ИНН 7701234567')?.[0]).toBe('7701234567');
    expect(regexFor('inn', '770123456789')).not.toBeNull();
  });

  it('matches a kpp', () => {
    expect(regexFor('kpp', 'КПП 770101001')?.[0]).toBe('770101001');
  });
});

describe('secretKey regex', () => {
  it('matches provider key shapes', () => {
    expect(regexFor('secretKey', 'sk-abcdefghijklmnopqrstuvwxyz012345')).not.toBeNull();
  });
});

describe('address regex', () => {
  it('matches a street with a house number', () => {
    const hit = regexFor('address', 'Москва, м. Перово, Зеленый проспект, 5/12, стр. 1');
    expect(hit).not.toBeNull();
    expect(hit![0]).toContain('Зеленый проспект');
    expect(hit![0]).toContain('5/12');
  });

  it('matches the street-first form', () => {
    expect(regexFor('address', 'ул. Ленина, д. 10')?.[0]).toContain('Ленина');
  });

  it('does not match ordinary phrases', () => {
    expect(regexFor('address', 'Откройте раздел Доставка и оплата')).toBeNull();
    expect(regexFor('address', 'Настройка доставки')).toBeNull();
  });
});

describe('cross-node evidence', () => {
  it('finds a name spread over inline tags via a joined run', () => {
    const [fullName] = patternsFor(['fullName']);
    const run = 'Иванов Иван Иванович';
    const spans = sensitiveSpans(run, [fullName!]);
    expect(spans).toHaveLength(1);
    expect(run.slice(spans[0]!.start, spans[0]!.end)).toBe('Иванов Иван Иванович');
  });
});
