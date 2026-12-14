// Report Generator - Service Worker
// Bump this version every time you upload a new index.html,
// so phones drop the old copy and fetch the new one.
const CACHE_VERSION = 'report-gen-v2';

// Files that make up the app. Missing ones are skipped, not fatal.
const APP_SHELL = [
    './',
    './index.html',
    './manifest.json',
    './logo.png'
];

// Libraries loaded from CDNs - cached so the app works offline on site.
const CDN_FILES = [
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.5.13/cropper.min.js',
    'https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Rajdhani:wght@400;500;600;700&display=swap'
];

// Install: pre-cache everything, one file at a time so one failure
// (e.g. no logo.png) doesn't stop the whole install.
self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_VERSION);
        await Promise.all([...APP_SHELL, ...CDN_FILES].map(async (url) => {
            try {
                const req = new Request(url, url.startsWith('http') ? { mode: 'no-cors' } : {});
                const res = await fetch(req);
                if (res.ok || res.type === 'opaque') await cache.put(url, res);
            } catch (err) { /* skip files that can't be fetched */ }
        }));
        await self.skipWaiting(); // activate the new version straight away
    })());
});

// Activate: delete caches from older versions and take control of open pages.
self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    // The page itself: network first, so updates show up as soon as you're online;
    // fall back to the cached copy when offline.
    if (req.mode === 'navigate' || (url.origin === self.location.origin && url.pathname.endsWith('.html'))) {
        event.respondWith((async () => {
            const cache = await caches.open(CACHE_VERSION);
            try {
                const fresh = await fetch(req);
                if (fresh.ok) cache.put('./index.html', fresh.clone());
                return fresh;
            } catch (err) {
                return (await cache.match(req)) ||
                       (await cache.match('./index.html')) ||
                       (await cache.match('./')) ||
                       new Response('Offline and no cached copy available.', { status: 503 });
            }
        })());
        return;
    }

    // Everything else (libraries, fonts, logo, manifest): cache first, then network,
    // saving anything new for next time.
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_VERSION);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
            const res = await fetch(req);
            if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
            return res;
        } catch (err) {
            return new Response('', { status: 504 });
        }
    })());
});
