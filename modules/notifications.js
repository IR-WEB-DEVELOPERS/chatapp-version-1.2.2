// ============================================================
//  notifications.js — Free plan notifications (no Cloud Functions)
//
//  HOW IT WORKS (Cloud Functions లేకుండా):
//  App open ఉన్నప్పుడు  → toast + sound
//  App minimize ఉన్నప్పుడు → browser Notification API (native popup)
//  App closed ఉన్నప్పుడు → Service Worker లో Firestore listen చేసి push
//
//  ఇది 100% free — Firebase Blaze plan అక్కరలేదు.
// ============================================================

// ── Permission request ────────────────────────────────────────
async function requestNotificationPermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;

    const permission = await Notification.requestPermission();
    console.log('Notification permission:', permission);
    return permission === 'granted';
}

// ── Show a native browser notification ───────────────────────
function showBrowserNotification(title, body, tag = 'educhat') {
    if (Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return; // App open ఉంటే వద్దు

    try {
        // Use SW registration for better mobile support
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.ready.then(reg => {
                reg.showNotification(title, {
                    body,
                    icon:    '/icon-192.png',
                    badge:   '/icon-192.png',
                    tag,
                    renotify: true,
                    vibrate: [200, 100, 200],
                    data:    { url: '/chat.html' }
                });
            });
        } else {
            new Notification(title, { body, icon: '/icon-192.png', tag });
        }
    } catch (e) {
        console.warn('Notification error:', e);
    }
}

// ── Global notification handler ───────────────────────────────
// messaging.js నుండి call చేయబడుతుంది
window.notifyNewMessage = function({ senderName, text, chatId, isGroup, groupName }) {
    const title = isGroup ? (groupName || 'Group') : (senderName || 'New Message');
    const body  = isGroup ? `${senderName}: ${text}` : text;
    const tag   = `educhat-${chatId}`;

    // Sound always play (app open అయినా లేకున్నా)
    if (window.badgeManager) badgeManager.playNotificationSound();

    // Toast — app open ఉన్నప్పుడు
    if (document.visibilityState === 'visible' && window.toastManager) {
        toastManager.show({
            icon: isGroup ? '👥' : '💬',
            title,
            body,
            type: isGroup ? 'group' : 'message',
            duration: 4500,
        });
        return;
    }

    // Native browser notification — app background లో ఉన్నప్పుడు
    showBrowserNotification(title, body, tag);
};

// ── Background listener via Service Worker ───────────────────
// SW కి user UID పంపుతాం — SW Firestore ని listen చేస్తుంది
async function startBackgroundNotificationListener(uid) {
    if (!('serviceWorker' in navigator)) return;
    const sw = await navigator.serviceWorker.ready;
    // SW కి uid పంపు — background లో listen చేయడానికి
    sw.active?.postMessage({ type: 'START_NOTIFICATION_LISTEN', uid });
    console.log('Background notification listener started for', uid);
}

window.requestNotificationPermission    = requestNotificationPermission;
window.startBackgroundNotificationListener = startBackgroundNotificationListener;
window.showBrowserNotification          = showBrowserNotification;

console.log('notifications.js loaded ✅');
