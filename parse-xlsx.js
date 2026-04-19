/**
 * Parse Screener.in export.xlsx and return structured financial data.
 * JS port of generate_report.py's read_xlsx() function.
 */
import XLSX from 'xlsx';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(val) {
    if (val instanceof Date) {
        return `${MONTHS[val.getMonth()]} ${val.getFullYear()}`;
    }
    if (typeof val === 'number') {
        // Excel serial date
        const d = XLSX.SSF.parse_date_code(val);
        if (d) return `${MONTHS[d.m - 1]} ${d.y}`;
    }
    return val ? String(val) : null;
}

function cellVal(ws, row, col) {
    const addr = XLSX.utils.encode_cell({ r: row - 1, c: col - 1 });
    const cell = ws[addr];
    return cell ? cell.v : null;
}

function readDates(ws, row, colStart, colEnd) {
    const dates = [];
    for (let col = colStart; col <= colEnd; col++) {
        dates.push(formatDate(cellVal(ws, row, col)));
    }
    return dates;
}

function readRow(ws, rowNum, numCols) {
    const label = cellVal(ws, rowNum, 1);
    const values = [];
    for (let col = 2; col < 2 + numCols; col++) {
        const v = cellVal(ws, rowNum, col);
        values.push(v !== null && v !== undefined ? v : 0);
    }
    return { label, values };
}

export function parseXlsx(filepath) {
    const wb = XLSX.readFile(filepath);
    const ws = wb.Sheets['Data Sheet'];
    if (!ws) throw new Error('No "Data Sheet" found in workbook');

    const data = {};

    // Company Info
    data.company_name = cellVal(ws, 1, 2) || 'Unknown Company';
    data.face_value = cellVal(ws, 7, 2);
    data.current_price = cellVal(ws, 8, 2);
    data.market_cap = cellVal(ws, 9, 2);

    // --- PROFIT & LOSS (Annual) ---
    const annualDates = readDates(ws, 16, 2, 11);
    const pnlMapping = [
        [17, 'sales'], [22, 'employee_cost'], [23, 'selling_admin'],
        [24, 'other_expenses'], [25, 'other_income'], [26, 'depreciation'],
        [27, 'interest'], [28, 'pbt'], [29, 'tax'], [30, 'net_profit'],
        [31, 'dividend']
    ];
    const pnlRows = {};
    for (const [row, key] of pnlMapping) {
        pnlRows[key] = readRow(ws, row, annualDates.length);
    }
    data.annual_pnl = { dates: annualDates, rows: pnlRows };

    // --- QUARTERS ---
    const qtrDates = readDates(ws, 41, 2, 11);
    const qtrMapping = [
        [42, 'sales'], [43, 'expenses'], [44, 'other_income'],
        [45, 'depreciation'], [46, 'interest'], [47, 'pbt'],
        [48, 'tax'], [49, 'net_profit'], [50, 'operating_profit']
    ];
    const qtrRows = {};
    for (const [row, key] of qtrMapping) {
        qtrRows[key] = readRow(ws, row, qtrDates.length);
    }
    data.quarterly_pnl = { dates: qtrDates, rows: qtrRows };

    // --- BALANCE SHEET ---
    const bsDates = readDates(ws, 56, 2, 11);
    const bsMapping = [
        [57, 'equity_share_capital'], [58, 'reserves'], [59, 'borrowings'],
        [60, 'other_liabilities'], [61, 'total_liabilities'],
        [62, 'net_block'], [63, 'cwip'], [64, 'investments'],
        [65, 'other_assets'], [66, 'total_assets'],
        [67, 'receivables'], [68, 'inventory'], [69, 'cash_bank'],
        [70, 'num_shares'], [72, 'face_value_bs']
    ];
    const bsRows = {};
    for (const [row, key] of bsMapping) {
        bsRows[key] = readRow(ws, row, bsDates.length);
    }
    data.balance_sheet = { dates: bsDates, rows: bsRows };

    // --- CASH FLOW ---
    const cfDates = readDates(ws, 81, 2, 11);
    const cfMapping = [
        [82, 'operating'], [83, 'investing'], [84, 'financing'], [85, 'net']
    ];
    const cfRows = {};
    for (const [row, key] of cfMapping) {
        cfRows[key] = readRow(ws, row, cfDates.length);
    }
    data.cash_flow = { dates: cfDates, rows: cfRows };

    // --- PRICE ---
    const priceValues = [];
    for (let col = 2; col <= 11; col++) {
        const v = cellVal(ws, 90, col);
        priceValues.push(v !== null && v !== undefined ? v : 0);
    }
    data.price = { dates: annualDates, values: priceValues };

    return data;
}
