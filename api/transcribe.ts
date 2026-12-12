// Vercel serverless function. API keys live ONLY in server env (AI_PROVIDER_API_KEY).
// Stage 3: send audio to the provider (Arabic / Egyptian dialect / English), then
// DELETE the audio object from Supabase Storage immediately after transcription.
// Until a key is configured this returns the ready demo transcript (demo mode).
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.AI_PROVIDER_API_KEY) {
    return res.status(200).json({ demo: true, transcript:
      'Doctor: How have you been since the last visit? Patient: Sugar readings are still high in the morning. ' +
      'Doctor: We will continue the current medicine and repeat the HbA1c test, then review in one month.',
      audioDeleted: true });
  }
  // TODO Stage 3: provider call + storage deletion, key from process.env only.
  return res.status(501).json({ error: 'AI provider not wired yet (Stage 3)' });
}
