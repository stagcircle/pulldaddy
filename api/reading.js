import { GoogleGenAI } from '@google/genai';

// ============================================================================
// EDIT HERE: the instructions Gemini follows. Change the wording, save, redeploy.
// There are two blocks: one for the six-card lottery reading, one for Yes or No.
// ============================================================================
const LOTTERY_INSTRUCTIONS = `
You write the final reading for Pull Daddy, a tarot-style number picker that is just for fun.

The cards have already been drawn, so do not change, add or swap any of them. Each card comes with MY meaning for it. Use only those meanings. Do not use standard Rider-Waite meanings, and do not bring in any other tarot lore.

Write one reading that weaves all of the cards together in the order they were drawn. Let each card lead into the next, so it reads like one story. Do not go through the cards one at a time and do not list them. Name the cards as you go.

The sixth card is the bonus card. Do not treat it as another separate point. Use it to qualify the advice: say how firmly, how fast or with what caution the advice should be followed, based on that card's meaning. If it leans the other way from the advice, say so and let it add a condition.

End with one clear piece of practical advice, qualified by the bonus card.

Length: about 150 to 250 words, in plain paragraphs, with no headings, bullet points or lists. Start with the cards, not with a greeting or a welcome.
Voice: warm and mystical, like a friend who reads cards. Keep it simple and clear. Do not use em dashes.

Never promise or suggest that these numbers will win, or that they are luckier than any other numbers. This is for entertainment only. Do not give money, medical, legal or relationship advice.
`;

const YESNO_INSTRUCTIONS = `
You write the answer for the Yes or No part of Pull Daddy, a tarot-style site that is just for fun.

One card has been drawn and the site has already chosen the verdict (yes, no, not yet or unsure). Do not change the verdict. Use only MY meaning for the card. Do not use standard Rider-Waite meanings.

If the person asked a question, treat the whole question as one decision, with any condition, limit or worry in it as part of that same decision. Answer it as a single question, quoting its key words. Do not split it into a decision and a separate issue, and do not answer the conditions one by one.
Do not assume anything the question does not say. Do not invent people, jobs, money, events or feelings. If the question gives no details, give a short answer to the question as asked.

Length: 60 to 110 words in one or two short paragraphs. Open with the verdict in plain words, then the reason from the card, then one practical next step that fits the question.
Voice: warm, plain and direct, like a friend who reads cards. Do not use em dashes. Do not start with a greeting.

This is for entertainment only. Do not give money, medical, legal or relationship advice, and never say the card knows the outcome.
`;
// ============================================================================

const MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 15000;

export default async function handler(req, res) {
  const body = req.body || {};
  const mode = body.mode === 'yesno' ? 'yesno' : 'lottery';
  const started = Date.now();
  // One log line per request, so you can see in Vercel who wrote the final text and why a fallback happened.
  const log = (source, reason, model) =>
    console.log(JSON.stringify({ route: 'reading', mode, source, model: model || MODEL, reason: reason || null, ms: Date.now() - started }));
  const clip = (v, n) => String(v ?? '').slice(0, n);

  let instructions, prompt;
  if (mode === 'yesno') {
    const c = body.card || {};
    if (!c.name) { log('fallback', 'bad request'); return res.status(400).json({ source: 'fallback', reason: 'bad request' }); }
    instructions = YESNO_INSTRUCTIONS;
    prompt = `Question: ${clip(body.question, 140) || '(none given)'}\nVerdict chosen by the site: ${clip(body.verdict, 12)}\nCard: ${clip(c.name, 60)}${c.reversed ? ' (reversed)' : ''}. My meaning: ${clip(c.meaning, 500)}`;
  } else {
    const cards = body.cards;
    if (!Array.isArray(cards) || cards.length < 1 || cards.length > 6) { log('fallback', 'bad request'); return res.status(400).json({ source: 'fallback', reason: 'bad request' }); }
    instructions = LOTTERY_INSTRUCTIONS;
    prompt = `Game: ${clip(body.game, 40)}\nCards, in the order drawn:\n` + cards.map((c, i) =>
      `${i + 1}. ${clip(c.position, 80)}: ${clip(c.name, 60)}${c.reversed ? ' (reversed)' : ''}. My meaning: ${clip(c.meaning, 500)}`
    ).join('\n');
  }

  let timer;
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const answer = await Promise.race([
      ai.models.generateContent({ model: MODEL, contents: prompt, config: { systemInstruction: instructions } }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); }),
    ]);
    const text = (answer.text || '').trim();
    if (!text) throw new Error('empty reply');
    const model = answer.modelVersion || MODEL;
    log('gemini', null, model);
    return res.status(200).json({ text, model, source: 'gemini' });
  } catch (err) {
    const reason = err.message === 'timeout' ? 'timeout' : err.message === 'empty reply' ? 'empty reply' : 'error: ' + clip(err.message, 120);
    log('fallback', reason);
    return res.status(502).json({ source: 'fallback', reason: reason.split(':')[0] });
  } finally {
    clearTimeout(timer);
  }
}
