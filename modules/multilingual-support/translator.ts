import en from '../../localization/en/common.json' with { type: 'json' };
import kn from '../../localization/kn/common.json' with { type: 'json' };
import hi from '../../localization/hi/common.json' with { type: 'json' };
import ta from '../../localization/ta/common.json' with { type: 'json' };
import te from '../../localization/te/common.json' with { type: 'json' };
import ml from '../../localization/ml/common.json' with { type: 'json' };
import type { SupportedLocale } from '../../shared/types/domain.ts';

type Dictionary = typeof en;

const DICTS: Record<SupportedLocale, Dictionary> = { en, kn, hi, ta, te, ml };

export function getLocaleDictionary(locale: SupportedLocale = 'en'): Dictionary {
  return DICTS[locale] ?? en;
}

export function t(locale: SupportedLocale, dotPath: string): string {
  const dict = getLocaleDictionary(locale);
  const parts = dotPath.split('.');
  let cur: unknown = dict;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return dotPath;
    }
  }
  return typeof cur === 'string' ? cur : dotPath;
}
