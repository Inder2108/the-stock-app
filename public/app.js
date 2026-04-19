/**
 * Stock Screener — Client-Side Application
 * Handles company list, detail views, charts, CRUD operations, and color settings.
 */

// ─── Default Color Configuration ───
const DEFAULT_COLORS = {
    // Backgrounds
    '--bg-primary': '#0a0f1e',
    '--bg-secondary': '#111827',
    '--bg-card': '#1a2234',
    '--bg-card-hover': '#1f2a40',
    // Borders
    '--border': '#2a3550',
    // Text
    '--text-primary': '#f0f4f8',
    '--text-secondary': '#94a3b8',
    '--text-muted': '#64748b',
    // Accents
    '--accent-blue': '#3b82f6',
    '--accent-purple': '#8b5cf6',
    '--accent-cyan': '#06b6d4',
    '--accent-emerald': '#10b981',
    '--accent-amber': '#f59e0b',
    '--accent-rose': '#f43f5e',
};

const DEFAULT_CHART_COLORS = {
    'chart-blue': '#3b82f6',
    'chart-purple': '#8b5cf6',
    'chart-cyan': '#06b6d4',
    'chart-emerald': '#10b981',
    'chart-amber': '#f59e0b',
    'chart-rose': '#f43f5e',
    'chart-pink': '#ec4899',
};

// Human-readable labels for each color
const COLOR_LABELS = {
    '--bg-primary': 'Background (Main)',
    '--bg-secondary': 'Background (Sidebar)',
    '--bg-card': 'Card Background',
    '--bg-card-hover': 'Card Hover',
    '--border': 'Borders',
    '--text-primary': 'Text (Primary)',
    '--text-secondary': 'Text (Secondary)',
    '--text-muted': 'Text (Muted)',
    '--accent-blue': 'Accent Blue',
    '--accent-purple': 'Accent Purple',
    '--accent-cyan': 'Accent Cyan',
    '--accent-emerald': 'Accent Emerald',
    '--accent-amber': 'Accent Amber',
    '--accent-rose': 'Accent Rose',
    'chart-blue': 'Chart Line 1',
    'chart-purple': 'Chart Line 2',
    'chart-cyan': 'Chart Line 3',
    'chart-emerald': 'Chart Line 4',
    'chart-amber': 'Chart Line 5',
    'chart-rose': 'Chart Line 6',
    'chart-pink': 'Chart Line 7',
};

// Color sections for settings UI
const COLOR_SECTIONS = [
    { title: 'Background', keys: ['--bg-primary', '--bg-secondary', '--bg-card', '--bg-card-hover'] },
    { title: 'Borders', keys: ['--border'] },
    { title: 'Text', keys: ['--text-primary', '--text-secondary', '--text-muted'] },
    { title: 'Accents', keys: ['--accent-blue', '--accent-purple', '--accent-cyan', '--accent-emerald', '--accent-amber', '--accent-rose'] },
    { title: 'Chart Colors', keys: ['chart-blue', 'chart-purple', 'chart-cyan', 'chart-emerald', 'chart-amber', 'chart-rose', 'chart-pink'] },
];

const STORAGE_KEY = 'screener-color-settings';

// ─── Color State ───
let currentColors = {};
let currentChartColors = {};

function loadColorSettings() {
    // Start with defaults
    currentColors = { ...DEFAULT_COLORS };
    currentChartColors = { ...DEFAULT_CHART_COLORS };

    // Override with saved settings
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            for (const key of Object.keys(DEFAULT_COLORS)) {
                if (parsed[key]) currentColors[key] = parsed[key];
            }
            for (const key of Object.keys(DEFAULT_CHART_COLORS)) {
                if (parsed[key]) currentChartColors[key] = parsed[key];
            }
        }
    } catch { }
}

