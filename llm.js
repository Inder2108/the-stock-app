/**
 * Node bridge that invokes the Python MLX analyzer sidecar.
 *
 * Spawns `python3 mlx_analyzer.py <command>` and pipes JSON on stdin. The
 * Python process returns a single JSON object on stdout of the form:
 *
 *     { ok: true,  analysis|evaluation: {...} }
 *     { ok: false, error: "..." }
 *
 * Errors from the sidecar (missing mlx_lm, missing model, JSON parse, etc.)
 * are surfaced as rejected promises so the Express handler can convert them
 * to clean 5xx responses.
 */
import { spawn } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SIDE_CAR = join(__dirname, 'mlx_analyzer.py');

const PY = process.env.PYTHON_BIN || 'python3';
const TIMEOUT_MS = Number(process.env.MLX_TIMEOUT_MS || 5 * 60 * 1000);

function runSidecar(command, payload) {
    return new Promise((resolve, reject) => {
        const proc = spawn(PY, [SIDE_CAR, command], {
            stdio: ['pipe', 'pipe', 'pipe'],
            env: process.env,
        });

        let stdout = '';
        let stderr = '';
        let done = false;

        const timeout = setTimeout(() => {
            if (done) return;
            done = true;
            proc.kill('SIGKILL');
            reject(new Error(`MLX sidecar timed out after ${TIMEOUT_MS}ms`));
        }, TIMEOUT_MS);

        proc.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
        proc.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });

        proc.on('error', (err) => {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            reject(new Error(`Failed to spawn python3: ${err.message}`));
        });

        proc.on('close', (code) => {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            let parsed;
            try {
                parsed = JSON.parse(stdout.trim());
            } catch {
                return reject(new Error(
                    `MLX sidecar produced non-JSON output (exit ${code}): ${stdout.slice(0, 500)}` +
                    (stderr ? `\nstderr: ${stderr.slice(0, 500)}` : '')
                ));
            }
            if (!parsed.ok) {
                return reject(new Error(parsed.error || 'MLX sidecar reported failure'));
            }
            resolve(parsed);
        });

        proc.stdin.end(JSON.stringify(payload));
    });
}

export function analyzePdfText({ company, code, source, text }) {
    return runSidecar('analyze-pdf', { company, code, source, text })
        .then((r) => r.analysis);
}

export function aiEvaluate({ company, code, context }) {
    return runSidecar('ai-evaluate', { company, code, context })
        .then((r) => r.evaluation);
}
