import { useEffect, useRef, useState } from 'react'

// Browser-native speech-to-text (free, client-side, no paid service, no
// Anthropic). Falls back to a plain typed box where SpeechRecognition is
// unavailable (best support is Chrome) — note-taking is never blocked.
const SR =
  typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null
export const speechSupported = !!SR

export default function VoiceNote({ value, onSave }) {
  const [text, setText] = useState(value || '')
  const [listening, setListening] = useState(false)
  const [usedVoice, setUsedVoice] = useState(false)
  const [saved, setSaved] = useState(false)
  const recRef = useRef(null)

  useEffect(() => {
    setText(value || '')
  }, [value])

  const toggle = () => {
    if (!SR) return
    if (listening) {
      recRef.current?.stop()
      return
    }
    const rec = new SR()
    rec.lang = 'en-US'
    rec.interimResults = false
    rec.continuous = true
    rec.onresult = (e) => {
      let chunk = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        chunk += e.results[i][0].transcript
      }
      if (chunk.trim()) {
        setText((t) => (t ? t + ' ' : '') + chunk.trim())
        setUsedVoice(true)
      }
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
  }

  const save = async () => {
    await onSave(text.trim(), usedVoice ? 'voice' : 'typed')
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="voicenote">
      <textarea
        placeholder={speechSupported ? 'Type, or tap the mic to dictate…' : 'Type a note…'}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="voicenote-actions">
        {speechSupported && (
          <button
            type="button"
            className={'mic' + (listening ? ' listening' : '')}
            onClick={toggle}
          >
            {listening ? '● Stop dictation' : '🎤 Dictate'}
          </button>
        )}
        <button type="button" onClick={save}>
          Save note
        </button>
        {saved && <span className="muted">Saved ✓</span>}
        {!speechSupported && (
          <span className="muted">Voice input isn’t supported here — typing works.</span>
        )}
      </div>
    </div>
  )
}