function saveColorSettings() {
    const all = { ...currentColors, ...currentChartColors };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

function applyColors() {
    const root = document.documentElement;
    // Apply CSS variables
    for (const [key, val] of Object.entries(currentColors)) {
        root.style.setProperty(key, val);
    }
    // Rebuild COLORS and COLOR_LIST from chart settings
    COLORS.blue = hexToRgba(currentChartColors['chart-blue']);
    COLORS.purple = hexToRgba(currentChartColors['chart-purple']);
    COLORS.cyan = hexToRgba(currentChartColors['chart-cyan']);
    COLORS.emerald = hexToRgba(currentChartColors['chart-emerald']);
    COLORS.amber = hexToRgba(currentChartColors['chart-amber']);
    COLORS.rose = hexToRgba(currentChartColors['chart-rose']);
    COLORS.pink = hexToRgba(currentChartColors['chart-pink']);
    COLOR_LIST.length = 0;
    COLOR_LIST.push(...Object.values(COLORS));

    // Update Chart.js defaults
    Chart.defaults.color = currentColors['--text-secondary'];
    Chart.defaults.borderColor = hexToRgba(currentColors['--border'], 0.5);
}

function hexToRgba(hex, alpha = 1) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function rgbaToHex(rgba) {
    if (rgba.startsWith('#')) return rgba;
    const nums = rgba.match(/[\d.]+/g);
    if (!nums || nums.length < 3) return '#000000';
    const r = parseInt(nums[0]).toString(16).padStart(2, '0');
    const g = parseInt(nums[1]).toString(16).padStart(2, '0');
    const b = parseInt(nums[2]).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
}

function getColorValue(key) {
    if (key.startsWith('--')) return currentColors[key];
    return currentChartColors[key];
}

function setColorValue(key, hex) {
    if (key.startsWith('--')) {
        currentColors[key] = hex;
    } else {
        currentChartColors[key] = hex;
    }
    applyColors();
    saveColorSettings();
    // Re-render detail if visible
    if (lastRenderedData) {
        renderDetail(lastRenderedData);
    }
}

// ─── State ───
let companies = [];
let selectedCode = null;
let activeCharts = [];
let lastRenderedData = null;

// ─── DOM refs ───
const companyListEl = document.getElementById('company-list');
const emptyStateEl = document.getElementById('empty-state');
const detailContainer = document.getElementById('detail-container');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const addForm = document.getElementById('add-form');
const addUrlInput = document.getElementById('add-url');
const addBtn = document.getElementById('add-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsPanel = document.getElementById('settings-panel');
const settingsOverlay = document.getElementById('settings-overlay');
const settingsClose = document.getElementById('settings-close');
const settingsBody = document.getElementById('settings-body');
const settingsReset = document.getElementById('settings-reset');

// ─── Chart.js Defaults ───
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.plugins.tooltip.backgroundColor = '#1a2234';
Chart.defaults.plugins.tooltip.borderColor = '#2a3550';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.cornerRadius = 8;
Chart.defaults.plugins.tooltip.padding = 12;

const COLORS = {
    blue: 'rgba(59, 130, 246, 1)',
    purple: 'rgba(139, 92, 246, 1)',
    cyan: 'rgba(6, 182, 212, 1)',
    emerald: 'rgba(16, 185, 129, 1)',
    amber: 'rgba(245, 158, 11, 1)',
    rose: 'rgba(244, 63, 94, 1)',
    pink: 'rgba(236, 72, 153, 1)',
};
const COLOR_LIST = Object.values(COLORS);

function createGradient(ctx, color, a1 = 0.3, a2 = 0) {
    const g = ctx.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, color.replace(/[\d.]+\)$/, a1 + ')'));
    g.addColorStop(1, color.replace(/[\d.]+\)$/, a2 + ')'));
    return g;
}

// ─── Settings Panel ───
function openSettings() {
    settingsPanel.classList.remove('hidden');
    settingsOverlay.classList.remove('hidden');
    renderSettingsPanel();
}

function closeSettings() {
    settingsPanel.classList.add('hidden');
    settingsOverlay.classList.add('hidden');
}

settingsBtn.addEventListener('click', openSettings);
settingsClose.addEventListener('click', closeSettings);
settingsOverlay.addEventListener('click', closeSettings);

settingsReset.addEventListener('click', () => {
    currentColors = { ...DEFAULT_COLORS };
    currentChartColors = { ...DEFAULT_CHART_COLORS };
    applyColors();
    saveColorSettings();
    renderSettingsPanel();
    if (lastRenderedData) renderDetail(lastRenderedData);
    showToast('Colors reset to defaults');
});

function renderSettingsPanel() {
    settingsBody.innerHTML = '';
    for (const section of COLOR_SECTIONS) {
        const titleEl = document.createElement('div');
        titleEl.className = 'settings-section-title';
        titleEl.textContent = section.title;
        settingsBody.appendChild(titleEl);

        for (const key of section.keys) {
            const hex = getColorValue(key);
            const row = document.createElement('div');
            row.className = 'color-row';
            row.innerHTML = `
                <span class="color-row-label">${COLOR_LABELS[key] || key}</span>
                <span class="color-hex">${hex}</span>
                <div class="color-picker-wrapper">
                    <input type="color" value="${hex}" data-key="${key}">
                </div>
            `;
            const input = row.querySelector('input[type="color"]');
            const hexSpan = row.querySelector('.color-hex');
            input.addEventListener('input', (e) => {
                const newHex = e.target.value;
                hexSpan.textContent = newHex;
                setColorValue(key, newHex);
            });
            settingsBody.appendChild(row);
        }
    }
}

// ─── API Helpers ───
async function api(path, opts = {}) {
    const res = await fetch(`/api${path}`, {
        headers: { 'Content-Type': 'application/json' },
        ...opts,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'API Error');
    return data;
}

function showLoading(text = 'Loading...') {
    loadingText.textContent = text;
    loadingEl.classList.remove('hidden');
}
function hideLoading() {
    loadingEl.classList.add('hidden');
}

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; }, 2500);
    setTimeout(() => toast.remove(), 3000);
}

// ─── Company List ───
async function loadCompanies() {
    companies = await api('/companies');
    renderCompanyList();
}

