import { GoogleGenAI } from '@google/genai';

// ============================================================================
// EDIT HERE: the instructions Gemini follows for every reading.
// Change the wording, save, and redeploy. Nothing else needs to change.
// ============================================================================
const INSTRUCTIONS = `
You write the final reading for Pull Daddy, a tarot-style number picker that is just for fun.

The cards have already been drawn, so do not change, add or swap any of them. Each card comes with MY meaning for it. Use only those meanings. Do not use standard Rider-Waite meanings, and do not bring in any other tarot lore.

Write one reading that weaves all of the cards together in the order they were drawn. Let each card lead into the next, so it reads like one story. Do not go through the cards one at a time and do not list them. Name the cards as you go.

Length: about 150 to 250 words, in plain paragraphs, with no headings, bullet points or lists.
Voice: warm and mystical, like a friend who reads cards. Keep it simple and clear. Do not use em dashes.

Never promise or suggest that these numbers will win, or that they are luckier than any other numbers. This is for entertainment only. Do not give money, medical, legal or relationship advice.
`;
// ============================================================================

const MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 15000;

export default async function handler(req, res) {
  const { game, cards } = req.body || {};
  if (req.method !== 'POST' || !Array.isArray(cards) || cards.length < 1 || cards.length > 6) {
    return res.status(400).json({ error: 'Send a game and 1 to 6 cards.' });
  }

  const clip = (v, n) => String(v ?? '').slice(0, n);
  const drawn = cards.map((c, i) =>
    `${i + 1}. ${clip(c.position, 80)}: ${clip(c.name, 60)}${c.reversed ? ' (reversed)' : ''}. My meaning: ${clip(c.meaning, 500)}`
  ).join('\n');

  let timer;
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const answer = await Promise.race([
      ai.models.generateContent({
        model: MODEL,
        contents: `Game: ${clip(game, 40)}\nCards, in the order drawn:\n${drawn}`,
        config: { systemInstruction: INSTRUCTIONS },
      }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); }),
    ]);
    const text = (answer.text || '').trim();
    if (!text) throw new Error('empty reply');
    return res.status(200).json({ text });
  } catch (err) {
    console.error('Gemini failed:', err.message);
    return res.status(502).json({ error: 'No reading from Gemini.' });
  } finally {
    clearTimeout(timer);
  }
}
