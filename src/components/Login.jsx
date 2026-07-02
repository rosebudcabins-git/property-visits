import { useState } from 'react'
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth'
import { auth, googleProvider } from '../firebase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [error, setError] = useState(null)

  const google = async () => {
    setError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (e) {
      setError(e.message)
    }
  }

  const emailPw = async (e) => {
    e.preventDefault()
    setError(null)
    try {
      if (mode === 'signup') {
        await createUserWithEmailAndPassword(auth, email, password)
      } else {
        await signInWithEmailAndPassword(auth, email, password)
      }
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="login card">
      <h1>Tour Manager</h1>
      <p className="muted">
        Sign in — each account is a private, isolated agent workspace.
      </p>

      <button className="google" onClick={google}>
        Continue with Google
      </button>

      <div className="divider">or</div>

      <form onSubmit={emailPw}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password (min 6 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button type="submit">
          {mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <button
        className="link"
        onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}
      >
        {mode === 'signup'
          ? 'Have an account? Sign in'
          : 'New here? Create an account'}
      </button>

      {error && <div className="error">{error}</div>}
    </div>
  )
}
