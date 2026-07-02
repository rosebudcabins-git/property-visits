import { auth } from '../firebase'

// Calls the Netlify serverless function to generate a tour recap.
//
// The current agent's Firebase ID token is sent in the Authorization header
// so the function can verify the caller server-side BEFORE making the (billed)
// Anthropic call. The Anthropic key lives only on the server — never here.
export async function generateRecap(payload) {
  const user = auth.currentUser
  if (!user) throw new Error('Not signed in')

  const token = await user.getIdToken()
  const res = await fetch('/.netlify/functions/tour-recap', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Recap failed (${res.status}): ${text}`)
  }
  return res.json()
}
