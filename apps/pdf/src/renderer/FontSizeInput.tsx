import { useState } from 'react'

interface FontSizeInputProps {
  className?: string
  min: number
  max: number
  value: number
  onChange: (value: number) => void
}

/**
 * A number field that can be cleared and retyped. What is being typed stays as
 * text; only sizes within the range are reported while typing. Leaving the field
 * clamps an out-of-range number and restores the current size if it is empty.
 */
export function FontSizeInput({ className, min, max, value, onChange }: FontSizeInputProps) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className={className}
      type="number"
      min={min}
      max={max}
      value={draft ?? value}
      onChange={(e) => {
        const text = e.target.value
        setDraft(text)
        const size = Number(text)
        if (text !== '' && size >= min && size <= max) onChange(size)
      }}
      onBlur={() => {
        if (draft) onChange(Math.min(max, Math.max(min, Number(draft))))
        setDraft(null)
      }}
    />
  )
}
