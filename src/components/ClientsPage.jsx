import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { createClient, listClients } from '../lib/clients'
import { deleteClient } from '../lib/visits'

export default function ClientsPage({ onOpenClient, onImportCsv }) {
  const { user } = useAuth()
  const [clients, setClients] = useState([])
  const [form, setForm] = useState({ name: '', email: '', phone: '', buyBoxNotes: '' })
  const [busy, setBusy] = useState(false)

  const refresh = async () => setClients(await listClients(user.uid))
  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid])

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setBusy(true)
    try {
      await createClient(user.uid, form)
      setForm({ name: '', email: '', phone: '', buyBoxNotes: '' })
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (e, c) => {
    e.stopPropagation()
    if (
      !window.confirm(
        `Delete ${c.name}? This also removes their shortlist links, tours, and showing notes. This cannot be undone.`,
      )
    )
      return
    await deleteClient(user.uid, c.id)
    await refresh()
  }

  return (
    <div className="grid">
      <div className="card">
        <h2>New client</h2>
        <form onSubmit={submit}>
          <input
            placeholder="Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <textarea
            placeholder="Buy-box notes (optional)"
            value={form.buyBoxNotes}
            onChange={(e) => setForm({ ...form, buyBoxNotes: e.target.value })}
          />
          <button disabled={busy} type="submit">
            {busy ? 'Saving…' : 'Add client'}
          </button>
        </form>
        <hr />
        <button className="secondary" onClick={onImportCsv}>
          ⬆ Import MLS CSV
        </button>
      </div>

      <div className="card">
        <h2>Your clients ({clients.length})</h2>
        {clients.length === 0 && <p className="muted">No clients yet.</p>}
        <ul className="list">
          {clients.map((c) => (
            <li key={c.id} className="clickable" onClick={() => onOpenClient(c)}>
              <strong>{c.name}</strong>
              <span className="muted">{c.email || c.phone || ''}</span>
              <button className="mini-danger" onClick={(e) => remove(e, c)} title="Delete client">
                ✕
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
