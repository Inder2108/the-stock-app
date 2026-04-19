#!/usr/bin/env python3
"""
Reads export.xlsx from Screener.in and generates a structured HTML report
with interactive line charts for Shareholding Pattern and Equity Capital.

Usage:
  python3 generate_report.py
  python3 generate_report.py --xlsx path/to/export.xlsx --shareholding-json path/to/shareholding.json --output path/to/report.html
"""

import argparse
import openpyxl
import json
import os
from datetime import datetime

def read_xlsx(filepath):
    """Parse the Screener.in export xlsx and extract structured data."""
    wb = openpyxl.load_workbook(filepath, data_only=True)
    ws = wb['Data Sheet']

    data = {}

    # Company Info
    data['company_name'] = ws['B1'].value or 'Unknown Company'
    data['face_value'] = ws['B7'].value
    data['current_price'] = ws['B8'].value
    data['market_cap'] = ws['B9'].value

    # --- PROFIT & LOSS (Annual) ---
    annual_dates = []
    for col in range(2, 12):  # B-K = cols 2-11
        val = ws.cell(row=16, column=col).value
        if val and isinstance(val, datetime):
            annual_dates.append(val.strftime('%b %Y'))
        elif val:
            annual_dates.append(str(val))
        else:
            annual_dates.append(None)

    def read_row(row_num, dates):
        label = ws.cell(row=row_num, column=1).value
        values = []
        for col in range(2, 2 + len(dates)):
            v = ws.cell(row=row_num, column=col).value
            values.append(v if v is not None else 0)
        return {'label': label, 'values': values}

    pnl_rows = {}
    for row_num, key in [(17, 'sales'), (22, 'employee_cost'), (23, 'selling_admin'),
                          (24, 'other_expenses'), (25, 'other_income'), (26, 'depreciation'),
                          (27, 'interest'), (28, 'pbt'), (29, 'tax'), (30, 'net_profit'),
                          (31, 'dividend')]:
        pnl_rows[key] = read_row(row_num, annual_dates)

    data['annual_pnl'] = {
        'dates': annual_dates,
        'rows': pnl_rows
    }

    # --- QUARTERS ---
    qtr_dates = []
    for col in range(2, 12):
        val = ws.cell(row=41, column=col).value
        if val and isinstance(val, datetime):
            qtr_dates.append(val.strftime('%b %Y'))
        elif val:
            qtr_dates.append(str(val))
        else:
            qtr_dates.append(None)

    qtr_rows = {}
    for row_num, key in [(42, 'sales'), (43, 'expenses'), (44, 'other_income'),
                          (45, 'depreciation'), (46, 'interest'), (47, 'pbt'),
                          (48, 'tax'), (49, 'net_profit'), (50, 'operating_profit')]:
        qtr_rows[key] = read_row(row_num, qtr_dates)

    data['quarterly_pnl'] = {
        'dates': qtr_dates,
        'rows': qtr_rows
    }

    # --- BALANCE SHEET ---
    bs_dates = []
    for col in range(2, 12):
        val = ws.cell(row=56, column=col).value
        if val and isinstance(val, datetime):
            bs_dates.append(val.strftime('%b %Y'))
        elif val:
            bs_dates.append(str(val))
        else:
            bs_dates.append(None)

    bs_rows = {}
    for row_num, key in [(57, 'equity_share_capital'), (58, 'reserves'), (59, 'borrowings'),
                          (60, 'other_liabilities'), (61, 'total_liabilities'),
                          (62, 'net_block'), (63, 'cwip'), (64, 'investments'),
                          (65, 'other_assets'), (66, 'total_assets'),
                          (67, 'receivables'), (68, 'inventory'), (69, 'cash_bank'),
                          (70, 'num_shares'), (72, 'face_value_bs')]:
        bs_rows[key] = read_row(row_num, bs_dates)

    data['balance_sheet'] = {
        'dates': bs_dates,
        'rows': bs_rows
    }

    # --- CASH FLOW ---
    cf_dates = []
    for col in range(2, 12):
        val = ws.cell(row=81, column=col).value
        if val and isinstance(val, datetime):
            cf_dates.append(val.strftime('%b %Y'))
        elif val:
            cf_dates.append(str(val))
        else:
            cf_dates.append(None)

    cf_rows = {}
    for row_num, key in [(82, 'operating'), (83, 'investing'), (84, 'financing'), (85, 'net')]:
        cf_rows[key] = read_row(row_num, cf_dates)

    data['cash_flow'] = {
        'dates': cf_dates,
        'rows': cf_rows
    }

    # --- PRICE ---
    price_values = []
    for col in range(2, 12):
        v = ws.cell(row=90, column=col).value
        price_values.append(v if v is not None else 0)

    data['price'] = {
        'dates': annual_dates,
        'values': price_values
    }

    return data