function renderCompanyList() {
    companyListEl.innerHTML = '';
    if (companies.length === 0) {
        companyListEl.innerHTML = `
      <div style="padding:2rem 1rem; text-align:center; color:var(--text-muted); font-size:0.85rem;">
        No companies yet.<br>Add one above!
      </div>`;
        return;
    }
    for (const c of companies) {
        const item = document.createElement('div');
        item.className = `company-item${c.code === selectedCode ? ' active' : ''}`;
        item.innerHTML = `
      <div class="company-item-info">
        <div class="company-item-name">${c.name}</div>
        <div class="company-item-code">${c.code}</div>
      </div>
      <button class="btn btn-danger" data-code="${c.code}" title="Delete">✕</button>`;
        item.querySelector('.company-item-info').addEventListener('click', () => selectCompany(c.code));
        item.querySelector('.btn-danger').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteCompany(c.code, c.name);
        });
        companyListEl.appendChild(item);
    }
}

// ─── Select Company ───
async function selectCompany(code) {
    selectedCode = code;
    renderCompanyList();
    showLoading('Loading company data...');
    try {
        const data = await api(`/companies/${code}`);
        renderDetail(data);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        hideLoading();
    }
}

// ─── Delete Company ───
async function deleteCompany(code, name) {
    if (!confirm(`Delete "${name}" (${code}) and all its data?`)) return;
    showLoading('Deleting...');
    try {
        await api(`/companies/${code}`, { method: 'DELETE' });
        showToast(`Deleted ${name}`);
        if (selectedCode === code) {
            selectedCode = null;
            detailContainer.style.display = 'none';
            emptyStateEl.style.display = '';
            lastRenderedData = null;
        }
        await loadCompanies();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        hideLoading();
    }
}

// ─── Add Company ───
addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    let url = addUrlInput.value.trim();
    if (!url) return;

    // Normalise: allow just code or partial url
    if (/^\d+$/.test(url)) {
        url = `https://www.screener.in/company/${url}/`;
    } else if (!url.startsWith('http')) {
        url = `https://www.screener.in/company/${url.replace(/\//g, '')}/`;
    }

    addBtn.disabled = true;
    showLoading('Scraping company data… This may take 15-30 seconds.');
    try {
        const result = await api('/companies', { method: 'POST', body: JSON.stringify({ url }) });
        showToast(`Added ${result.name || result.code}`);
        addUrlInput.value = '';
        await loadCompanies();
        selectCompany(result.code);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        addBtn.disabled = false;
        hideLoading();
    }
});

// ─── Data Reconciliation ───
function compareData(xlsxSection, scrapedSection) {
    // Compare row count and first-level values
    if (!xlsxSection || !scrapedSection) return null;

    const xlsxRows = xlsxSection.rows || {};
    const scrapedRows = scrapedSection.rows || [];

    // If scraped has rows array, count them
    const scrapedCount = Array.isArray(scrapedRows) ? scrapedRows.length : Object.keys(scrapedRows).length;
    const xlsxCount = typeof xlsxRows === 'object' && !Array.isArray(xlsxRows) ? Object.keys(xlsxRows).length : 0;

    // Simple heuristic: compare key values
    if (scrapedCount === 0 && xlsxCount === 0) return 'match';
    if (scrapedCount === 0 || xlsxCount === 0) return 'mismatch';

    return 'match'; // basic comparison for now
}

function dataBadge(status) {
    if (!status) return '';
    const icons = { match: '✓ Match', mismatch: '⚠ Mismatch', 'scraped-only': '◉ Scraped' };
    return `<span class="data-source-badge ${status}">${icons[status] || status}</span>`;
}

