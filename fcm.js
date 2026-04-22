// ============================================================
//  fcm.js — Firebase Cloud Messaging (Push Notifications)
// ============================================================

const VAPID_PUBLIC_KEY = 'BJy5wDtsS0uxRHvsCgimGwSR4WGGkEl1qKXCQGsTRhqKq8t8_1BbXfnHwvBWVQHIBTDrJmqNr1dHU-0HIyAmY3I';

let fcmMessaging = null;

async function initFCM() {
    if (!window.currentUser) { console.warn('FCM: no user yet'); return; }

    // FCM requires HTTPS (except localhost for dev)
    const isSecure = location.protocol === 'https:' || location.hostname === 'localhost';
    if (!isSecure) {
        console.warn('FCM: requires HTTPS. Notifications disabled on HTTP.');
        return;
    }

    if (!firebase.messaging) {
        console.warn('FCM: firebase/messaging not loaded.');
        return;
    }

    try {
        // Step 1: Request permission
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            console.warn('FCM: permission denied by user');
            return;
        }
        console.log('FCM: permission granted ✅');

        // Step 2: Register firebase-messaging-sw.js explicitly
        let swReg = null;
        try {
            swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
            await navigator.serviceWorker.ready;
            console.log('FCM: messaging SW registered ✅');
        } catch (swErr) {
            console.warn('FCM: SW register failed, using existing SW:', swErr.message);
            swReg = await navigator.serviceWorker.ready.catch(() => null);
        }

        // Step 3: Get messaging instance
        try {
            fcmMessaging = firebase.messaging();
        } catch (e) {
            fcmMessaging = firebase.messaging(firebase.app());
        }

        // Step 4: Get token
        const tokenOptions = { vapidKey: VAPID_PUBLIC_KEY };
        if (swReg) tokenOptions.serviceWorkerRegistration = swReg;

        const token = await fcmMessaging.getToken(tokenOptions);
        if (token) {
            await saveFCMToken(token);
            console.log('FCM: token saved ✅', token.substring(0, 20) + '...');
        } else {
            console.warn('FCM: no token returned — check VAPID key and browser support');
        }

        // Step 5: Handle foreground messages as toasts
        fcmMessaging.onMessage((payload) => {
            console.log('FCM foreground message:', payload);
            const { title, body } = payload.notification || {};
            if (window.toastManager && title) {
                window.toastManager.show({
                    icon: '💬',
                    title: title || 'New Message',
                    body:  body  || '',
                    type:  'message',
                    duration: 4000,
                    onClick: () => {}
                });
            }
        });

    } catch (err) {
        console.warn('FCM init error:', err.message);
    }
}

async function saveFCMToken(token) {
    if (!window.currentUser || !window.db) return;
    try {
        await window.db.collection('users').doc(window.currentUser.uid).update({
            fcmTokens: firebase.firestore.FieldValue.arrayUnion(token),
            fcmTokenUpdatedAt: new Date()
        });
        console.log('FCM: token written to Firestore ✅');
    } catch (e) {
        console.error('FCM: failed to save token to Firestore:', e);
    }
}

async function removeFCMToken() {
    if (!fcmMessaging || !window.currentUser) return;
    try {
        const token = await fcmMessaging.getToken({ vapidKey: VAPID_PUBLIC_KEY });
        if (token) {
            await fcmMessaging.deleteToken();
            await window.db.collection('users').doc(window.currentUser.uid).update({
                fcmTokens: firebase.firestore.FieldValue.arrayRemove(token)
            });
        }
    } catch(e) { /* ignore on logout */ }
}

window.fcmManager = { init: initFCM, removeToken: removeFCMToken };
console.log('fcm.js loaded ✅');
