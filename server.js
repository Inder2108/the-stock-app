/**
 * Express server for the multi-company screening web app.
 *
 * Provides a REST API for:
 *   - Listing / viewing / adding / deleting companies (Playwright-scraped data)
 *   - Uploading company PDFs and running local-LLM (MLX) analysis on them
 *   - A review-first workflow: analyses land as "pending" and must be
 *     accepted before they contribute to the company's analyzed data set
 *   - A chronological timeline of events derived from accepted analyses
 *   - "AI Evaluate" — a long-form investment evaluation across 11+ criteria
 *     produced by the same local LLM against financials + accepted analyses
 */
import express from 'express';
import multer from 'multer';
import {
    readdirSync, existsSync, readFileSync, rmSync, mkdirSync, writeFileSync,
} from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { parseXlsx } from './parse-xlsx.js';
import { extractPdfText } from './pdf-text.js';
import { analyzePdfText, aiEvaluate } from './llm.js';
import {
    pdfsDir, newId, savePending, listPending, listAccepted,
    acceptPending, rejectPending, deleteAccepted,
    readEvaluate, writeEvaluate, buildTimeline,
} from './analyses-store.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, 'playwright', 'output');
const PLAYWRIGHT_DIR = join(__dirname, 'playwright');

const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(join(__dirname, 'public')));

// ─── Multer config for PDF uploads ─────────────────────────────────────────
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
    fileFilter: (_req, file, cb) => {
        const ok = file.mimetype === 'application/pdf'
            || file.originalname.toLowerCase().endsWith('.pdf');
        if (!ok) return cb(new Error('Only PDF files are allowed'));
        cb(null, true);
    },
});

function companyExists(code) {
    return existsSync(join(OUTPUT_DIR, code));
}

function lookupCompanyName(code) {
    const shPath = join(OUTPUT_DIR, code, 'shareholding.json');
    const xlsxPath = join(OUTPUT_DIR, code, 'export.xlsx');
    try {
        if (existsSync(shPath)) {
            const sh = JSON.parse(readFileSync(shPath, 'utf-8'));
            return sh.company || code;
        }
        if (existsSync(xlsxPath)) {
            return parseXlsx(xlsxPath).company_name || code;
        }
    } catch { /* ignore */ }
    return code;
}

function loadCompanyData(code) {
    const stockDir = join(OUTPUT_DIR, code);
    if (!existsSync(stockDir)) return null;

    const result = { code };
    const xlsxPath = join(stockDir, 'export.xlsx');
    if (existsSync(xlsxPath)) result.financials = parseXlsx(xlsxPath);

    const shPath = join(stockDir, 'shareholding.json');
    if (existsSync(shPath)) result.shareholding = JSON.parse(readFileSync(shPath, 'utf-8'));

    const scrapedPath = join(stockDir, 'scraped_data.json');
    if (existsSync(scrapedPath)) result.scraped = JSON.parse(readFileSync(scrapedPath, 'utf-8'));

    return result;
}