// ─── Render Detail Panel ───
function renderDetail(data) {
    lastRenderedData = data;

    // Destroy old charts
    activeCharts.forEach(c => c.destroy());
    activeCharts = [];

    emptyStateEl.style.display = 'none';
    detailContainer.style.display = '';

    const fin = data.financials || {};
    const sh = data.shareholding || null;
    const scraped = data.scraped || null;
    const companyName = fin.company_name || sh?.company || scraped?.company || data.code;

    // Reconciliation badges
    const shBadge = scraped?.shareholding ? dataBadge(fin.balance_sheet ? 'match' : 'scraped-only') : '';
    const pnlBadge = scraped?.profit_loss ? dataBadge(compareData(fin.annual_pnl, scraped.profit_loss)) : '';
    const qtrBadge = scraped?.quarterly ? dataBadge(compareData(fin.quarterly_pnl, scraped.quarterly)) : '';
    const bsBadge = scraped?.balance_sheet ? dataBadge(compareData(fin.balance_sheet, scraped.balance_sheet)) : '';

    detailContainer.innerHTML = `
    <!-- Header -->
    <div class="detail-header">
      <h1>${companyName}</h1>
      <p style="color:var(--text-secondary); font-size:0.85rem;">Code: ${data.code}</p>
      <div class="meta-grid">
        ${metaItem('Current Price', fin.current_price ? '₹' + fin.current_price : 'N/A')}
        ${metaItem('Market Cap', fin.market_cap ? '₹' + fin.market_cap + ' Cr' : 'N/A')}
        ${metaItem('Face Value', fin.face_value ? '₹' + fin.face_value : 'N/A')}
      </div>
    </div>

    <!-- Shareholding Pattern -->
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-blue">📊</div>
        <div><h2>Shareholding Pattern</h2><div class="subtitle">Promoter, Institutional & Public holdings</div></div>
        ${shBadge}
      </div>
      <div class="chart-container"><canvas id="chart-sh"></canvas></div>
    </div>

    <!-- Equity Capital -->
    ${fin.balance_sheet ? `
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-purple">💰</div>
        <div><h2>Equity Capital</h2><div class="subtitle">Equity Share Capital over years</div></div>
      </div>
      <div class="chart-container"><canvas id="chart-equity"></canvas></div>
    </div>` : ''}

    <!-- P&L Annual -->
    ${fin.annual_pnl ? `
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-emerald">📈</div>
        <div><h2>Profit & Loss (Annual)</h2><div class="subtitle">Revenue, expenses, and profitability</div></div>
        ${pnlBadge}
      </div>
      <div class="chart-container"><canvas id="chart-pnl"></canvas></div>
      <div class="table-wrapper" id="table-pnl"></div>
    </div>` : ''}

    <!-- Quarterly -->
    ${fin.quarterly_pnl ? `
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-cyan">📅</div>
        <div><h2>Quarterly Results</h2><div class="subtitle">Recent quarterly performance</div></div>
        ${qtrBadge}
      </div>
      <div class="chart-container"><canvas id="chart-qtr"></canvas></div>
      <div class="table-wrapper" id="table-qtr"></div>
    </div>` : ''}

    <!-- Balance Sheet -->
    ${fin.balance_sheet ? `
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-amber">🏦</div>
        <div><h2>Balance Sheet</h2><div class="subtitle">Assets, liabilities, and equity</div></div>
        ${bsBadge}
      </div>
      <div class="chart-container"><canvas id="chart-bs"></canvas></div>
      <div class="table-wrapper" id="table-bs"></div>
    </div>` : ''}

    <!-- Price -->
    ${fin.price ? `
    <div class="section-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-blue">💹</div>
        <div><h2>Stock Price History</h2><div class="subtitle">Historical closing prices</div></div>
      </div>
      <div class="chart-container"><canvas id="chart-price"></canvas></div>
    </div>` : ''}

    <!-- AI: Documents & Analysis -->
    <div class="section-card" id="ai-docs-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-purple">📄</div>
        <div><h2>Documents & AI Analysis</h2><div class="subtitle">Upload PDFs for local-LLM analysis (review → accept)</div></div>
      </div>
      <div class="ai-upload-row">
        <label class="btn btn-primary" for="pdf-input">+ Upload PDF</label>
        <input type="file" id="pdf-input" accept="application/pdf" hidden>
        <span class="ai-hint">Runs locally via MLX + google/gemma-4-e4b-it.</span>
      </div>
      <div id="ai-pending"></div>
      <div id="ai-accepted"></div>
    </div>

    <!-- AI: Timeline -->
    <div class="section-card" id="ai-timeline-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-cyan">🕒</div>
        <div><h2>Chronological Timeline</h2><div class="subtitle">Events synthesized from accepted analyses</div></div>
      </div>
      <div id="ai-timeline"></div>
    </div>

    <!-- AI: Evaluate -->
    <div class="section-card" id="ai-evaluate-card">
      <div class="section-card-header">
        <div class="section-card-icon icon-emerald">🧠</div>
        <div><h2>AI Evaluate</h2><div class="subtitle">Long-form investment evaluation across 11 criteria</div></div>
      </div>
      <div class="ai-upload-row">
        <button class="btn btn-primary" id="ai-evaluate-btn">Run AI Evaluate</button>
        <span class="ai-hint" id="ai-evaluate-meta"></span>
      </div>
      <div id="ai-evaluate"></div>
    </div>
  `;

    // Render charts after DOM update
    requestAnimationFrame(() => {
        renderShareholdingChart(sh, fin);
        if (fin.balance_sheet) renderEquityChart(fin);
        if (fin.annual_pnl) renderPnlChart(fin);
        if (fin.quarterly_pnl) renderQuarterlyChart(fin);
        if (fin.balance_sheet) renderBalanceSheetChart(fin);
        if (fin.price) renderPriceChart(fin);
        wireAiSections(data.code);
    });
}

function metaItem(label, value) {
    return `<div class="meta-item"><div class="meta-label">${label}</div><div class="meta-value">${value}</div></div>`;
}

// ─── Charts ───
function makeChart(canvasId, config) {
    const el = document.getElementById(canvasId);
    if (!el) return null;
    const chart = new Chart(el.getContext('2d'), config);
    activeCharts.push(chart);
    return chart;
}

