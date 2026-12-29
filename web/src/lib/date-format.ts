// dateFormat is a kept Intl.DateTimeFormat: making one takes about a
// millisecond on a phone, and a board reads the date once for every card.
const kept = new Map<string, Intl.DateTimeFormat>();

export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = kept.get(key);
  if (!f) kept.set(key, (f = new Intl.DateTimeFormat(locale, options)));
  return f;
}
