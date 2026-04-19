/**
 * Express server for the multi-company screening web app.
 * Provides REST API for listing, viewing, adding, and deleting companies.
 */
import express from 'express';
import { readdirSync, existsSync, readFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { parseXlsx } from './parse-xlsx.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, 'playwright', 'output');
const PLAYWRIGHT_DIR = join(__dirname, 'playwright');

const app = express();
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// ─── GET /api/companies ───
// List all scraped companies
app.get('/api/companies', (req, res) => {
    try {
        if (!existsSync(OUTPUT_DIR)) {
            return res.json([]);
        }
        const dirs = readdirSync(OUTPUT_DIR, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => {
                const code = d.name;
                const shPath = join(OUTPUT_DIR, code, 'shareholding.json');
                const xlsxPath = join(OUTPUT_DIR, code, 'export.xlsx');
                let name = code;
                try {
                    if (existsSync(shPath)) {
                        const sh = JSON.parse(readFileSync(shPath, 'utf-8'));
                        name = sh.company || code;
                    } else if (existsSync(xlsxPath)) {
                        const data = parseXlsx(xlsxPath);
                        name = data.company_name || code;
                    }
                } catch { }
                return { code, name };
            });
        res.json(dirs);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── GET /api/companies/:code ───
// Full data for one company
app.get('/api/companies/:code', (req, res) => {
    try {
        const code = req.params.code;
        const stockDir = join(OUTPUT_DIR, code);
        if (!existsSync(stockDir)) {
            return res.status(404).json({ error: 'Company not found' });
        }

        const result = { code };

        // Parse xlsx if available
        const xlsxPath = join(stockDir, 'export.xlsx');
        if (existsSync(xlsxPath)) {
            result.financials = parseXlsx(xlsxPath);
        }

        // Load shareholding if available
        const shPath = join(stockDir, 'shareholding.json');
        if (existsSync(shPath)) {
            result.shareholding = JSON.parse(readFileSync(shPath, 'utf-8'));
        }

        // Load scraped page data if available (for comparison with xlsx)
        const scrapedPath = join(stockDir, 'scraped_data.json');
        if (existsSync(scrapedPath)) {
            result.scraped = JSON.parse(readFileSync(scrapedPath, 'utf-8'));
        }

        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── DELETE /api/companies/:code ───
// Delete a company and its scraped data
app.delete('/api/companies/:code', (req, res) => {
    try {
        const code = req.params.code;
        const stockDir = join(OUTPUT_DIR, code);
        if (!existsSync(stockDir)) {
            return res.status(404).json({ error: 'Company not found' });
        }
        rmSync(stockDir, { recursive: true, force: true });
        res.json({ success: true, message: `Deleted ${code}` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── POST /api/companies ───
// Add a new company by triggering Playwright scraper
app.post('/api/companies', async (req, res) => {
    try {
        const { url } = req.body;
        if (!url || !url.includes('screener.in/company/')) {
            return res.status(400).json({ error: 'Invalid Screener.in company URL' });
        }

        const code = url.replace(/\/$/, '').split('/').pop();
        const stockDir = join(OUTPUT_DIR, code);

        // Check if already exists
        if (existsSync(stockDir)) {
            return res.status(409).json({ error: `Company ${code} already exists`, code });
        }

        console.log(`📡 Scraping ${url}...`);

        // Run the single-stock Playwright scraper
        const cmd = `STOCK_URL="${url}" npx playwright test tests/scrape-single.spec.js --reporter=line`;
        try {
            execSync(cmd, {
                cwd: PLAYWRIGHT_DIR,
                timeout: 60_000,
                stdio: 'pipe',
                env: { ...process.env, STOCK_URL: url }
            });
        } catch (execErr) {
            const output = execErr.stdout?.toString() || execErr.stderr?.toString() || execErr.message;
            console.error('Playwright error:', output);
            return res.status(500).json({ error: 'Scraping failed', details: output.slice(-500) });
        }

        // Read back the scraped data
        const result = { code };
        const xlsxPath = join(stockDir, 'export.xlsx');
        if (existsSync(xlsxPath)) {
            result.financials = parseXlsx(xlsxPath);
        }
        const shPath = join(stockDir, 'shareholding.json');
        if (existsSync(shPath)) {
            result.shareholding = JSON.parse(readFileSync(shPath, 'utf-8'));
        }
        const scrapedPath = join(stockDir, 'scraped_data.json');
        if (existsSync(scrapedPath)) {
            result.scraped = JSON.parse(readFileSync(scrapedPath, 'utf-8'));
        }
        result.name = result.financials?.company_name || result.shareholding?.company || code;

        console.log(`✅ Scraped ${result.name} (${code})`);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 Screening App running at http://localhost:${PORT}`);
    console.log(`📁 Data directory: ${OUTPUT_DIR}\n`);
});
