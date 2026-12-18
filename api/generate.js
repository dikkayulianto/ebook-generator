// api/generate.js (Node serverless function di Vercel)
const { Redis } = require('@upstash/redis');
const crypto = require('node:crypto');

const FREE_LIMIT = Number(process.env.FREE_DAILY_LIMIT || 2);
const GLOBAL_CAP = Number(process.env.GLOBAL_DAILY_CAP || 300);

const DOC_TYPE_ALIASES = {
  buku: 'buku',
  buku_siswa: 'buku',
  modul: 'modul',
  modul_ajar: 'modul',
  sas: 'sas',
  soal_sas: 'sas'
};

const CTA_BY_TYPE = {
  sas: 'https://lynk.id/bahanajarbuguru',
  modul: 'https://lynk.id/bahanajarbuguru',
  buku: 'https://lynk.id/bahanajarbuguru'
};

const DOC_LABELS = {
  sas: 'Contoh Soal SAS (5 Soal PG + Kunci)',
  modul: 'Contoh Modul Ajar (Bagian 1–3 dari 8)',
  buku: 'Contoh Buku Siswa (1 Bab)'
};

const GRADES = [1, 2, 3, 4, 5, 6];

function todayWIB() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function hashIp(ip) {
  return crypto
    .createHash('sha256')
    .update(ip + String(process.env.IP_HASH_SALT || ''))
    .digest('hex')
    .slice(0, 24);
}

async function verifyTurnstile(token, ip) {
  if (!token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      secret: process.env.TURNSTILE_SECRET,
      response: String(token),
      remoteip: ip
    })
  });
  if (!r.ok) return false;
  const j = await r.json();
  return j.success === true;
}

