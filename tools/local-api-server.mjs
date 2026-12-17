// Local Node dev server for VerifyFlux /api/* serverless handlers (no Vercel CLI required).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'api');
const envPath = path.join(rootDir, '.env');

if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
}

const PORT = Number(process.env.LOCAL_API_PORT) || 3000;

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', (chunk) => {
            total += chunk.length;
            if (total > 15 * 1024 * 1024) {
                reject(new Error('Payload too large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (chunks.length === 0) return resolve({});
            const raw = Buffer.concat(chunks).toString('utf8');
            const ct = req.headers['content-type'] || '';
            if (ct.includes('application/json')) {
                try {
                    return resolve(JSON.parse(raw));
                } catch {
                    return resolve({});
                }
            }
            return resolve(raw);
        });
        req.on('error', reject);
    });
}

function wrapResponse(res) {
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (obj) => {
        if (!res.headersSent) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify(obj));
        return res;
    };
    res.send = (val) => {
        if (typeof val === 'object' && val !== null && !Buffer.isBuffer(val)) {
            return res.json(val);
        }
        res.end(val);
        return res;
    };
    return res;
}

const server = http.createServer(async (req, res) => {
    wrapResponse(res);

    try {
        const url = new URL(req.url || '/', `http://localhost:${PORT}`);
        if (!url.pathname.startsWith('/api/')) {
            return res.status(404).json({ error: 'Not Found' });
        }

        const rel = url.pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
        const query = {};
        for (const [k, v] of url.searchParams.entries()) {
            query[k] = v;
        }

        let candidate = path.resolve(apiDir, `${rel}.js`);
        if (rel === 'v1' || rel.startsWith('v1/')) {
            candidate = path.resolve(apiDir, 'v1.js');
            query.__path = rel === 'v1' ? '' : rel.slice(3);
        } else if (rel === 'dashboard/asset' && !fs.existsSync(candidate)) {
            candidate = path.resolve(apiDir, 'dashboard.js');
            query.__asset = '1';
        }

        if (!candidate.startsWith(apiDir + path.sep) || !fs.existsSync(candidate)) {
            return res.status(404).json({ error: `API route not found: ${url.pathname}` });
        }

        req.query = query;
        req.body = ['POST', 'PUT', 'PATCH'].includes(req.method || '')
            ? await readBody(req)
            : {};

        const mod = await import(pathToFileURL(candidate).href);
        if (typeof mod.default !== 'function') {
            return res.status(500).json({ error: 'Invalid API handler' });
        }
        await mod.default(req, res);
    } catch (err) {
        console.error('[Local API Error]', err);
        if (!res.headersSent) {
            res.status(500).json({ error: err.message || 'Internal server error' });
        }
    }
});

server.listen(PORT, () => {
    console.log(`[Local API] Serving VerifyFlux /api/* on http://localhost:${PORT}`);
});