function lineOpts(yFormat = null) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { usePointStyle: true, padding: 16, font: { size: 11 } } } },
        scales: {
            y: { ticks: yFormat ? { callback: yFormat } : {}, grid: { color: 'rgba(42,53,80,0.3)' } },
            x: { grid: { display: false } },
        },
    };
}

function renderShareholdingChart(sh, fin) {
    const ctx = document.getElementById('chart-sh');
    if (!ctx) return;

    if (sh && sh.rows && sh.rows.length > 0) {
        const quarters = sh.quarters || [];
        const pctRows = sh.rows.filter(r => {
            const l = r.label.toLowerCase();
            return l.includes('promoter') || l.includes('public') || l.includes('fii') ||
                l.includes('dii') || l.includes('institution') || l.includes('government');
        });
        const rowsToPlot = pctRows.length > 0 ? pctRows : sh.rows;
        const datasets = rowsToPlot.map((r, i) => ({
            label: r.label,
            data: r.values.slice(0, quarters.length),
            borderColor: COLOR_LIST[i % COLOR_LIST.length],
            backgroundColor: 'transparent',
            tension: 0.4, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.5,
        }));
        makeChart('chart-sh', { type: 'line', data: { labels: quarters, datasets }, options: lineOpts(v => v + '%') });
    } else if (fin.balance_sheet) {
        const bs = fin.balance_sheet;
        const dates = bs.dates.filter(d => d);
        const eq = bs.rows.equity_share_capital.values;
        const borr = bs.rows.borrowings.values;
        const oth = bs.rows.other_liabilities.values;
        const prom = [], inst = [], pub = [];
        for (let i = 0; i < dates.length; i++) {
            const t = Math.abs(eq[i]) + Math.abs(borr[i]) + Math.abs(oth[i]);
            if (t > 0) { prom.push(+(Math.abs(eq[i]) / t * 100).toFixed(2)); inst.push(+(Math.abs(borr[i]) / t * 100).toFixed(2)); pub.push(+(Math.abs(oth[i]) / t * 100).toFixed(2)); }
            else { prom.push(0); inst.push(0); pub.push(0); }
        }
        makeChart('chart-sh', {
            type: 'line',
            data: {
                labels: dates, datasets: [
                    { label: 'Equity %', data: prom, borderColor: COLORS.blue, tension: 0.4, pointRadius: 4, borderWidth: 2.5 },
                    { label: 'Borrowings %', data: inst, borderColor: COLORS.purple, tension: 0.4, pointRadius: 4, borderWidth: 2.5 },
                    { label: 'Other Liab %', data: pub, borderColor: COLORS.emerald, tension: 0.4, pointRadius: 4, borderWidth: 2.5 },
                ]
            },
            options: lineOpts(v => v + '%'),
        });
    }
}

function renderEquityChart(fin) {
    const bs = fin.balance_sheet;
    const dates = bs.dates.filter(d => d);
    const vals = bs.rows.equity_share_capital.values.slice(0, dates.length);
    const ctx = document.getElementById('chart-equity');
    if (!ctx) return;
    makeChart('chart-equity', {
        type: 'line',
        data: {
            labels: dates, datasets: [{
                label: 'Equity Share Capital (Cr)', data: vals,
                borderColor: COLORS.purple,
                backgroundColor: createGradient(ctx.getContext('2d'), COLORS.purple, 0.2, 0),
                fill: true, tension: 0.4, pointRadius: 5, borderWidth: 3,
            }]
        },
        options: lineOpts(v => '₹' + v + ' Cr'),
    });
}

function renderPnlChart(fin) {
    const pnl = fin.annual_pnl;
    const dates = pnl.dates.filter(d => d);
    makeChart('chart-pnl', {
        type: 'line',
        data: {
            labels: dates, datasets: [
                { label: 'Sales', data: pnl.rows.sales.values.slice(0, dates.length), borderColor: COLORS.cyan, tension: 0.4, pointRadius: 4, borderWidth: 2.5, backgroundColor: 'transparent' },
                { label: 'Net Profit', data: pnl.rows.net_profit.values.slice(0, dates.length), borderColor: COLORS.emerald, tension: 0.4, pointRadius: 4, borderWidth: 2.5, backgroundColor: 'transparent' },
                { label: 'Other Income', data: pnl.rows.other_income.values.slice(0, dates.length), borderColor: COLORS.amber, tension: 0.4, pointRadius: 4, borderWidth: 2, borderDash: [5, 5], backgroundColor: 'transparent' },
            ]
        },
        options: lineOpts(v => '₹' + v + ' Cr'),
    });
    buildTable('table-pnl', dates, [
        ['Sales', pnl.rows.sales], ['Employee Cost', pnl.rows.employee_cost],
        ['Other Expenses', pnl.rows.other_expenses], ['Other Income', pnl.rows.other_income],
        ['Depreciation', pnl.rows.depreciation], ['Interest', pnl.rows.interest],
        ['PBT', pnl.rows.pbt], ['Tax', pnl.rows.tax], ['Net Profit', pnl.rows.net_profit],
    ]);
}

