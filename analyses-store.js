/**
 * Filesystem-backed store for per-company PDF analyses and AI Evaluate
 * results. Layout under ``playwright/output/<code>/``::
 *
 *   pdfs/<id>.pdf
 *   pdfs/<id>.meta.json
 *   analyses/pending/<id>.json   (awaiting user review)
 *   analyses/accepted/<id>.json  (merged into company data)
 *   ai_evaluate.json             (cached AI Evaluate output)
 */
import {
    existsSync, mkdirSync, readdirSync, readFileSync, renameSync,
    rmSync, writeFileSync,
} from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';

export function companyDir(outputDir, code) {
    return join(outputDir, code);
}

export function pdfsDir(outputDir, code) {
    const p = join(companyDir(outputDir, code), 'pdfs');
    if (!existsSync(p)) mkdirSync(p, { recursive: true });
    return p;
}

export function pendingDir(outputDir, code) {
    const p = join(companyDir(outputDir, code), 'analyses', 'pending');
    if (!existsSync(p)) mkdirSync(p, { recursive: true });
    return p;
}

export function acceptedDir(outputDir, code) {
    const p = join(companyDir(outputDir, code), 'analyses', 'accepted');
    if (!existsSync(p)) mkdirSync(p, { recursive: true });
    return p;
}

export function evaluatePath(outputDir, code) {
    return join(companyDir(outputDir, code), 'ai_evaluate.json');
}

export function newId() {
    return randomUUID().replace(/-/g, '').slice(0, 16);
}

function readJsonDir(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
            try {
                return JSON.parse(readFileSync(join(dir, f), 'utf-8'));
            } catch {
                return null;
            }
        })
        .filter(Boolean)
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export function listPending(outputDir, code) {
    return readJsonDir(pendingDir(outputDir, code));
}

export function listAccepted(outputDir, code) {
    return readJsonDir(acceptedDir(outputDir, code));
}

export function savePending(outputDir, code, record) {
    const dir = pendingDir(outputDir, code);
    const path = join(dir, `${record.id}.json`);
    writeFileSync(path, JSON.stringify(record, null, 2), 'utf-8');
    return record;
}

export function acceptPending(outputDir, code, id) {
    const src = join(pendingDir(outputDir, code), `${id}.json`);
    if (!existsSync(src)) throw new Error(`Pending analysis ${id} not found`);
    const dst = join(acceptedDir(outputDir, code), `${id}.json`);
    const record = JSON.parse(readFileSync(src, 'utf-8'));
    record.status = 'accepted';
    record.acceptedAt = new Date().toISOString();
    writeFileSync(dst, JSON.stringify(record, null, 2), 'utf-8');
    rmSync(src, { force: true });
    return record;
}

export function rejectPending(outputDir, code, id) {
    const src = join(pendingDir(outputDir, code), `${id}.json`);
    if (!existsSync(src)) throw new Error(`Pending analysis ${id} not found`);
    rmSync(src, { force: true });
}

export function deleteAccepted(outputDir, code, id) {
    const src = join(acceptedDir(outputDir, code), `${id}.json`);
    if (!existsSync(src)) throw new Error(`Accepted analysis ${id} not found`);
    rmSync(src, { force: true });
}

export function readEvaluate(outputDir, code) {
    const p = evaluatePath(outputDir, code);
    if (!existsSync(p)) return null;
    try {
        return JSON.parse(readFileSync(p, 'utf-8'));
    } catch {
        return null;
    }
}

export function writeEvaluate(outputDir, code, record) {
    writeFileSync(evaluatePath(outputDir, code), JSON.stringify(record, null, 2), 'utf-8');
    return record;
}

/** Build a chronological timeline from accepted analyses. */
export function buildTimeline(accepted) {
    const events = [];
    for (const a of accepted) {
        const src = a.source || a.filename || 'document';
        for (const ev of (a.analysis?.events || [])) {
            if (!ev || !ev.date) continue;
            events.push({
                date: String(ev.date),
                title: ev.title || '',
                description: ev.description || '',
                importance: ev.importance || 'medium',
                source: src,
                analysisId: a.id,
            });
        }
    }
    events.sort((a, b) => a.date.localeCompare(b.date));
    return events;
}

/** Move the unused export keep-alive line so linters don't complain. */
export const __used = { renameSync };
