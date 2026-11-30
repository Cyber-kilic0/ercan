const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');

const app = express();
app.use(cors());

let browserPromise = null;

async function launchBrowser() {
  console.log('🌐 Chromium başlatılıyor...');
  const execPath = await chromium.executablePath();
  console.log('📍 Binary yolu:', execPath);

  // ETXTBSY önlemi: extract tamamlansın, dosya flush olsun
  await new Promise(r => setTimeout(r, 1500));

  const browser = await puppeteer.launch({
    args: chromium.args,
    defaultViewport: chromium.defaultViewport,
    executablePath: execPath,
    headless: true
  });

  browser.on('disconnected', () => {
    console.log('⚠️ Chromium bağlantısı koptu, sıfırlanıyor');
    browserPromise = null;
  });

  console.log('✅ Chromium hazır');
  return browser;
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = launchBrowser().catch(err => {
      console.error('❌ Chromium başlatılamadı:', err.message);
      browserPromise = null;
      throw err;
    });
  }
  return browserPromise;
}

async function getBrowserWithRetry(maxAttempts = 3) {
  let lastErr;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await getBrowser();
    } catch (e) {
      lastErr = e;
      console.log(`⚠️ Deneme ${i + 1}/${maxAttempts} başarısız: ${e.message}`);
      if (/ETXTBSY|spawn/i.test(e.message)) {
        browserPromise = null;
        await new Promise(r => setTimeout(r, 2500));
      } else {
        throw e;
      }
    }
  }
  throw lastErr;
}

app.get('/', (req, res) => res.send('StreamFinder Proxy çalışıyor ✅'));
app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/fetch', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).send('url parametresi gerekli');

  let page;
  try {
    console.log('📥 Çekiliyor:', url);
    const browser = await getBrowserWithRetry();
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