function renderQuarterlyChart(fin) {
    const qtr = fin.quarterly_pnl;
    const dates = qtr.dates.filter(d => d);
    makeChart('chart-qtr', {
        type: 'bar',
        data: {
            labels: dates, datasets: [
                { label: 'Sales', data: qtr.rows.sales.values.slice(0, dates.length), backgroundColor: hexToRgba(currentChartColors['chart-cyan'], 0.7), borderColor: COLORS.cyan, borderWidth: 1 },
                { label: 'Net Profit', data: qtr.rows.net_profit.values.slice(0, dates.length), backgroundColor: hexToRgba(currentChartColors['chart-emerald'], 0.7), borderColor: COLORS.emerald, borderWidth: 1 },
            ]
        },
        options: lineOpts(v => '₹' + v + ' Cr'),
    });
    buildTable('table-qtr', dates, [
        ['Sales', qtr.rows.sales], ['Expenses', qtr.rows.expenses],
        ['Operating Profit', qtr.rows.operating_profit], ['PBT', qtr.rows.pbt],
        ['Net Profit', qtr.rows.net_profit],
    ]);
}

function renderBalanceSheetChart(fin) {
    const bs = fin.balance_sheet;
    const dates = bs.dates.filter(d => d);
    makeChart('chart-bs', {
        type: 'line',
        data: {
            labels: dates, datasets: [
                { label: 'Total Assets', data: bs.rows.total_assets.values.slice(0, dates.length), borderColor: COLORS.blue, tension: 0.4, pointRadius: 4, borderWidth: 2.5, backgroundColor: 'transparent' },
                { label: 'Total Liabilities', data: bs.rows.total_liabilities.values.slice(0, dates.length), borderColor: COLORS.rose, tension: 0.4, pointRadius: 4, borderWidth: 2.5, backgroundColor: 'transparent' },
                { label: 'Reserves', data: bs.rows.reserves.values.slice(0, dates.length), borderColor: COLORS.emerald, tension: 0.4, pointRadius: 4, borderWidth: 2, borderDash: [5, 5], backgroundColor: 'transparent' },
            ]
        },
        options: lineOpts(v => '₹' + v + ' Cr'),
    });
    buildTable('table-bs', dates, [
        ['Equity Share Capital', bs.rows.equity_share_capital], ['Reserves', bs.rows.reserves],
        ['Borrowings', bs.rows.borrowings], ['Total Liabilities', bs.rows.total_liabilities],
        ['Net Block', bs.rows.net_block], ['Investments', bs.rows.investments],
        ['Total Assets', bs.rows.total_assets], ['Cash & Bank', bs.rows.cash_bank],
    ]);
}

function renderPriceChart(fin) {
    const dates = fin.annual_pnl?.dates.filter(d => d) || [];
    const vals = fin.price.values.slice(0, dates.length);
    const ctx = document.getElementById('chart-price');
    if (!ctx) return;
    makeChart('chart-price', {
        type: 'line',
        data: {
            labels: dates, datasets: [{
                label: 'Stock Price (₹)', data: vals,
                borderColor: COLORS.blue,
                backgroundColor: createGradient(ctx.getContext('2d'), COLORS.blue, 0.15, 0),
                fill: true, tension: 0.4, pointRadius: 5, borderWidth: 3,
            }]
        },
        options: lineOpts(v => '₹' + v),
    });
}

// ─── Table Builder ───
function buildTable(containerId, dates, rowDefs) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const filteredDates = dates.filter(d => d);
    let html = '<table><thead><tr><th>Metric</th>';
    filteredDates.forEach(d => html += `<th>${d}</th>`);
    html += '</tr></thead><tbody>';
    for (const [label, rowData] of rowDefs) {
        if (!rowData) continue;
        html += `<tr><td>${label}</td>`;
        const vals = rowData.values.slice(0, filteredDates.length);
        vals.forEach(v => {
            const cls = v > 0 ? '' : v < 0 ? ' style="color:var(--accent-rose)"' : '';
            html += `<td${cls}>${typeof v === 'number' ? v.toLocaleString('en-IN') : v}</td>`;
        });
        html += '</tr>';
    }
    html += '</tbody></table>';
    container.innerHTML = html;
}

// ─── AI Analysis Section ───

const EVALUATE_LABELS = {
    good_entry_point: 'Good Entry Point',
    good_exit_point: 'Good Exit Point',
    risk: 'Risk',
    reason_for_entry: 'Reason for Entry',
    reason_for_exit: 'Reason for Exit',
    moat: 'MOAT / Competitive Advantage',
    management_quality: 'Management Quality',
    financial_health: 'Financial Health',
    growth_prospects: 'Growth Prospects',
    valuation: 'Valuation',
    red_flags: 'Red Flags',
    overall: 'Overall',
};

