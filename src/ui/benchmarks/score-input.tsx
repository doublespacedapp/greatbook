import { useState } from 'react'

import { type ScoreFormat, parseScore, scoreText } from '@/domain/compute'

import { Input } from '../components/ui/input'

type Props = {
  value: number
  format: ScoreFormat
  onChange: (value: number) => void
  className?: string
  'aria-label': string
}

// A box holding one score that belongs to a benchmark's setup: where a range starts.
//
// It keeps what is being typed apart from the number it stands for. A plain number could
// be written straight back on every key, but a time cannot: "7:" on the way to "7:30" is
// not a time, and a box that showed only what parsed would never let the colon be typed.
// So the text is the teacher's while the box has the keyboard, every reading of it that
// is a score is passed up as it is typed, and leaving the box shows the score as the rest
// of the app writes it.
export function ScoreInput({ value, format, onChange, className, ...rest }: Props) {
  const [typing, setTyping] = useState<string | undefined>(undefined)
  return (
    <Input
      {...rest}
      value={typing ?? scoreText(value, format)}
      inputMode={format === 'time' ? 'text' : 'decimal'}
      className={className}
      onChange={(e) => {
        setTyping(e.target.value)
        const parsed = parseScore(e.target.value, format)
        if (parsed.isOk()) onChange(parsed.value)
      }}
      onBlur={() => {
        setTyping(undefined)
      }}
    />
  )
}
