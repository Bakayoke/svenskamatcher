/** Pitch details SvFF appends to the venue name, e.g. "Grimsta IP 1" or "Ilanda IP A-plan". */
const PITCH_SUFFIX = new RegExp(
  '[\\s,-]+(?:' +
    [
      'konstgräs(?:plan(?:en)?)?',
      'naturgräs',
      'gräs(?:plan)?',
      'kg',
      'huvud(?:arena|plan)(?:n|en)?',
      '[a-k]\\d?(?:-plan(?:en)?)?',
      'k-?\\d+',
      'p\\d+',
      'plan(?:\\s*\\d+)?[a-z]?',
      '\\d+[a-z]?',
      '\\d+m?v\\d+m?|\\d+m\\d+|\\d+-manna',
    ].join('|') +
    ')$',
  'i',
)

/** Venue name without pitch number, letter, surface or parenthesis. */
export function cleanVenueName(name: string): string {
  let out = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  for (;;) {
    const next = out.replace(PITCH_SUFFIX, '').replace(/[\s,]+$/, '')
    if (!next || next === out) return out
    out = next
  }
}

/** Names to try in order: whole venue, then the last comma part (usually the town). */
export function venueSearchNames(name: string): string[] {
  const cleaned = cleanVenueName(name)
  const last = cleaned.split(',').pop()!.trim()
  return [...new Set([cleaned, last])].filter((n) => n.length >= 2)
}

/** True for sports grounds, false for plain towns. */
export function looksLikeVenue(name: string): boolean {
  return (
    cleanVenueName(name) !== name.replace(/\s+/g, ' ').trim() ||
    /(?:vallen|planen|parken|arena|stadion|hallen|\sip|\svall|idrottsplats)$/i.test(name.trim())
  )
}