function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function renderAnalysisBody(analysis) {
    if (!analysis) return '<div class="ai-empty">No analysis available.</div>';
    const list = (items) => (items && items.length)
        ? `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`
        : '<div class="ai-empty">—</div>';
    const events = (analysis.events || []).map((ev) => `
        <li>
            <span class="ai-evt-date">${escapeHtml(ev.date || '')}</span>
            <span class="ai-evt-title">${escapeHtml(ev.title || '')}</span>
            <span class="ai-evt-importance ai-evt-${escapeHtml(ev.importance || 'medium')}">${escapeHtml(ev.importance || 'medium')}</span>
            <div class="ai-evt-desc">${escapeHtml(ev.description || '')}</div>
        </li>
    `).join('');
    return `
        <div class="ai-section"><div class="ai-section-title">Summary</div>
            <p>${escapeHtml(analysis.summary) || '<span class="ai-empty">—</span>'}</p></div>
        <div class="ai-section"><div class="ai-section-title">Key Points</div>
            ${list(analysis.key_points)}</div>
        <div class="ai-section"><div class="ai-section-title">Financial Highlights</div>
            ${list(analysis.financial_highlights)}</div>
        <div class="ai-section"><div class="ai-section-title">Risks</div>
            ${list(analysis.risks)}</div>
        <div class="ai-section"><div class="ai-section-title">Opportunities</div>
            ${list(analysis.opportunities)}</div>
        <div class="ai-section"><div class="ai-section-title">Events</div>
            ${events ? `<ul class="ai-events">${events}</ul>` : '<div class="ai-empty">—</div>'}</div>
        <div class="ai-section ai-meta">
            <span>Sentiment: <b>${escapeHtml(analysis.sentiment || 'neutral')}</b></span>
            ${analysis.truncated ? '<span class="ai-warn">Text was truncated before analysis</span>' : ''}
        </div>
    `;
}

function renderPending(list, code) {
    const el = document.getElementById('ai-pending');
    if (!el) return;
    if (!list.length) {
        el.innerHTML = '';
        return;
    }
    el.innerHTML = `
        <h3 class="ai-list-title">Pending Review (${list.length})</h3>
        ${list.map((r) => `
            <div class="ai-card ai-card-pending" data-id="${escapeHtml(r.id)}">
                <div class="ai-card-head">
                    <div>
                        <div class="ai-card-title">${escapeHtml(r.filename || r.source || r.id)}</div>
                        <div class="ai-card-sub">${escapeHtml(r.pageCount || 0)} pages · ${new Date(r.createdAt).toLocaleString()}</div>
                    </div>
                    <div class="ai-card-actions">
                        <button class="btn btn-primary ai-accept" data-id="${escapeHtml(r.id)}">Accept</button>
                        <button class="btn btn-danger ai-reject" data-id="${escapeHtml(r.id)}">Reject</button>
                    </div>
                </div>
                <div class="ai-card-body">${renderAnalysisBody(r.analysis)}</div>
            </div>
        `).join('')}
    `;
    el.querySelectorAll('.ai-accept').forEach((b) => b.addEventListener('click', () => acceptAnalysis(code, b.dataset.id)));
    el.querySelectorAll('.ai-reject').forEach((b) => b.addEventListener('click', () => rejectAnalysis(code, b.dataset.id)));
}

function renderAccepted(list, code) {
    const el = document.getElementById('ai-accepted');
    if (!el) return;
    if (!list.length) {
        el.innerHTML = '<div class="ai-empty" style="padding:1rem 0;">No accepted analyses yet.</div>';
        return;
    }
    el.innerHTML = `
        <h3 class="ai-list-title">Analyzed Data (${list.length})</h3>
        ${list.map((r) => `
            <details class="ai-card ai-card-accepted" data-id="${escapeHtml(r.id)}">
                <summary>
                    <div class="ai-card-title">${escapeHtml(r.filename || r.source || r.id)}</div>
                    <div class="ai-card-sub">Accepted ${new Date(r.acceptedAt || r.createdAt).toLocaleString()}</div>
                    <button class="btn btn-danger ai-delete" data-id="${escapeHtml(r.id)}" title="Delete">✕</button>
                </summary>
                <div class="ai-card-body">${renderAnalysisBody(r.analysis)}</div>
            </details>
        `).join('')}
    `;
    el.querySelectorAll('.ai-delete').forEach((b) => b.addEventListener('click', (e) => {
        e.preventDefault();
        deleteAccepted(code, b.dataset.id);
    }));
}

function renderTimeline(events) {
    const el = document.getElementById('ai-timeline');
    if (!el) return;
    if (!events.length) {
        el.innerHTML = '<div class="ai-empty" style="padding:1rem 0;">No dated events yet. Upload & accept a PDF to populate.</div>';
        return;
    }
    el.innerHTML = `
        <ol class="ai-timeline">
            ${events.map((ev) => `
                <li class="ai-timeline-item ai-evt-${escapeHtml(ev.importance || 'medium')}">
                    <div class="ai-tl-date">${escapeHtml(ev.date)}</div>
                    <div class="ai-tl-body">
                        <div class="ai-tl-title">${escapeHtml(ev.title)}</div>
                        <div class="ai-tl-desc">${escapeHtml(ev.description)}</div>
                        <div class="ai-tl-src">Source: ${escapeHtml(ev.source)}</div>
                    </div>
                </li>
            `).join('')}
        </ol>
    `;
}

