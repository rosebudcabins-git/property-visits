import admin from 'firebase-admin'
import Anthropic from '@anthropic-ai/sdk'
import { computeCostUsd } from './lib/pricing.js'

// =====================================================================
// The single server-side function. It:
//   1. verifies the caller's Firebase ID token (rejects anonymous callers)
//   2. makes the ONE Anthropic call in the app (the tour recap)
//   3. logs token usage + cost to the top-level `usage_log` collection
//
// Server-only env vars (set in Netlify, never in client code):
//   ANTHROPIC_API_KEY          - the Anthropic key
//   FIREBASE_SERVICE_ACCOUNT   - Admin SDK service-account JSON (one line)
//   RECAP_MODEL (optional)     - Claude model id; defaults to claude-haiku-4-5
// =====================================================================

const MODEL = process.env.RECAP_MODEL || 'claude-haiku-4-5'

// Initialize the Admin SDK once per warm instance.
function getAdmin() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set')
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) })
  }
  return admin
}

export default async (request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  // 1) Verify the Firebase ID token. No valid token -> 401.
  const authHeader = request.headers.get('authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) return json({ error: 'Missing bearer token' }, 401)

  let agentId
  try {
    const decoded = await getAdmin().auth().verifyIdToken(token)
    agentId = decoded.uid
  } catch {
    return json({ error: 'Invalid or expired token' }, 401)
  }

  // 2) Read the tour payload (stops/notes/ratings). Stubbed content is fine
  //    in Phase 1 — the point is to exercise the call + logging path.
  let payload
  try {
    payload = await request.json()
  } catch {
    payload = {}
  }
  const stops = Array.isArray(payload.stops) ? payload.stops : []
  const feature = payload.feature || 'tour_recap'

  // 3) The one Anthropic call. Plain messages.create (no thinking/effort so
  //    the same code works whether RECAP_MODEL is Haiku, Sonnet, or Opus).
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  let message
  try {
    message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 400, // bounds cost; recap is a short prose summary
      messages: [{ role: 'user', content: buildPrompt(payload.clientName, stops) }],
    })
  } catch (e) {
    return json({ error: 'Anthropic call failed: ' + e.message }, 502)
  }

  const summary = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()

  // 4) Log usage + cost. Admin SDK bypasses Firestore rules, so this writes
  //    even though `usage_log` denies all client access.
  const inputTokens = message.usage?.input_tokens ?? 0
  const outputTokens = message.usage?.output_tokens ?? 0
  const costUsd = computeCostUsd(MODEL, inputTokens, outputTokens)

  try {
    await getAdmin()
      .firestore()
      .collection('usage_log')
      .add({
        agentId,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        feature,
        model: MODEL,
        inputTokens,
        outputTokens,
        costUsd,
      })
  } catch (e) {
    // Never fail the user's request over a logging hiccup; surface in logs.
    console.error('usage_log write failed:', e)
  }

  return json({ summary, model: MODEL, usage: { inputTokens, outputTokens, costUsd } })
}

// The recap SUMMARIZES a completed tour for the agent. It deliberately does
// NOT score, rank, or number the homes, and does not tell the client what to
// buy — that is a product principle, not an oversight.
const RATING_WORDS = { love: 'loved it', maybe: 'was unsure', pass: 'passed on it' }

function buildPrompt(clientName, stops) {
  const who = clientName || 'the client'
  if (!stops.length) {
    return `Write one friendly sentence noting that no homes were toured yet with ${who}.`
  }
  const lines = stops.map((s) => {
    const reaction = s.rating ? RATING_WORDS[s.rating] || s.rating : 'no reaction recorded'
    return `- ${s.address} (${reaction})` + (s.note ? `: "${s.note}"` : '')
  })
  return [
    `You are helping a real-estate agent debrief after a home-showing tour with their client, ${who}.`,
    `Write a short recap of about 120-180 words, addressed to the AGENT (not the client).`,
    `Cover, in plain language:`,
    `- which homes ${who} responded most positively to, and which least;`,
    `- any recurring themes across the notes (e.g. natural light, noise, layout, price, condition);`,
    `- end with ONE concrete suggested follow-up action for the agent.`,
    `Write in prose paragraphs only. Do NOT score, rank, rate, or assign any number to a home.`,
    `Do NOT tell the client what to buy. Summarize what happened — don't decide for them.`,
    ``,
    `Tour stops, in the order they were shown:`,
    ...lines,
  ].join('\n')
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
