/**
 * Minimal PDF -> text extractor used by the upload endpoint.
 *
 * Uses pdfjs-dist's legacy build (Node-compatible, no DOM deps). We load it
 * dynamically so the server still boots if the dependency is missing — the
 * upload route will surface a clean error instead.
 */
import { readFileSync } from 'fs';

let _pdfjs = null;
async function getPdfjs() {
    if (_pdfjs) return _pdfjs;
    try {
        _pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    } catch (err) {
        throw new Error(
            `pdfjs-dist is not installed. Run \`npm install\` to enable PDF uploads. (${err.message})`
        );
    }
    return _pdfjs;
}

export async function extractPdfText(filePath) {
    const pdfjs = await getPdfjs();
    const data = new Uint8Array(readFileSync(filePath));
    const doc = await pdfjs.getDocument({
        data,
        // Silence worker warning in Node.
        useWorkerFetch: false,
        isEvalSupported: false,
        useSystemFonts: true,
    }).promise;

    const pageCount = doc.numPages;
    const pages = [];
    for (let i = 1; i <= pageCount; i += 1) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const text = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        pages.push(text);
    }
    await doc.destroy();
    return {
        text: pages.join('\n\n'),
        pageCount,
    };
}
