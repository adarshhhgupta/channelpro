/*
 * Keeps ChannelPro quick on a bad connection, and opens it without one.
 * Files in /assets have their version in their name, so a copy of them is always right and comes first.
 * Everything else is asked for fresh, and the copy is only used when there is no connection.
 */
const KEPT = 'channelpro-v3';
const START = ['/', '/manifest.json', '/favicon.svg', '/icon-192.png'];
const MOST = 90;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(KEPT).then((cache) => cache.addAll(START)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name !== KEPT).map((name) => caches.delete(name)))));
  self.clients.claim();
});

/** Files of versions that are long gone are thrown away, the oldest first. */
async function keep(request, answer) {
  const cache = await caches.open(KEPT);
  await cache.put(request, answer);
  const files = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith('/assets/'));
  await Promise.all(files.slice(0, Math.max(0, files.length - MOST)).map((old) => cache.delete(old)));
}

const isPage = (answer) => (answer.headers.get('content-type') || '').includes('text/html');
const file = async (event) => {
  const copy = await caches.match(event.request);
  if (copy) return copy;
  const answer = await fetch(event.request);
  // A missing file is answered with the start page. That is not the file.
  if (answer.ok && !isPage(answer)) event.waitUntil(keep(event.request, answer.clone()));
  return answer;
};
const page = async (event) => {
  try {
    const answer = await fetch(event.request);
    if (answer.ok && event.request.mode === 'navigate' && isPage(answer)) event.waitUntil(keep('/', answer.clone()));
    return answer;
  } catch {
    return (await caches.match(event.request.mode === 'navigate' ? '/' : event.request)) || Response.error();
  }
};

self.addEventListener('fetch', (event) => {
  const { origin, pathname } = new URL(event.request.url);
  // Only our own files: a question to the server must fail honestly without a connection, not be answered from a copy.
  if (event.request.method !== 'GET' || origin !== self.location.origin || pathname === '/version.json') return;
  event.respondWith(pathname.startsWith('/assets/') ? file(event) : page(event));
});
