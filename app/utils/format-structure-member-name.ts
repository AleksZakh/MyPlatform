/** Compact display only. The directory supplies surname first; never mutate stored names. */
export function formatStructureMemberName(value: string | null | undefined): string {
  const name = value?.trim() ?? ''
  const parts = name.split(/\s+/u)
  if (parts.length < 2 || parts.length > 3) return name

  // Keep unexpected formats (e.g. login-only names) without inventing initials.
  const word = /^\p{L}+(?:[-’']\p{L}+)*$/u
  const initial = /^\p{L}\.?$/u
  if (!word.test(parts[0]!)) return name
  if (parts.length === 2 && /^\p{L}\.\p{L}\.$/u.test(parts[1]!)) {
    return `${parts[0]} ${parts[1]!.toLocaleUpperCase('ru-RU')}`
  }
  if (parts.slice(1).some(part => !word.test(part) && !initial.test(part))) return name

  return `${parts[0]} ${parts.slice(1).map(part => `${Array.from(part)[0]!.toLocaleUpperCase('ru-RU')}.`).join('')}`
}
