import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

puppeteer.use(StealthPlugin());

export interface ProductData {
  title: string;
  price: number;
  store: string;
}

export async function scrapeProduct(url: string): Promise<ProductData | null> {
  let browser;
  try {
    browser = await puppeteer.launch({ 
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    });
    
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    
    // Timeout ve error handling
    await Promise.race([
      page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 }),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Navigation timeout')), 65000)
      )
    ]);

    const productData = await page.evaluate(() => {
      const isTrendyol = window.location.hostname.includes('trendyol');
      
      const titleSelector = isTrendyol ? '.pr-new-br span' : 'h1#product-name';
      const priceSelector = isTrendyol ? '.prc-dsc' : '.price-value';

      const title = document.querySelector(titleSelector)?.textContent?.trim() || "Ürün bulunamadı";
      const priceRaw = document.querySelector(priceSelector)?.textContent || "0";
      
      const cleanPrice = parseFloat(priceRaw.replace(/[^\d,]/g, '').replace(',', '.'));

      return { 
        title, 
        price: cleanPrice, 
        store: isTrendyol ? 'Trendyol' : 'Hepsiburada' 
      };
    });

    return productData;
  } catch (error) {
    console.error(`Error scraping ${url}:`, error);
    return null;
  } finally {
    if (browser) await browser.close();
  }
}
