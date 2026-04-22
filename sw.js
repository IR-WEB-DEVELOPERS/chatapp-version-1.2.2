// ============================================================
//  EduChat Service Worker v5
//  - Network-first caching
//  - Background notifications via Firestore REST API (FREE plan)
//  - No Cloud Functions needed
// ============================================================

const SW_VERSION  = 'educhat-v5';
const CACHE_NAME  = SW_VERSION;
const OFFLINE_URL = '/index.html';

const PRECACHE = [
    '/', '/index.html', '/chat.html', '/chat.css', '/login.css',
    '/login.js', '/call-styles.css', '/emojiPicker.css', '/emojiPicker.js',
    '/driveFileShare.js', '/memoryCache.js', '/sessionCache.js',
    '/cacheManager.js', '/hybridCache.js', '/manifest.json', '/icon-192.png',
];

// ── Firebase config (SW లో duplicate చేయాలి) ─────────────────
const FB_PROJECT  = 'chat-app-a0f95';
const FB_API_KEY  = 'AIzaSyBclTC8gK3QKi1X6Q-YCK2jT38yJ83xOcQ';

// ── Install ───────────────────────────────────────────────────
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)).catch(() => {})
    );
});

// ── Activate ──────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then(keys => {
            const oldCaches = keys.filter(k => k !== CACHE_NAME);
            const isUpdate  = oldCaches.length > 0;
            return Promise.all(oldCaches.map(k => caches.delete(k)))
                .then(() => self.clients.claim())
                .then(() => {
                    if (!isUpdate) return; // First install — don't show banner
                    return self.clients.matchAll({ type: 'window' }).then(clients => {
                        clients.forEach(c => c.postMessage({ type: 'SW_UPDATED', version: SW_VERSION }));
                    });
                });
        })
    );
});

// ── Fetch: Network-first for HTML, cache-first for assets ─────
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    if (
        event.request.method !== 'GET' ||
        url.pathname === '/firebase-messaging-sw.js' ||
        url.hostname.includes('firestore.googleapis.com') ||
        url.hostname.includes('firebase') ||
        url.hostname.includes('googleapis.com') ||
        url.hostname.includes('gstatic.com') ||
        url.hostname.includes('fcm.googleapis.com')
    ) return;

    if (event.request.destination === 'document') {
        event.respondWith(
            fetch(event.request)
                .then(response => {
                    if (response?.status === 200) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
                    }
                    return response;
                })
                .catch(() => caches.match(event.request).then(r => r || caches.match(OFFLINE_URL)))
        );
        return;
    }

    event.respondWith(
        caches.match(event.request).then(cached => {
            const fetchPromise = fetch(event.request).then(response => {
                if (response?.status === 200 && response.type === 'basic') {
                    caches.open(CACHE_NAME).then(c => c.put(event.request, response.clone()));
                }
                return response;
            });
            return cached || fetchPromise;
        })
    );
});

// ── Background Notification Listener ─────────────────────────
// App page నుండి uid వస్తే, Firestore REST API poll చేస్తాం
// Cloud Functions అక్కరలేదు — FREE plan లో పని చేస్తుంది

let bgListenUid       = null;
let bgListenChatIds   = [];
let bgPollInterval    = null;
let bgLastMsgTimestamp = {};

self.addEventListener('message', (event) => {
    if (event.data?.type === 'START_NOTIFICATION_LISTEN') {
        bgListenUid = event.data.uid;
        console.log('[SW] Starting background listener for:', bgListenUid);
        startBackgroundPoll();
    }
    if (event.data?.type === 'UPDATE_CHAT_IDS') {
        bgListenChatIds = event.data.chatIds || [];
    }
    if (event.data?.type === 'UPDATE_LAST_TIMESTAMP') {
        bgLastMsgTimestamp[event.data.chatId] = event.data.timestamp;
    }
    if (event.data?.type === 'STOP_NOTIFICATION_LISTEN') {
        stopBackgroundPoll();
    }
});

