// One-tap 3-way rating: love / maybe / pass. Deliberately not a numeric scale —
// faster to tap and it avoids faking precision (consistent with the non-scoring
// recap). Tapping the active option again clears it.
const OPTIONS = [
  { value: 'love', label: 'Love', icon: '💚' },
  { value: 'maybe', label: 'Maybe', icon: '🤔' },
  { value: 'pass', label: 'Pass', icon: '👎' },
]

export default function RatingControl({ value, onChange }) {
  return (
    <div className="rating">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          className={'rating-btn' + (value === o.value ? ' active ' + o.value : '')}
          onClick={() => onChange(value === o.value ? null : o.value)}
        >
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  )
}