// ─── GET /api/companies ───
app.get('/api/companies', (req, res) => {
    try {
        if (!existsSync(OUTPUT_DIR)) return res.json([]);
        const dirs = readdirSync(OUTPUT_DIR, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => ({ code: d.name, name: lookupCompanyName(d.name) }));
        res.json(dirs);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── GET /api/companies/:code ───
app.get('/api/companies/:code', (req, res) => {
    try {
        const data = loadCompanyData(req.params.code);
        if (!data) return res.status(404).json({ error: 'Company not found' });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── DELETE /api/companies/:code ───
app.delete('/api/companies/:code', (req, res) => {
    try {
        const code = req.params.code;
        const stockDir = join(OUTPUT_DIR, code);
        if (!existsSync(stockDir)) return res.status(404).json({ error: 'Company not found' });
        rmSync(stockDir, { recursive: true, force: true });
        res.json({ success: true, message: `Deleted ${code}` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── POST /api/companies ───
app.post('/api/companies', async (req, res) => {
    try {
        const { url } = req.body;
        if (!url || !url.includes('screener.in/company/')) {
            return res.status(400).json({ error: 'Invalid Screener.in company URL' });
        }

        const code = url.replace(/\/$/, '').split('/').pop();
        const stockDir = join(OUTPUT_DIR, code);
        if (existsSync(stockDir)) {
            return res.status(409).json({ error: `Company ${code} already exists`, code });
        }

        console.log(`📡 Scraping ${url}...`);
        const cmd = `STOCK_URL="${url}" npx playwright test tests/scrape-single.spec.js --reporter=line`;
        try {
            execSync(cmd, {
                cwd: PLAYWRIGHT_DIR,
                timeout: 60_000,
                stdio: 'pipe',
                env: { ...process.env, STOCK_URL: url },
            });
        } catch (execErr) {
            const output = execErr.stdout?.toString() || execErr.stderr?.toString() || execErr.message;
            console.error('Playwright error:', output);
            return res.status(500).json({ error: 'Scraping failed', details: output.slice(-500) });
        }

        const result = loadCompanyData(code) || { code };
        result.name = result.financials?.company_name || result.shareholding?.company || code;
        console.log(`✅ Scraped ${result.name} (${code})`);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── POST /api/companies/:code/pdfs ──────────────────────────────────────────
// Upload a PDF, extract text, run local-LLM analysis, save as pending.
app.post('/api/companies/:code/pdfs', upload.single('pdf'), async (req, res) => {
    const code = req.params.code;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    if (!req.file) return res.status(400).json({ error: 'No PDF uploaded (field "pdf")' });

    try {
        const id = newId();
        const dir = pdfsDir(OUTPUT_DIR, code);
        const pdfPath = join(dir, `${id}.pdf`);
        writeFileSync(pdfPath, req.file.buffer);

        const meta = {
            id,
            filename: req.file.originalname,
            size: req.file.size,
            uploadedAt: new Date().toISOString(),
        };
        writeFileSync(join(dir, `${id}.meta.json`), JSON.stringify(meta, null, 2));

        let extracted;
        try {
            extracted = await extractPdfText(pdfPath);
        } catch (err) {
            rmSync(pdfPath, { force: true });
            rmSync(join(dir, `${id}.meta.json`), { force: true });
            return res.status(422).json({ error: `PDF extraction failed: ${err.message}` });
        }

        const company = lookupCompanyName(code);
        let analysis;
        try {
            analysis = await analyzePdfText({
                company, code,
                source: req.file.originalname,
                text: extracted.text,
            });
        } catch (err) {
            return res.status(503).json({
                error: `LLM analysis failed: ${err.message}`,
                hint: 'MLX is Apple Silicon only. Install mlx-lm and download the model locally.',
                pdf: { id, filename: req.file.originalname, size: req.file.size, pageCount: extracted.pageCount },
            });
        }

        const record = {
            id,
            status: 'pending',
            createdAt: new Date().toISOString(),
            filename: req.file.originalname,
            source: req.file.originalname,
            pageCount: extracted.pageCount,
            charCount: extracted.text.length,
            analysis,
        };
        savePending(OUTPUT_DIR, code, record);
        res.json(record);
    } catch (err) {
        console.error('PDF upload failed:', err);
        res.status(500).json({ error: err.message });
    }
});

// ─── GET /api/companies/:code/analyses ──────────────────────────────────────
app.get('/api/companies/:code/analyses', (req, res) => {
    const code = req.params.code;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    try {
        res.json({
            pending: listPending(OUTPUT_DIR, code),
            accepted: listAccepted(OUTPUT_DIR, code),
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── POST /api/companies/:code/analyses/:id/accept ──────────────────────────
app.post('/api/companies/:code/analyses/:id/accept', (req, res) => {
    const { code, id } = req.params;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    try {
        const record = acceptPending(OUTPUT_DIR, code, id);
        res.json(record);
    } catch (err) {
        res.status(404).json({ error: err.message });
    }
});

// ─── POST /api/companies/:code/analyses/:id/reject ──────────────────────────
app.post('/api/companies/:code/analyses/:id/reject', (req, res) => {
    const { code, id } = req.params;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    try {
        rejectPending(OUTPUT_DIR, code, id);
        res.json({ success: true });
    } catch (err) {
        res.status(404).json({ error: err.message });
    }
});

// ─── DELETE /api/companies/:code/analyses/:id ───────────────────────────────
// Remove an already-accepted analysis.
app.delete('/api/companies/:code/analyses/:id', (req, res) => {
    const { code, id } = req.params;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    try {
        deleteAccepted(OUTPUT_DIR, code, id);
        res.json({ success: true });
    } catch (err) {
        res.status(404).json({ error: err.message });
    }
});

// ─── GET /api/companies/:code/timeline ──────────────────────────────────────
app.get('/api/companies/:code/timeline', (req, res) => {
    const code = req.params.code;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    try {
        const accepted = listAccepted(OUTPUT_DIR, code);
        res.json({ events: buildTimeline(accepted) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── GET /api/companies/:code/ai-evaluate ───────────────────────────────────
app.get('/api/companies/:code/ai-evaluate', (req, res) => {
    const code = req.params.code;
    if (!companyExists(code)) return res.status(404).json({ error: 'Company not found' });
    const cached = readEvaluate(OUTPUT_DIR, code);
    if (!cached) return res.status(404).json({ error: 'No AI Evaluate result yet' });
    res.json(cached);
});

// ─── POST /api/companies/:code/ai-evaluate ──────────────────────────────────
// Run AI Evaluate against the company's financials + accepted analyses.
app.post('/api/companies/:code/ai-evaluate', async (req, res) => {
    const code = req.params.code;
    const data = loadCompanyData(code);
    if (!data) return res.status(404).json({ error: 'Company not found' });

    try {
        const accepted = listAccepted(OUTPUT_DIR, code);
        const context = {
            code,
            company: lookupCompanyName(code),
            financials: data.financials || null,
            shareholding: data.shareholding || null,
            analyses: accepted.map((a) => ({
                id: a.id,
                source: a.source || a.filename,
                acceptedAt: a.acceptedAt,
                analysis: a.analysis,
            })),
        };

        const evaluation = await aiEvaluate({
            company: context.company,
            code,
            context,
        });
        const record = {
            generatedAt: new Date().toISOString(),
            model: evaluation.model || null,
            evaluation,
        };
        writeEvaluate(OUTPUT_DIR, code, record);
        res.json(record);
    } catch (err) {
        res.status(503).json({
            error: `AI Evaluate failed: ${err.message}`,
            hint: 'MLX is Apple Silicon only. Install mlx-lm and download the model locally.',
        });
    }
});

// Ensure output dir exists so the first upload doesn't race.
if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 Screening App running at http://localhost:${PORT}`);
    console.log(`📁 Data directory: ${OUTPUT_DIR}\n`);
});
