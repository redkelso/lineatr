const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.resolve(__dirname, '..');

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(ROOT, { extensions: ['html'] }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, provider: process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'none' });
});

app.get('/api/variants', async (req, res) => {
  const { book, chapter } = req.query;
  if(!book || !chapter) return res.status(400).json({ error: 'book and chapter are required' });
  if(!process.env.ANTHROPIC_API_KEY){
    return res.json({
      variants: [],
      provider: 'none',
      warning: 'ANTHROPIC_API_KEY is not set. Live variant search is unavailable until the key is configured.'
    });
  }

  try {
    const bible = require(path.join(ROOT, 'bible-data.js'));
    void bible;
  } catch (_err) {
    // ignore - browser bundle uses bible-data.js directly. Backend does not need to parse it.
  }

  try {
    const verses = getChapterText(book, Number(chapter));
    const plainText = verses.map(v => `${v.verse}. ${v.text}`).join('\n');
    const prompt = `You are a biblical textual criticism research agent. Search the web for documented manuscript variants for ${book} chapter ${chapter} in the KJV passage below. Prefer scholarly or reference-quality sources. Focus on exact KJV phrases when possible.\n\nPassage:\n${plainText}\n\nReturn ONLY raw JSON with this shape:\n{"variants":[{"verse":1,"phrase":"exact KJV phrase","severity":"red|orange|yellow","summary":"one sentence","reading":"likely earliest or alternate reading","details":"why the variant matters","witnesses":["witness 1"],"academicSource":"specific source name","sourceUrl":"https://..."}]}\n\nRules:\n- Only include variants with some public web support.\n- Use red for major theological or substantial textual shifts, orange for moderate meaning changes, yellow for minor variants.\n- Keep the list concise and useful.\n- If no meaningful findings exist, return {"variants":[]}.`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
        max_tokens: 2200,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if(!response.ok){
      const body = await response.text();
      return res.status(502).json({ error: `Anthropic API error ${response.status}`, details: body.slice(0, 500) });
    }

    const data = await response.json();
    const raw = (data.content || []).map(block => block.text || '').join('').trim();
    const parsed = parseJsonObject(raw);
    const variants = Array.isArray(parsed?.variants) ? parsed.variants : [];
    return res.json({ variants, provider: 'anthropic' });
  } catch (err) {
    return res.status(500).json({ error: 'variant search failed', details: String(err.message || err) });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Bible app running at http://localhost:${PORT}`);
});

function parseJsonObject(raw){
  const cleaned = String(raw || '').replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if(start === -1 || end === -1) return { variants: [] };
  return JSON.parse(cleaned.slice(start, end + 1));
}

function getChapterText(book, chapter){
  const data = requireFromBrowserBundle(path.join(ROOT, 'bible-data.js'));
  const chapters = data.KJV_BIBLE?.[book];
  if(!chapters) throw new Error(`Book not found: ${book}`);
  const ch = chapters[chapter] || chapters[String(chapter)];
  if(!ch) throw new Error(`Chapter not found: ${book} ${chapter}`);
  return Object.keys(ch).map(Number).sort((a,b)=>a-b).map(v => ({ verse: v, text: ch[v] || ch[String(v)] }));
}

function requireFromBrowserBundle(file){
  const fs = require('fs');
  const vm = require('vm');
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: file });
  return sandbox.window;
}
