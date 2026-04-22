// ============================================================
//  firebase-messaging-sw.js
//  Required by Firebase Messaging compat SDK — MUST be at root.
//  Handles background push notifications when the app is closed.
// ============================================================

importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

firebase.initializeApp({
    apiKey:            "AIzaSyBclTC8gK3QKi1X6Q-YCK2jT38yJ83xOcQ",
    authDomain:        "chat-app-a0f95.firebaseapp.com",
    projectId:         "chat-app-a0f95",
    storageBucket:     "chat-app-a0f95.appspot.com",
    messagingSenderId: "754786153113",
    appId:             "1:754786153113:web:7543bfb097732ad229fe08"
});

const messaging = firebase.messaging();

// Handle background messages (app is closed / in background)
messaging.onBackgroundMessage((payload) => {
    console.log('[firebase-messaging-sw] Background message:', payload);

    const { title, body } = payload.notification || {};
    const data = payload.data || {};

    // Use a unique tag per sender/group so messages stack instead of replace
    const tag = data.chatId ? `educhat-${data.chatId}` : 'educhat-msg';

    self.registration.showNotification(title || 'EduChat', {
        body:             body || 'New message',
        icon:             '/icon-192.png',
        badge:            '/icon-192.png',
        tag:              tag,
        renotify:         true,           // vibrate even if same tag
        vibrate:          [200, 100, 200],
        requireInteraction: false,
        data:             { url: '/chat.html' }
    });
});

// Notification click → open app
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = event.notification.data?.url || '/chat.html';
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url.includes(self.location.origin) && 'focus' in client) {
                    return client.focus();
                }
            }
            return clients.openWindow(url);
        })
    );
});
