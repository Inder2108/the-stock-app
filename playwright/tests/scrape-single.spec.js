import { test } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, '..', 'output');

// Load credentials
const credentialsPath = join(__dirname, '..', '..', 'credentials.json');
let credentials;
try {
    credentials = JSON.parse(readFileSync(credentialsPath, 'utf-8'));
} catch (e) {
    throw new Error(`Cannot load credentials from ${credentialsPath}`);
}

// Stock URL passed via environment variable
const STOCK_URL = process.env.STOCK_URL;
if (!STOCK_URL) {
    throw new Error('STOCK_URL environment variable is required');
}

// Extract stock code from URL: https://www.screener.in/company/531319/ → 531319
const stockCode = STOCK_URL.replace(/\/$/, '').split('/').pop();

/**
 * Generic table scraper — runs inside the browser context.
 * Extracts headers (dates/quarters) and labeled rows from the first <table> in a section.
 */
function scrapeTableInBrowser(section) {
    const tables = section.querySelectorAll('table');
    if (tables.length === 0) return null;

    const result = { headers: [], rows: [] };
    const table = tables[0];

    // Extract headers
    const headerRow = table.querySelector('thead tr') || table.querySelector('tr');
    if (!headerRow) return null;
    const headers = Array.from(headerRow.querySelectorAll('th'))
        .map(th => th.textContent?.trim())
        .filter(Boolean);
    if (headers.length > 1) {
        result.headers = headers.slice(1); // skip first (label) column header
    }

    // Extract body rows
    const bodyRows = table.querySelectorAll('tbody tr');
    for (const row of bodyRows) {
        const cells = Array.from(row.querySelectorAll('td'));
        if (cells.length === 0) continue;
        const label = cells[0].textContent?.trim() || '';
        const values = cells.slice(1).map(td => {
            const text = td.textContent?.trim().replace('%', '').replace(/,/g, '') || '0';
            const num = parseFloat(text);
            return isNaN(num) ? text : num;
        });
        if (label && values.length > 0) {
            result.rows.push({ label, values });
        }
    }
    return result;
}

test.describe('Single Stock Scraper', () => {
    test.setTimeout(60_000);

    test(`Scrape ${stockCode}`, async ({ page }) => {
        // ─── Login ───
        await page.goto('https://www.screener.in/login/');
        await page.getByRole('textbox', { name: 'Email' }).fill(credentials.username);
        await page.getByRole('textbox', { name: 'Password' }).fill(credentials.password);
        await page.getByRole('button', { name: 'Login' }).click();
        await page.waitForLoadState('domcontentloaded');
        await page.waitForTimeout(2000);
        console.log('✅ Logged in');

        // Create output directory
        const stockDir = join(OUTPUT_DIR, stockCode);
        mkdirSync(stockDir, { recursive: true });

        // Navigate to company page
        await page.goto(STOCK_URL, { waitUntil: 'domcontentloaded' });
        const companyName = await page.locator('h1').first().textContent();
        console.log(`Company: ${companyName?.trim()}`);

        // ─── Download Export Excel ───
        try {
            const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
            await page.locator('button:has-text("Export to Excel"), a:has-text("Export to Excel")').click();
            const download = await downloadPromise;
            await download.saveAs(join(stockDir, 'export.xlsx'));
            console.log('✅ Downloaded export.xlsx');
        } catch (e) {
            console.log(`⚠️ Could not download export.xlsx: ${e.message}`);
        }

        // ─── Scrape ALL table sections from the page ───
        const scrapedData = {
            company: companyName?.trim(),
            stockCode,
            scrapedAt: new Date().toISOString(),
        };

        // Sections to scrape: { key, sectionId }
        const sections = [
            { key: 'quarterly', sectionId: 'quarters' },
            { key: 'profit_loss', sectionId: 'profit-loss' },
            { key: 'balance_sheet', sectionId: 'balance-sheet' },
            { key: 'cash_flow', sectionId: 'cash-flow' },
            { key: 'ratios', sectionId: 'ratios' },
            { key: 'shareholding', sectionId: 'shareholding' },
        ];

        for (const { key, sectionId } of sections) {
            try {
                const section = page.locator(`#${sectionId}`);
                if (await section.count() === 0) {
                    console.log(`⚠️ Section #${sectionId} not found`);
                    continue;
                }
                const data = await section.evaluate(scrapeTableInBrowser);
                if (data && data.rows.length > 0) {
                    scrapedData[key] = data;
                    console.log(`✅ Scraped ${key}: ${data.rows.length} rows, ${data.headers.length} columns`);
                } else {
                    console.log(`⚠️ No data in ${key}`);
                }
            } catch (e) {
                console.log(`⚠️ Could not scrape ${key}: ${e.message}`);
            }
        }

        // Save combined scraped data
        writeFileSync(join(stockDir, 'scraped_data.json'), JSON.stringify(scrapedData, null, 2));
        console.log('✅ Saved scraped_data.json');

        // Also save shareholding.json separately for backward compatibility
        if (scrapedData.shareholding) {
            writeFileSync(join(stockDir, 'shareholding.json'), JSON.stringify({
                company: companyName?.trim(),
                stockCode,
                quarters: scrapedData.shareholding.headers,
                rows: scrapedData.shareholding.rows,
            }, null, 2));
            console.log('✅ Saved shareholding.json (compat)');
        }

        console.log('🎉 Done!');
    });
});
