const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// ============ PROXY: Pikud HaOref Alerts ============
// Try multiple sources in case one is blocked
const ALERT_URLS = [
  {
    url: 'https://www.oref.org.il/WarningMessages/alert/alerts.json',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      'Referer': 'https://www.oref.org.il/',
      'Accept': 'application/json',
      'Accept-Language': 'he',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  },
  {
    url: 'https://api.tzevaadom.co.il/notifications',
    headers: { 'Accept': 'application/json' }
  }
];

async function tryFetchAlerts() {
  for (const source of ALERT_URLS) {
    try {
      const response = await fetch(source.url, {
        headers: source.headers,
        signal: AbortSignal.timeout(4000)
      });

      const text = await response.text();
      const clean = text.replace(/^\uFEFF/, '').trim();

      // Check if we got HTML instead of JSON (blocked)
      if (clean.startsWith('<') || clean.startsWith('<!')) {
        continue; // Try next source
      }

      if (!clean || clean.length < 3) {
        return { active: false, data: [], source: source.url };
      }

      const data = JSON.parse(clean);

      // Check if it's actually alert data
      if (data && (Array.isArray(data) ? data.length > 0 : (data.data || data.title || data.id))) {
        return { active: true, data, source: source.url };
      }

      return { active: false, data: [], source: source.url };
    } catch (err) {
      // Try next source
      continue;
    }
  }
  return null; // All sources failed
}

app.get('/api/alerts', async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store');

  const result = await tryFetchAlerts();
  if (result) {
    res.json(result);
  } else {
    // All sources failed — return no alerts (not an error, just can't reach)
    res.json({ active: false, data: [], source: 'none', note: 'All alert sources unreachable' });
  }
});

// ============ PROXY: Alert history from oref ============
app.get('/api/alerts/history', async (req, res) => {
  try {
    const response = await fetch('https://www.oref.org.il/WarningMessages/alert/History/AlertsHistory.json', {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://www.oref.org.il/',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(5000)
    });
    const text = await response.text();
    const clean = text.replace(/^\uFEFF/, '').trim();
    if (clean.startsWith('<')) {
      return res.json([]);
    }
    const data = JSON.parse(clean);
    res.json(data);
  } catch (err) {
    res.json([]);
  }
});

// ============ PROXY: Sefaria Tehillim ============
app.get('/api/tehillim/:chapter', async (req, res) => {
  try {
    const chapter = parseInt(req.params.chapter);
    if (isNaN(chapter) || chapter < 1 || chapter > 150) {
      return res.status(400).json({ error: 'Invalid chapter (1-150)' });
    }

    // Try Sefaria API v2 format
    const response = await fetch(
      `https://www.sefaria.org/api/texts/Psalms.${chapter}?lang=he`,
      {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'TehillimAlerts/1.0'
        },
        signal: AbortSignal.timeout(8000)
      }
    );

    const data = await response.json();
    let verses = [];

    if (data.he) {
      verses = Array.isArray(data.he) ? data.he : [data.he];
    } else if (data.text) {
      verses = Array.isArray(data.text) ? data.text : [data.text];
    } else if (data.versions && data.versions.length > 0) {
      verses = data.versions[0].text || [];
    }

    // Clean HTML tags
    verses = verses.map(v => (typeof v === 'string') ? v.replace(/<[^>]*>/g, '') : '');

    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.json({ chapter, verses });
  } catch (err) {
    console.error('Sefaria fetch error:', err.message);
    res.status(502).json({ error: 'Failed to fetch psalm' });
  }
});

// SPA fallback (must be last)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Tehillim Alerts server running on port ${PORT}`);
});
