import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u)
      setLoading(false)
      if (u) {
        // Upsert this agent's profile doc at /agents/{uid}. The Firestore
        // rules only allow this when uid === agentId, so a successful write
        // is itself proof the isolation boundary is working.
        try {
          await setDoc(
            doc(db, 'agents', u.uid),
            {
              email: u.email,
              displayName: u.displayName ?? null,
              lastLogin: serverTimestamp(),
            },
            { merge: true },
          )
        } catch (e) {
          console.error('Could not write agent profile:', e)
        }
      }
    })
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, logout: () => signOut(auth) }}>
      {children}
    </AuthContext.Provider>
  )
}
