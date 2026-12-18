/** The key used to compare option labels: Unicode-normalized, trimmed and case-folded. */
export function labelKey(label: string): string {
  return label.normalize('NFC').trim().toLocaleLowerCase()
}
