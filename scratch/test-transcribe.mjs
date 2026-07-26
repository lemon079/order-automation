/**
 * Exercises the Gemini STT half of the voice-note pipeline against a real
 * audio file, bypassing the Twilio download (which needs a live message).
 *
 *   node scratch/test-transcribe.mjs <path-to-audio> [mime]
 */
import fs from 'fs'; import path from 'path'; import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const file = process.argv[2];
const mime = process.argv[3] || 'audio/wav';
if (!file || !fs.existsSync(file)) { console.error('usage: node scratch/test-transcribe.mjs <audio> [mime]'); process.exit(1); }

const PROMPT = `Transcribe this voice message exactly as spoken.

Rules:
- If the speaker uses Urdu or a mix of Urdu and English, write it in ROMAN URDU (Latin letters), never Urdu script. Example: "do panadol chahiye" not "دو پیناڈول چاہیے".
- If the speaker uses English, write plain English.
- Preserve product names, quantities, numbers and addresses exactly as said.
- Do NOT answer, summarise, translate, or add commentary. Output only the transcription.
- If there is no intelligible speech, output exactly: [NO_SPEECH]`;

const model = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
const bytes = fs.readFileSync(file);
console.log(`audio: ${file} (${(bytes.length/1024).toFixed(1)} KB, ${mime})`);
console.log(`model: ${model}`);

const t0 = Date.now();
const res = await fetch(
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GOOGLE_API_KEY}`,
  { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({
      contents:[{ role:'user', parts:[ {text:PROMPT}, {inlineData:{mimeType:mime, data:bytes.toString('base64')}} ]}],
      generationConfig:{ temperature:0, maxOutputTokens:1024 },
    })});

if (!res.ok) { console.error(`❌ HTTP ${res.status}`); console.error((await res.text()).slice(0,500)); process.exit(1); }
const body = await res.json();
const text = body?.candidates?.[0]?.content?.parts?.map(p=>p?.text??'').join('').trim();
console.log(`elapsed: ${Date.now()-t0}ms`);
console.log(`\n📝 transcript: "${text}"`);
