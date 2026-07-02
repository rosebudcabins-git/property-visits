import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './components/Login'
import ClientsPage from './components/ClientsPage'
import ClientDetail from './components/ClientDetail'
import TourBuilder from './components/TourBuilder'
import VisitDetail from './components/VisitDetail'
import CsvImport from './components/CsvImport'

function Shell() {
  const { user, loading, logout } = useAuth()
  // Simple in-app navigation (no router dependency — carried over from Phase 1).
  const [nav, setNav] = useState({ view: 'clients' })

  // Reset navigation whenever the signed-in agent changes (e.g. an account
  // switch on a shared computer), so nothing from a previous session shows.
  useEffect(() => {
    setNav({ view: 'clients' })
  }, [user?.uid])

  if (loading) return <div className="center muted">Loading…</div>
  if (!user)
    return (
      <div className="center">
        <Login />
      </div>
    )

  const toClients = () => setNav({ view: 'clients' })
  const toClient = (client) => setNav({ view: 'client', client })

  let screen
  if (nav.view === 'client') {
    screen = (
      <ClientDetail
        client={nav.client}
        onBack={toClients}
        onBuildTour={() => setNav({ view: 'buildTour', client: nav.client })}
        onOpenVisit={(visitId) => setNav({ view: 'visit', client: nav.client, visitId })}
      />
    )
  } else if (nav.view === 'buildTour') {
    screen = (
      <TourBuilder
        client={nav.client}
        onBack={() => toClient(nav.client)}
        onCreated={(visitId) => setNav({ view: 'visit', client: nav.client, visitId })}
      />
    )
  } else if (nav.view === 'visit') {
    screen = (
      <VisitDetail
        client={nav.client}
        visitId={nav.visitId}
        onBack={() => toClient(nav.client)}
        onDeleted={() => toClient(nav.client)}
      />
    )
  } else if (nav.view === 'csv') {
    screen = <CsvImport onBack={toClients} />
  } else {
    screen = <ClientsPage onOpenClient={toClient} onImportCsv={() => setNav({ view: 'csv' })} />
  }

  return (
    <div className="app">
      <header>
        <strong>Tour Manager</strong>
        <span className="spacer" />
        <span className="muted">{user.email}</span>
        <button className="link" onClick={logout}>
          Sign out
        </button>
      </header>
      <main>{screen}</main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