def generate_html(data, shareholding_data=None):
    """Generate a beautiful self-contained HTML report.
    
    Args:
        data: Dict from read_xlsx with P&L, balance sheet, etc.
        shareholding_data: Optional dict from scraped shareholding JSON.
    """

    company = data['company_name']
    json_data = json.dumps(data, indent=2)
    shareholding_json = json.dumps(shareholding_data, indent=2) if shareholding_data else 'null'
    has_real_shareholding = shareholding_data is not None

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{company} — Company Report</title>
    <meta name="description" content="Financial report and analysis for {company} including shareholding pattern, equity capital, P&L, balance sheet, and cash flow data.">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"></script>
    <style>
        :root {{
            --bg-primary: #0a0f1e;
            --bg-secondary: #111827;
            --bg-card: #1a2234;
            --bg-card-hover: #1f2a40;
            --border: #2a3550;
            --text-primary: #f0f4f8;
            --text-secondary: #94a3b8;
            --text-muted: #64748b;
            --accent-blue: #3b82f6;
            --accent-purple: #8b5cf6;
            --accent-cyan: #06b6d4;
            --accent-emerald: #10b981;
            --accent-amber: #f59e0b;
            --accent-rose: #f43f5e;
            --accent-pink: #ec4899;
            --gradient-primary: linear-gradient(135deg, #3b82f6, #8b5cf6);
            --gradient-secondary: linear-gradient(135deg, #06b6d4, #10b981);
            --shadow-lg: 0 20px 50px rgba(0, 0, 0, 0.4);
            --shadow-glow: 0 0 30px rgba(59, 130, 246, 0.15);
        }}

        * {{
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }}

        body {{
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            background: var(--bg-primary);
            color: var(--text-primary);
            line-height: 1.6;
            min-height: 100vh;
        }}

        /* Animated background */
        body::before {{
            content: '';
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background:
                radial-gradient(ellipse at 20% 50%, rgba(59, 130, 246, 0.08) 0%, transparent 50%),
                radial-gradient(ellipse at 80% 20%, rgba(139, 92, 246, 0.06) 0%, transparent 50%),
                radial-gradient(ellipse at 50% 80%, rgba(6, 182, 212, 0.05) 0%, transparent 50%);
            pointer-events: none;
            z-index: 0;
        }}

        .container {{
            max-width: 1200px;
            margin: 0 auto;
            padding: 2rem;
            position: relative;
            z-index: 1;
        }}

        /* Header */
        .header {{
            text-align: center;
            margin-bottom: 3rem;
            padding: 3rem 2rem;
            background: var(--bg-card);
            border-radius: 24px;
            border: 1px solid var(--border);
            box-shadow: var(--shadow-lg);
            position: relative;
            overflow: hidden;
        }}

        .header::before {{
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 4px;
            background: var(--gradient-primary);
        }}

        .header h1 {{
            font-size: 2.5rem;
            font-weight: 800;
            background: var(--gradient-primary);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
            margin-bottom: 1rem;
            letter-spacing: -0.02em;
        }}

        .meta-grid {{
            display: flex;
            justify-content: center;
            gap: 2rem;
            flex-wrap: wrap;
            margin-top: 1.5rem;
        }}

        .meta-item {{
            background: rgba(59, 130, 246, 0.08);
            border: 1px solid rgba(59, 130, 246, 0.2);
            padding: 1rem 1.5rem;
            border-radius: 16px;
            text-align: center;
            min-width: 160px;
            transition: transform 0.2s, box-shadow 0.2s;
        }}

        .meta-item:hover {{
            transform: translateY(-2px);
            box-shadow: 0 8px 20px rgba(59, 130, 246, 0.15);
        }}

        .meta-label {{
            font-size: 0.75rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: var(--text-muted);
            margin-bottom: 0.25rem;
        }}

        .meta-value {{
            font-size: 1.5rem;
            font-weight: 700;
            color: var(--accent-blue);
        }}

        /* Section cards */
        .section {{
            background: var(--bg-card);
            border-radius: 20px;
            border: 1px solid var(--border);
            padding: 2rem;
            margin-bottom: 2rem;
            box-shadow: var(--shadow-lg);
            transition: border-color 0.3s;
        }}

        .section:hover {{
            border-color: rgba(59, 130, 246, 0.3);
        }}

        .section-header {{
            display: flex;
            align-items: center;
            gap: 0.75rem;
            margin-bottom: 1.5rem;
            padding-bottom: 1rem;
            border-bottom: 1px solid var(--border);
        }}

        .section-icon {{
            width: 40px;
            height: 40px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.2rem;
        }}

        .section-icon.blue {{ background: rgba(59, 130, 246, 0.15); }}
        .section-icon.purple {{ background: rgba(139, 92, 246, 0.15); }}
        .section-icon.cyan {{ background: rgba(6, 182, 212, 0.15); }}
        .section-icon.emerald {{ background: rgba(16, 185, 129, 0.15); }}
        .section-icon.amber {{ background: rgba(245, 158, 11, 0.15); }}

        .section h2 {{
            font-size: 1.3rem;
            font-weight: 700;
            letter-spacing: -0.01em;
        }}

        .section-subtitle {{
            font-size: 0.85rem;
            color: var(--text-muted);
            margin-top: 0.15rem;
        }}

        /* Charts */
        .chart-container {{
            position: relative;
            height: 350px;
            margin: 1rem 0;
        }}

        /* Data Tables */
        .data-table-wrapper {{
            overflow-x: auto;
            margin-top: 1.5rem;
            border-radius: 12px;
            border: 1px solid var(--border);
        }}

        table {{
            width: 100%;
            border-collapse: collapse;
            font-size: 0.85rem;
        }}

        thead th {{
            background: rgba(59, 130, 246, 0.08);
            padding: 0.75rem 1rem;
            text-align: right;
            font-weight: 600;
            color: var(--text-secondary);
            white-space: nowrap;
            border-bottom: 2px solid var(--border);
        }}

        thead th:first-child {{
            text-align: left;
            position: sticky;
            left: 0;
            background: rgba(59, 130, 246, 0.12);
            z-index: 1;
        }}

        tbody td {{
            padding: 0.6rem 1rem;
            text-align: right;
            border-bottom: 1px solid rgba(42, 53, 80, 0.5);
            color: var(--text-secondary);
            white-space: nowrap;
        }}

        tbody td:first-child {{
            text-align: left;
            font-weight: 500;
            color: var(--text-primary);
            position: sticky;
            left: 0;
            background: var(--bg-card);
            z-index: 1;
        }}

        tbody tr:hover td {{
            background: rgba(59, 130, 246, 0.04);
        }}

        tbody tr:hover td:first-child {{
            background: rgba(59, 130, 246, 0.08);
        }}

        .val-positive {{ color: var(--accent-emerald); }}
        .val-negative {{ color: var(--accent-rose); }}

        /* Note banner */
        .note-banner {{
            background: rgba(245, 158, 11, 0.08);
            border: 1px solid rgba(245, 158, 11, 0.25);
            border-radius: 12px;
            padding: 1rem 1.25rem;
            margin-bottom: 1.5rem;
            display: flex;
            gap: 0.75rem;
            align-items: flex-start;
            font-size: 0.85rem;
            color: var(--accent-amber);
        }}

        .note-banner .icon {{ font-size: 1.1rem; flex-shrink: 0; margin-top: 0.1rem; }}

        /* Footer */
        .footer {{
            text-align: center;
            padding: 2rem;
            color: var(--text-muted);
            font-size: 0.8rem;
        }}

        /* Responsive */
        @media (max-width: 768px) {{
            .container {{ padding: 1rem; }}
            .header h1 {{ font-size: 1.75rem; }}
            .meta-grid {{ gap: 1rem; }}
            .meta-item {{ min-width: 130px; padding: 0.75rem 1rem; }}
            .meta-value {{ font-size: 1.2rem; }}
            .chart-container {{ height: 280px; }}
        }}
    </style>
</head>
<body>
    <div class="container">
        <!-- Header -->
        <header class="header" id="report-header">
            <h1 id="company-name"></h1>
            <p style="color: var(--text-secondary); font-size: 0.95rem;">Financial Report &mdash; Screener.in Export</p>
            <div class="meta-grid" id="meta-grid"></div>
        </header>

        <!-- Section 1: Shareholding Pattern -->
        <section class="section" id="section-shareholding">
            <div class="section-header">
                <div class="section-icon blue">📊</div>
                <div>
                    <h2>Shareholding Pattern</h2>
                    <div class="section-subtitle">Promoter, Institutional & Public holdings over time</div>
                </div>
            </div>
            {''.join([] if has_real_shareholding else ['<div class="note-banner"><span class="icon">⚠️</span><span>The Screener.in export does not include shareholding pattern data. The chart below shows a <strong>derived proxy</strong> using Balance Sheet capital structure.</span></div>'])}
            <div class="chart-container">
                <canvas id="chart-shareholding"></canvas>
            </div>
            <div class="data-table-wrapper" id="table-shareholding"></div>
        </section>

        <!-- Section 2: Equity Capital -->
        <section class="section" id="section-equity">
            <div class="section-header">
                <div class="section-icon purple">💰</div>
                <div>
                    <h2>Equity Capital</h2>
                    <div class="section-subtitle">Equity Share Capital over years</div>
                </div>
            </div>
            <div class="chart-container">
                <canvas id="chart-equity"></canvas>
            </div>
        </section>

        <!-- Bonus: P&L Annual -->
        <section class="section" id="section-pnl">
            <div class="section-header">
                <div class="section-icon emerald">📈</div>
                <div>
                    <h2>Profit &amp; Loss (Annual)</h2>
                    <div class="section-subtitle">Revenue, expenses, and profitability trends</div>
                </div>
            </div>
            <div class="chart-container">
                <canvas id="chart-pnl"></canvas>
            </div>
            <div class="data-table-wrapper" id="table-pnl"></div>
        </section>

        <!-- Bonus: Quarterly -->
        <section class="section" id="section-quarterly">
            <div class="section-header">
                <div class="section-icon cyan">📅</div>
                <div>
                    <h2>Quarterly Results</h2>
                    <div class="section-subtitle">Recent quarterly performance</div>
                </div>
            </div>
            <div class="chart-container">
                <canvas id="chart-quarterly"></canvas>
            </div>
            <div class="data-table-wrapper" id="table-quarterly"></div>
        </section>

        <!-- Bonus: Balance Sheet -->
        <section class="section" id="section-bs">
            <div class="section-header">
                <div class="section-icon amber">🏦</div>
                <div>
                    <h2>Balance Sheet</h2>
                    <div class="section-subtitle">Assets, liabilities, and equity structure</div>
                </div>
            </div>
            <div class="chart-container">
                <canvas id="chart-bs"></canvas>
            </div>
            <div class="data-table-wrapper" id="table-bs"></div>
        </section>

        <!-- Price -->
        <section class="section" id="section-price">
            <div class="section-header">
                <div class="section-icon blue">💹</div>
                <div>
                    <h2>Stock Price History</h2>
                    <div class="section-subtitle">Historical closing prices</div>
                </div>
            </div>
            <div class="chart-container">
                <canvas id="chart-price"></canvas>
            </div>
        </section>

        <footer class="footer">
            <p>Generated from Screener.in export &bull; Data as of export date</p>
        </footer>
    </div>

    <script>
        const DATA = {json_data};
        const SHAREHOLDING = {shareholding_json};

        // --- Chart.js defaults ---
        Chart.defaults.color = '#94a3b8';
        Chart.defaults.borderColor = 'rgba(42, 53, 80, 0.5)';
        Chart.defaults.font.family = "'Inter', sans-serif";
        Chart.defaults.plugins.tooltip.backgroundColor = '#1a2234';
        Chart.defaults.plugins.tooltip.borderColor = '#2a3550';
        Chart.defaults.plugins.tooltip.borderWidth = 1;
        Chart.defaults.plugins.tooltip.cornerRadius = 8;
        Chart.defaults.plugins.tooltip.padding = 12;

        // --- Populate Header ---
        document.getElementById('company-name').textContent = DATA.company_name;

        const metaGrid = document.getElementById('meta-grid');
        const metaItems = [
            {{ label: 'Current Price', value: DATA.current_price ? '₹' + DATA.current_price : 'N/A' }},
            {{ label: 'Market Cap', value: DATA.market_cap ? '₹' + DATA.market_cap + ' Cr' : 'N/A' }},
            {{ label: 'Face Value', value: DATA.face_value ? '₹' + DATA.face_value : 'N/A' }},
        ];
        metaItems.forEach(item => {{
            const div = document.createElement('div');
            div.className = 'meta-item';
            div.innerHTML = `<div class="meta-label">${{item.label}}</div><div class="meta-value">${{item.value}}</div>`;
            metaGrid.appendChild(div);
        }});

        // --- Helper: create gradient ---
        function createGradient(ctx, color, alpha1 = 0.3, alpha2 = 0) {{
            const gradient = ctx.createLinearGradient(0, 0, 0, 350);
            gradient.addColorStop(0, color.replace('1)', alpha1 + ')'));
            gradient.addColorStop(1, color.replace('1)', alpha2 + ')'));
            return gradient;
        }}

        // --- Colors ---
        const colors = {{
            blue: 'rgba(59, 130, 246, 1)',
            purple: 'rgba(139, 92, 246, 1)',
            cyan: 'rgba(6, 182, 212, 1)',
            emerald: 'rgba(16, 185, 129, 1)',
            amber: 'rgba(245, 158, 11, 1)',
            rose: 'rgba(244, 63, 94, 1)',
            pink: 'rgba(236, 72, 153, 1)',
        }};

        // --- Section 1: Shareholding Pattern ---
        (function() {{
            const ctx = document.getElementById('chart-shareholding').getContext('2d');

            if (SHAREHOLDING && SHAREHOLDING.rows && SHAREHOLDING.rows.length > 0) {{
                // ── Real shareholding data from Playwright scrape ──
                const quarters = SHAREHOLDING.quarters || [];
                const colorPalette = [colors.blue, colors.purple, colors.emerald, colors.cyan, colors.amber, colors.rose, colors.pink];

                const datasets = SHAREHOLDING.rows.map((row, i) => {{
                    const c = colorPalette[i % colorPalette.length];
                    return {{
                        label: row.label,
                        data: row.values.slice(0, quarters.length),
                        borderColor: c,
                        backgroundColor: createGradient(ctx, c, 0.15, 0),
                        fill: false,
                        tension: 0.4,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        borderWidth: 2.5,
                    }};
                }});

                new Chart(ctx, {{
                    type: 'line',
                    data: {{ labels: quarters, datasets }},
                    options: {{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {{
                            legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                        }},
                        scales: {{
                            y: {{
                                beginAtZero: true,
                                max: 100,
                                ticks: {{ callback: v => v + '%' }},
                                grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                            }},
                            x: {{ grid: {{ display: false }} }},
                        }},
                    }},
                }});

                // Build shareholding table
                if (typeof buildTable === 'function') {{
                    buildTable('table-shareholding', quarters,
                        SHAREHOLDING.rows.map(r => ({{ key: r.label, label: r.label, values: r.values.slice(0, quarters.length) }})));
                }}
            }} else {{
                // ── Fallback: Derived proxy from Balance Sheet ──
                const bs = DATA.balance_sheet;
                const dates = bs.dates.filter(d => d);
                const equity = bs.rows.equity_share_capital.values;
                const borrowings = bs.rows.borrowings.values;
                const otherLiab = bs.rows.other_liabilities.values;

                const promoter = [], institutional = [], publicH = [];
                for (let i = 0; i < dates.length; i++) {{
                    const total = Math.abs(equity[i]) + Math.abs(borrowings[i]) + Math.abs(otherLiab[i]);
                    if (total > 0) {{
                        promoter.push(+((Math.abs(equity[i]) / total * 100).toFixed(2)));
                        institutional.push(+((Math.abs(borrowings[i]) / total * 100).toFixed(2)));
                        publicH.push(+((Math.abs(otherLiab[i]) / total * 100).toFixed(2)));
                    }} else {{
                        promoter.push(0); institutional.push(0); publicH.push(0);
                    }}
                }}

                new Chart(ctx, {{
                    type: 'line',
                    data: {{
                        labels: dates,
                        datasets: [
                            {{ label: 'Equity Capital %', data: promoter, borderColor: colors.blue, backgroundColor: createGradient(ctx, colors.blue, 0.2, 0), fill: true, tension: 0.4, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.5 }},
                            {{ label: 'Borrowings %', data: institutional, borderColor: colors.purple, backgroundColor: createGradient(ctx, colors.purple, 0.2, 0), fill: true, tension: 0.4, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.5 }},
                            {{ label: 'Other Liabilities %', data: publicH, borderColor: colors.emerald, backgroundColor: createGradient(ctx, colors.emerald, 0.2, 0), fill: true, tension: 0.4, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.5 }},
                        ]
                    }},
                    options: {{
                        responsive: true, maintainAspectRatio: false,
                        plugins: {{ legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }} }},
                        scales: {{
                            y: {{ beginAtZero: true, max: 100, ticks: {{ callback: v => v + '%' }}, grid: {{ color: 'rgba(42, 53, 80, 0.3)' }} }},
                            x: {{ grid: {{ display: false }} }},
                        }},
                    }},
                }});
            }}
        }})();

        // --- Section 2: Equity Capital ---
        (function() {{
            const bs = DATA.balance_sheet;
            const dates = bs.dates.filter(d => d);
            const equityVals = bs.rows.equity_share_capital.values.slice(0, dates.length);

            const ctx = document.getElementById('chart-equity').getContext('2d');
            new Chart(ctx, {{
                type: 'line',
                data: {{
                    labels: dates,
                    datasets: [{{
                        label: 'Equity Share Capital (Cr)',
                        data: equityVals,
                        borderColor: colors.purple,
                        backgroundColor: createGradient(ctx, colors.purple, 0.25, 0),
                        fill: true,
                        tension: 0.4,
                        pointRadius: 5,
                        pointHoverRadius: 8,
                        borderWidth: 3,
                        pointBackgroundColor: colors.purple,
                    }}]
                }},
                options: {{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {{
                        legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                    }},
                    scales: {{
                        y: {{
                            beginAtZero: true,
                            ticks: {{ callback: v => '₹' + v + ' Cr' }},
                            grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                        }},
                        x: {{ grid: {{ display: false }} }},
                    }},
                }},
            }});
        }})();

        // --- P&L Annual ---
        (function() {{
            const pnl = DATA.annual_pnl;
            const dates = pnl.dates.filter(d => d);
            const ctx = document.getElementById('chart-pnl').getContext('2d');

            new Chart(ctx, {{
                type: 'line',
                data: {{
                    labels: dates,
                    datasets: [
                        {{
                            label: 'Sales',
                            data: pnl.rows.sales.values.slice(0, dates.length),
                            borderColor: colors.cyan,
                            backgroundColor: 'transparent',
                            tension: 0.4,
                            pointRadius: 4,
                            borderWidth: 2.5,
                        }},
                        {{
                            label: 'Net Profit',
                            data: pnl.rows.net_profit.values.slice(0, dates.length),
                            borderColor: colors.emerald,
                            backgroundColor: createGradient(ctx, colors.emerald, 0.15, 0),
                            fill: true,
                            tension: 0.4,
                            pointRadius: 4,
                            borderWidth: 2.5,
                        }},
                        {{
                            label: 'Other Income',
                            data: pnl.rows.other_income.values.slice(0, dates.length),
                            borderColor: colors.amber,
                            backgroundColor: 'transparent',
                            tension: 0.4,
                            pointRadius: 4,
                            borderWidth: 2,
                            borderDash: [5, 5],
                        }},
                    ]
                }},
                options: {{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {{
                        legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                    }},
                    scales: {{
                        y: {{
                            ticks: {{ callback: v => '₹' + v + ' Cr' }},
                            grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                        }},
                        x: {{ grid: {{ display: false }} }},
                    }},
                }},
            }});

            // Table
            const tableKeys = ['sales', 'employee_cost', 'selling_admin', 'other_expenses',
                               'other_income', 'depreciation', 'interest', 'pbt', 'tax', 'net_profit'];
            const labels = ['Sales', 'Employee Cost', 'Selling & Admin', 'Other Expenses',
                           'Other Income', 'Depreciation', 'Interest', 'Profit Before Tax', 'Tax', 'Net Profit'];
            buildTable('table-pnl', dates, tableKeys.map((k, i) => ({{ key: k, label: labels[i], values: pnl.rows[k].values.slice(0, dates.length) }})));
        }})();

        // --- Quarterly ---
        (function() {{
            const qtr = DATA.quarterly_pnl;
            const dates = qtr.dates.filter(d => d);
            const ctx = document.getElementById('chart-quarterly').getContext('2d');

            new Chart(ctx, {{
                type: 'bar',
                data: {{
                    labels: dates,
                    datasets: [
                        {{
                            label: 'Sales',
                            data: qtr.rows.sales.values.slice(0, dates.length),
                            backgroundColor: 'rgba(6, 182, 212, 0.7)',
                            borderColor: colors.cyan,
                            borderWidth: 1,
                            borderRadius: 4,
                        }},
                        {{
                            label: 'Net Profit',
                            data: qtr.rows.net_profit.values.slice(0, dates.length),
                            backgroundColor: 'rgba(16, 185, 129, 0.7)',
                            borderColor: colors.emerald,
                            borderWidth: 1,
                            borderRadius: 4,
                        }},
                    ]
                }},
                options: {{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {{
                        legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                    }},
                    scales: {{
                        y: {{
                            ticks: {{ callback: v => '₹' + v + ' Cr' }},
                            grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                        }},
                        x: {{ grid: {{ display: false }} }},
                    }},
                }},
            }});

            const tableKeys = ['sales', 'expenses', 'operating_profit', 'depreciation', 'pbt', 'net_profit'];
            const labels = ['Sales', 'Expenses', 'Operating Profit', 'Depreciation', 'Profit Before Tax', 'Net Profit'];
            buildTable('table-quarterly', dates, tableKeys.map((k, i) => ({{ key: k, label: labels[i], values: qtr.rows[k].values.slice(0, dates.length) }})));
        }})();

        // --- Balance Sheet ---
        (function() {{
            const bs = DATA.balance_sheet;
            const dates = bs.dates.filter(d => d);
            const ctx = document.getElementById('chart-bs').getContext('2d');

            new Chart(ctx, {{
                type: 'bar',
                data: {{
                    labels: dates,
                    datasets: [
                        {{
                            label: 'Equity',
                            data: bs.rows.equity_share_capital.values.slice(0, dates.length),
                            backgroundColor: 'rgba(59, 130, 246, 0.7)',
                            borderColor: colors.blue,
                            borderWidth: 1,
                            borderRadius: 4,
                            stack: 'stack1',
                        }},
                        {{
                            label: 'Reserves',
                            data: bs.rows.reserves.values.slice(0, dates.length),
                            backgroundColor: 'rgba(244, 63, 94, 0.7)',
                            borderColor: colors.rose,
                            borderWidth: 1,
                            borderRadius: 4,
                            stack: 'stack1',
                        }},
                        {{
                            label: 'Borrowings',
                            data: bs.rows.borrowings.values.slice(0, dates.length),
                            backgroundColor: 'rgba(245, 158, 11, 0.7)',
                            borderColor: colors.amber,
                            borderWidth: 1,
                            borderRadius: 4,
                            stack: 'stack1',
                        }},
                    ]
                }},
                options: {{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {{
                        legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                    }},
                    scales: {{
                        y: {{
                            ticks: {{ callback: v => '₹' + v + ' Cr' }},
                            grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                        }},
                        x: {{ grid: {{ display: false }} }},
                    }},
                }},
            }});

            const tableKeys = ['equity_share_capital', 'reserves', 'borrowings', 'other_liabilities',
                               'total_liabilities', 'other_assets', 'total_assets', 'cash_bank'];
            const labels = ['Equity Share Capital', 'Reserves', 'Borrowings', 'Other Liabilities',
                           'Total Liabilities', 'Other Assets', 'Total Assets', 'Cash & Bank'];
            buildTable('table-bs', dates, tableKeys.map((k, i) => ({{ key: k, label: labels[i], values: bs.rows[k].values.slice(0, dates.length) }})));
        }})();

        // --- Price ---
        (function() {{
            const dates = DATA.price.dates.filter(d => d);
            const vals = DATA.price.values.slice(0, dates.length);
            const ctx = document.getElementById('chart-price').getContext('2d');

            new Chart(ctx, {{
                type: 'line',
                data: {{
                    labels: dates,
                    datasets: [{{
                        label: 'Stock Price (₹)',
                        data: vals,
                        borderColor: colors.amber,
                        backgroundColor: createGradient(ctx, colors.amber, 0.2, 0),
                        fill: true,
                        tension: 0.4,
                        pointRadius: 5,
                        pointHoverRadius: 8,
                        borderWidth: 3,
                        pointBackgroundColor: colors.amber,
                    }}]
                }},
                options: {{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {{
                        legend: {{ position: 'top', labels: {{ usePointStyle: true, padding: 20 }} }},
                    }},
                    scales: {{
                        y: {{
                            ticks: {{ callback: v => '₹' + v }},
                            grid: {{ color: 'rgba(42, 53, 80, 0.3)' }},
                        }},
                        x: {{ grid: {{ display: false }} }},
                    }},
                }},
            }});
        }})();

        // --- Helper: Build data table ---
        function buildTable(containerId, dates, rows) {{
            const container = document.getElementById(containerId);
            let html = '<table><thead><tr><th>Narration</th>';
            dates.forEach(d => {{ html += `<th>${{d}}</th>`; }});
            html += '</tr></thead><tbody>';

            rows.forEach(row => {{
                html += `<tr><td>${{row.label}}</td>`;
                row.values.forEach(v => {{
                    const cls = v > 0 ? 'val-positive' : (v < 0 ? 'val-negative' : '');
                    html += `<td class="${{cls}}">${{v !== 0 ? v.toFixed(2) : '—'}}</td>`;
                }});
                html += '</tr>';
            }});

            html += '</tbody></table>';
            container.innerHTML = html;
        }}
    </script>
