// Drafts note/prescription/lab request from a transcript. Server key only.
// No diagnosis or drug recommendations: it structures what the doctor said; doctor edits and signs.
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.AI_PROVIDER_API_KEY) {
    return res.status(200).json({ demo: true,
      note: 'Follow-up visit. Morning readings still high per patient. Review in one month.',
      medicines: [{ name: 'Metformin', dose: '1000 mg', frequency: 'twice daily' }], labTest: 'HbA1c' });
  }
  return res.status(501).json({ error: 'AI provider not wired yet (Stage 3)' });
}