function startBackgroundPoll() {
    if (bgPollInterval) clearInterval(bgPollInterval);
    // Poll every 15 seconds when app is in background
    bgPollInterval = setInterval(checkForNewMessages, 15000);
}

function stopBackgroundPoll() {
    if (bgPollInterval) { clearInterval(bgPollInterval); bgPollInterval = null; }
}

async function checkForNewMessages() {
    // Only poll when all windows are hidden
    const clients = await self.clients.matchAll({ type: 'window' });
    const allHidden = clients.every(c => !c.focused);
    if (!allHidden || !bgListenUid) return;

    // Query Firestore REST for new messages sent TO this user
    try {
        const sinceMs    = Date.now() - 20000; // last 20 seconds
        const sinceISO   = new Date(sinceMs).toISOString();
        // Firestore REST: query messages where participants array contains uid
        const url = `https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents:runQuery?key=${FB_API_KEY}`;
        const body = {
            structuredQuery: {
                from: [{ collectionId: 'messages' }],
                where: {
                    compositeFilter: {
                        op: 'AND',
                        filters: [
                            {
                                fieldFilter: {
                                    field: { fieldPath: 'participants' },
                                    op: 'ARRAY_CONTAINS',
                                    value: { stringValue: bgListenUid }
                                }
                            },
                            {
                                fieldFilter: {
                                    field: { fieldPath: 'sender' },
                                    op: 'NOT_EQUAL',
                                    value: { stringValue: bgListenUid }
                                }
                            }
                        ]
                    }
                },
                orderBy: [{ field: { fieldPath: 'time' }, direction: 'DESCENDING' }],
                limit: 5
            }
        };

        const res  = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        if (!Array.isArray(data)) return;

        for (const item of data) {
            if (!item.document) continue;
            const fields   = item.document.fields || {};
            const msgTime  = fields.time?.timestampValue || fields.time?.stringValue;
            if (!msgTime) continue;

            const msgMs    = new Date(msgTime).getTime();
            const chatId   = fields.chatId?.stringValue || '';
            const lastSeen = bgLastMsgTimestamp[chatId] || sinceMs;

            if (msgMs <= lastSeen) continue; // Already seen this message

            bgLastMsgTimestamp[chatId] = msgMs;

            const text       = fields.text?.stringValue || '📎 New message';
            const senderName = fields.senderName?.stringValue || 'New Message';

            self.registration.showNotification(senderName, {
                body:    text.substring(0, 100),
                icon:    '/icon-192.png',
                badge:   '/icon-192.png',
                tag:     `educhat-${chatId}`,
                renotify: true,
                vibrate: [200, 100, 200],
                data:    { url: '/chat.html' }
            });
        }
    } catch (e) {
        // Silently ignore — network might be unavailable
        console.log('[SW] Background poll error:', e.message);
    }
}

// ── Push notifications (FCM — if functions deployed) ──────────
self.addEventListener('push', (event) => {
    let data = { title: 'EduChat', body: 'New message', icon: '/icon-192.png', tag: 'educhat-msg' };
    try { if (event.data) data = { ...data, ...event.data.json() }; } catch(e) {}

    event.waitUntil(
        self.registration.showNotification(data.title, {
            body:    data.body,
            icon:    data.icon || '/icon-192.png',
            badge:   '/icon-192.png',
            tag:     data.tag  || 'educhat-msg',
            renotify: true,
            data:    { url: data.url || '/chat.html' },
            vibrate: [200, 100, 200],
        })
    );
});

// ── Notification click ─────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl = event.notification.data?.url || '/chat.html';
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
            for (const client of clients) {
                if (client.url.includes(self.location.origin) && 'focus' in client) {
                    return client.focus();
                }
            }
            return self.clients.openWindow(targetUrl);
        })
    );
});