function cleanText(s, max) {
  return String(s || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, max).trim();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function markdownToSafeHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  const inlineFormat = (txt) => {
    let safe = escapeHtml(txt);
    safe = safe.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    safe = safe.replace(/\*(.+?)\*/g, '<em>$1</em>');
    return safe;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    if (/^###\s+/.test(line)) {
      closeList();
      out.push(`<h3>${inlineFormat(line.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeList();
      out.push(`<h2>${inlineFormat(line.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeList();
      out.push(`<h1>${inlineFormat(line.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inlineFormat(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else {
      closeList();
      out.push(`<p>${inlineFormat(line)}</p>`);
    }
  }
  closeList();
  return out.join('\n');
}

function renderFreePreviewHtml({ type, grade, semester, chapter, topic, content }) {
  const title = `${DOC_LABELS[type]} — PAI & Budi Pekerti Kelas ${grade} SD (Semester ${semester})`;
  const bodyHtml = markdownToSafeHtml(content);

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Georgia, "Times New Roman", serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 24px 32px;
      line-height: 1.65;
      font-size: 13.5px;
      position: relative;
    }
    .watermark-layer {
      position: fixed;
      inset: 0;
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
      overflow: hidden;
    }
    .watermark-text {
      transform: rotate(-32deg);
      font-family: Arial, sans-serif;
      font-size: 32px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: rgba(185, 28, 28, 0.14);
      text-align: center;
      white-space: nowrap;
      border: 3px solid rgba(185, 28, 28, 0.14);
      padding: 10px 24px;
    }
    .doc-header {
      border-bottom: 2px solid #166534;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .doc-badge {
      display: inline-block;
      font-family: Arial, sans-serif;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #991b1b;
      background: #fef2f2;
      border: 1px solid #fecaca;
      padding: 3px 8px;
      border-radius: 4px;
      margin-bottom: 8px;
    }
    h1 { font-size: 18px; margin: 4px 0; color: #052e16; }
    h2 { font-size: 15px; margin: 16px 0 6px; color: #14532d; }
    h3 { font-size: 14px; margin: 12px 0 4px; color: #0f172a; }
    p { margin: 6px 0; }
    ul { margin: 6px 0 10px 20px; padding: 0; }
    li { margin: 4px 0; }
    .meta {
      font-family: Arial, sans-serif;
      font-size: 12px;
      color: #475569;
    }
    .doc-footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      font-family: Arial, sans-serif;
      font-size: 11.5px;
      color: #475569;
    }
  </style>
</head>
<body>
  <div class="watermark-layer" aria-hidden="true">
    <div class="watermark-text">DRAF PRATINJAU - bahanajarbuguru.my.id</div>
  </div>
  <header class="doc-header">
    <div class="doc-badge">DRAF PRATINJAU GRATIS</div>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">Topik: ${escapeHtml(topic)}${type === 'modul' ? ` &bull; Bab ${chapter}` : ''} &bull; Mengacu pada Keputusan Kepala BKPDM Nomor 020 Tahun 2026</div>
  </header>
  <main>
    ${bodyHtml}
  </main>
  <footer class="doc-footer">
    Hasil AI adalah draf. Guru wajib memeriksa ulang, terutama ayat, doa, dan hadis.
  </footer>
</body>
</html>`;
}

// Prompt gratis sengaja meminta hasil lebih sedikit (hemat biaya + tidak bisa diambil penuh)
function buildPrompt({ type, grade, semester, chapter, topic }) {
  const base =
    `Kamu penyusun perangkat ajar PAI dan Budi Pekerti untuk SD Kelas ${grade}, Semester ${semester}, ` +
    `mengacu pada Keputusan Kepala BKPDM Nomor 020 Tahun 2026 (Kemendikdasmen). ` +
    `Gunakan bahasa sederhana sesuai usia siswa. Jangan mengarang ayat/hadis; jika ragu, tulis "[periksa kembali]". `;

  if (type === 'sas') {
    return base + `Buat 5 soal pilihan ganda contoh beserta kunci jawaban. Topik: ${topic}.`;
  }
  if (type === 'modul') {
    return base + `Buat 3 bagian pertama modul ajar Bab ${chapter} (Cover/Identitas, Capaian & Sarana, Rangkuman Materi). Topik: ${topic}.`;
  }
  return base + `Buat 1 bab contoh buku siswa untuk topik: ${topic}.`;
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '',
      freeDailyLimit: FREE_LIMIT
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  const missingEnv = [
    'GEMINI_API_KEY',
    'TURNSTILE_SECRET',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'IP_HASH_SALT'
  ].filter((k) => !process.env[k]);

  if (missingEnv.length > 0) {
    return res.status(503).json({
      error: 'SERVER_NOT_CONFIGURED',
      message: 'Konfigurasi server generator belum lengkap di environment Vercel.'
    });
  }

  const redis = Redis.fromEnv();
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const b = req.body || {};

  // 1) Validasi input
  const rawType = String(b.type || b.mode || '');
  const type = DOC_TYPE_ALIASES[rawType];
  const grade = Number(b.grade);
  if (!type || !GRADES.includes(grade)) {
    return res.status(400).json({ error: 'BAD_INPUT' });
  }

  const params = {
    type,
    grade,
    semester: Number(b.semester) === 2 ? 2 : 1,
    chapter: Math.min(5, Math.max(1, Number(b.chapter || b.chapterNumber) || 1)),
    topic: cleanText(b.topic || b.chapterTitle || b.customNotes || b.subject, 120) || 'Pendidikan Agama Islam dan Budi Pekerti'
  };

  // 2) Captcha
  if (!(await verifyTurnstile(b.turnstileToken, ip))) {
    return res.status(403).json({ error: 'CAPTCHA_FAILED' });
  }

  // 3) Batas harian global
  const day = todayWIB();
  const globalCount = await redis.incr(`global:${day}`);
  if (globalCount === 1) await redis.expire(`global:${day}`, 90000);
  if (globalCount > GLOBAL_CAP) {
    return res.status(429).json({ error: 'DAILY_CAP_REACHED' });
  }

  // 4) Batas per pengunjung
  const key = `lim:${day}:${hashIp(ip)}`;
  const used = await redis.incr(key);
  if (used === 1) await redis.expire(key, 90000);
  if (used > FREE_LIMIT) {
    return res.status(429).json({
      error: 'LIMIT_REACHED',
      remaining: 0,
      cta: CTA_BY_TYPE[type] || 'https://lynk.id/bahanajarbuguru'
    });
  }

  // 5) Panggil Gemini (key hanya di server)
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(params) }] }],
        generationConfig: { maxOutputTokens: 2000 }
      })
    }
  );

  if (!r.ok) {
    return res.status(502).json({ error: 'AI_UNAVAILABLE' });
  }

  const data = await r.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const htmlOutput = renderFreePreviewHtml({ ...params, content: text });

  return res.status(200).json({
    tier: 'free',
    remaining: Math.max(0, FREE_LIMIT - used),
    limit: FREE_LIMIT,
    watermark: 'DRAF PRATINJAU - bahanajarbuguru.my.id',
    cta: CTA_BY_TYPE[type] || 'https://lynk.id/bahanajarbuguru',
    content: text,
    htmlOutput
  });
};
