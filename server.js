const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// ============ PROXY: Pikud HaOref Alerts ============
app.get('/api/alerts', async (req, res) => {
  try {
    const response = await fetch('https://www.oref.org.il/WarningMessages/alert/alerts.json', {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://www.oref.org.il/',
        'Accept': 'application/json',
        'Accept-Language': 'he'
      },
      signal: AbortSignal.timeout(5000)
    });

    const text = await response.text();
    // Remove BOM if present
    const clean = text.replace(/^\uFEFF/, '').trim();

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store');

    if (!clean || clean.length < 3) {
      // No active alerts
      res.json({ active: false, data: [] });
    } else {
      const data = JSON.parse(clean);
      res.json({ active: true, data: data });
    }
  } catch (err) {
    console.error('Alert fetch error:', err.message);
    res.status(502).json({ error: 'Failed to fetch alerts', message: err.message });
  }
});

// ============ PROXY: Alert history from oref ============
app.get('/api/alerts/history', async (req, res) => {
  try {
    const response = await fetch('https://www.oref.org.il/WarningMessages/alert/History/AlertsHistory.json', {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://www.oref.org.il/',
        'Accept': 'application/json'
      },
      signal: AbortSignal.timeout(5000)
    });
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Failed to fetch history' });
  }
});

// ============ PROXY: Sefaria Tehillim ============
app.get('/api/tehillim/:chapter', async (req, res) => {
  try {
    const chapter = parseInt(req.params.chapter);
    if (isNaN(chapter) || chapter < 1 || chapter > 150) {
      return res.status(400).json({ error: 'Invalid chapter (1-150)' });
    }

    const response = await fetch(
      `https://www.sefaria.org/api/texts/Psalms.${chapter}?language=he&versionTitle=Tanach+with+Ta%27amei+Hamikra`,
      {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(8000)
      }
    );

    const data = await response.json();
    let verses = [];

    if (data.he) {
      verses = Array.isArray(data.he) ? data.he : [data.he];
    } else if (data.versions && data.versions.length > 0) {
      verses = data.versions[0].text || [];
    }

    // Clean HTML tags
    verses = verses.map(v => v.replace(/<[^>]*>/g, ''));

    res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache 24h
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