</body>
</html>"""
    return html


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Generate HTML report from Screener.in export data.')
    parser.add_argument('--xlsx', default=None, help='Path to export.xlsx (default: ./export.xlsx)')
    parser.add_argument('--shareholding-json', default=None, help='Path to scraped shareholding.json')
    parser.add_argument('--output', default=None, help='Output HTML path (default: ./report.html)')
    args = parser.parse_args()

    script_dir = os.path.dirname(os.path.abspath(__file__))
    xlsx_path = args.xlsx or os.path.join(script_dir, 'export.xlsx')
    output_path = args.output or os.path.join(script_dir, 'report.html')

    print(f"Reading {xlsx_path}...")
    data = read_xlsx(xlsx_path)
    print(f"Company: {data['company_name']}")

    # Load optional shareholding data
    shareholding_data = None
    if args.shareholding_json and os.path.exists(args.shareholding_json):
        with open(args.shareholding_json, 'r') as f:
            shareholding_data = json.load(f)
        print(f"Loaded shareholding data: {len(shareholding_data.get('rows', []))} categories, {len(shareholding_data.get('quarters', []))} quarters")
    else:
        print("No shareholding JSON provided — using balance sheet proxy.")

    html = generate_html(data, shareholding_data=shareholding_data)
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(html)

    print(f"Report generated: {output_path}")
    print(f"Open in browser: file://{output_path}")
