const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');

const app = express();
app.use(cors());

let browserPromise = null;

async function getBrowser() {
  if (!browserPromise) {
    console.log('🌐 Chromium başlatılıyor...');
    browserPromise = puppeteer.launch({
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--single-process',
        '--no-zygote'
      ],
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: chromium.headless
    });
    console.log('✅ Chromium hazır');
  }
  return browserPromise;
}

app.get('/', (req, res) => res.send('StreamFinder Proxy çalışıyor ✅'));
app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/fetch', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).send('url parametresi gerekli');

  let page;
  try {
    console.log('📥 Çekiliyor:', url);
    const browser = await getBrowser();
    page = await browser.newPage();

    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await page.setViewport({ width: 1366, height: 768 });

    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    for (let i = 0; i < 40; i++) {
      const title = await page.title().catch(() => '');
      const isChallenge = /just a moment|attention required|checking your browser|bir dakika/i.test(title);
      if (!isChallenge) break;
      await new Promise(r => setTimeout(r, 1000));
    }

    await new Promise(r => setTimeout(r, 2000));

    const html = await page.content();
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
    console.log('✅ Alındı:', url, '(', html.length, 'byte )');
  } catch (e) {
    console.error('❌ Hata:', e.message);
    res.status(500).send('Proxy hatası: ' + e.message);
  } finally {
    if (page) await page.close().catch(() => {});
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log('✅ Proxy çalışıyor, port:', PORT);
});
