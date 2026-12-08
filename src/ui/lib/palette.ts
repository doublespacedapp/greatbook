// Subject colors: the validated categorical order from the data visualization
// guidance, colorblind-checked as a set in this order. A teacher can pick any other
// color from the picker.

export const subjectPalette: readonly string[] = [
  '#2a78d6',
  '#eb6834',
  '#1baf7a',
  '#eda100',
  '#e87ba4',
  '#008300',
  '#4a3aa7',
  '#e34948',
]

export const elementarySubjects: readonly { name: string; symbol: string }[] = [
  { name: 'Math', symbol: '➗' },
  { name: 'Reading', symbol: '📖' },
  { name: 'Writing', symbol: '✏️' },
  { name: 'Science', symbol: '🔬' },
]

export function nextSubjectColor(used: readonly string[]): string {
  return (
    subjectPalette.find((c) => !used.includes(c)) ??
    subjectPalette[used.length % subjectPalette.length] ??
    '#2a78d6'
  )
}