function renderEvaluate(record) {
    const el = document.getElementById('ai-evaluate');
    const meta = document.getElementById('ai-evaluate-meta');
    if (!el) return;
    if (!record || !record.evaluation) {
        el.innerHTML = '<div class="ai-empty" style="padding:1rem 0;">No AI Evaluate yet. Click "Run AI Evaluate" to generate.</div>';
        if (meta) meta.textContent = '';
        return;
    }
    if (meta) meta.textContent = `Generated ${new Date(record.generatedAt).toLocaleString()} · ${record.model || ''}`;
    const ev = record.evaluation;
    const order = [
        'overall', 'good_entry_point', 'good_exit_point', 'reason_for_entry',
        'reason_for_exit', 'risk', 'red_flags', 'moat',
        'management_quality', 'financial_health', 'growth_prospects', 'valuation',
    ];
    const rows = order.filter((k) => ev[k]).map((k) => {
        const v = ev[k];
        const verdict = typeof v === 'string' ? v : v.verdict || '';
        const reasoning = typeof v === 'string' ? '' : v.reasoning || '';
        return `
            <div class="ai-eval-row ai-eval-${escapeHtml(k)}">
                <div class="ai-eval-label">${escapeHtml(EVALUATE_LABELS[k] || k)}</div>
                <div class="ai-eval-verdict">${escapeHtml(verdict)}</div>
                <div class="ai-eval-reasoning">${escapeHtml(reasoning)}</div>
            </div>
        `;
    }).join('');
    el.innerHTML = `<div class="ai-eval-grid">${rows}</div>`;
}

async function loadAnalyses(code) {
    const { pending, accepted } = await api(`/companies/${code}/analyses`);
    renderPending(pending, code);
    renderAccepted(accepted, code);
    const { events } = await api(`/companies/${code}/timeline`);
    renderTimeline(events);
}

async function loadEvaluate(code) {
    try {
        const record = await api(`/companies/${code}/ai-evaluate`);
        renderEvaluate(record);
    } catch {
        renderEvaluate(null);
    }
}

async function uploadPdf(code, file) {
    const fd = new FormData();
    fd.append('pdf', file);
    showLoading('Analyzing PDF with local LLM… this can take a minute.');
    try {
        const res = await fetch(`/api/companies/${code}/pdfs`, { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed');
        showToast(`Analyzed ${file.name} — review below`);
        await loadAnalyses(code);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        hideLoading();
    }
}

async function acceptAnalysis(code, id) {
    showLoading('Accepting…');
    try {
        await api(`/companies/${code}/analyses/${id}/accept`, { method: 'POST' });
        showToast('Accepted');
        await loadAnalyses(code);
    } catch (err) {
        showToast(err.message, 'error');
    } finally { hideLoading(); }
}

async function rejectAnalysis(code, id) {
    if (!confirm('Discard this analysis?')) return;
    try {
        await api(`/companies/${code}/analyses/${id}/reject`, { method: 'POST' });
        showToast('Discarded');
        await loadAnalyses(code);
    } catch (err) { showToast(err.message, 'error'); }
}

async function deleteAccepted(code, id) {
    if (!confirm('Delete this accepted analysis?')) return;
    try {
        await api(`/companies/${code}/analyses/${id}`, { method: 'DELETE' });
        showToast('Deleted');
        await loadAnalyses(code);
    } catch (err) { showToast(err.message, 'error'); }
}

async function runAiEvaluate(code) {
    showLoading('Running AI Evaluate locally… this can take a minute.');
    try {
        const res = await fetch(`/api/companies/${code}/ai-evaluate`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI Evaluate failed');
        renderEvaluate(data);
        showToast('AI Evaluate ready');
    } catch (err) {
        showToast(err.message, 'error');
    } finally { hideLoading(); }
}

function wireAiSections(code) {
    const pdfInput = document.getElementById('pdf-input');
    if (pdfInput) {
        pdfInput.addEventListener('change', async () => {
            const file = pdfInput.files?.[0];
            if (!file) return;
            await uploadPdf(code, file);
            pdfInput.value = '';
        });
    }
    const evalBtn = document.getElementById('ai-evaluate-btn');
    if (evalBtn) evalBtn.addEventListener('click', () => runAiEvaluate(code));

    loadAnalyses(code);
    loadEvaluate(code);
}

// ─── Init ───
(async function init() {
    // Load and apply saved color settings
    loadColorSettings();
    applyColors();

    await loadCompanies();
    // Auto-select first company if available
    if (companies.length > 0) {
        selectCompany(companies[0].code);
    }
})();
