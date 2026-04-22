// ============================================================
//  functions/index.js — Firebase Cloud Functions
//
//  DEPLOY (run from project root):
//    cd functions && npm install && cd ..
//    firebase deploy --only functions
//
//  ⚠️  This is what actually sends push notifications when the
//      app is CLOSED. Without deploying this, no background
//      notifications will ever arrive.
// ============================================================

const functions = require('firebase-functions');
const admin     = require('firebase-admin');

admin.initializeApp();

const db  = admin.firestore();
const fcm = admin.messaging();

// ── Helper: send push to a single user ──────────────────────
async function pushToUser(recipientUid, title, body, data = {}) {
    try {
        const userDoc = await db.collection('users').doc(recipientUid).get();
        if (!userDoc.exists) return;

        const tokens = userDoc.data()?.fcmTokens || [];
        if (!tokens.length) {
            functions.logger.info(`pushToUser: no tokens for ${recipientUid}`);
            return;
        }

        functions.logger.info(`pushToUser: sending to ${recipientUid}, tokens: ${tokens.length}`);

        const message = {
            // notification block is required for background delivery on Android/iOS
            notification: { title, body },
            // webpush block adds icon/badge for Chrome on desktop & Android
            webpush: {
                notification: {
                    title,
                    body,
                    icon:    '/icon-192.png',
                    badge:   '/icon-192.png',
                    vibrate: [200, 100, 200],
                    requireInteraction: false,
                    tag:     data.chatId ? `educhat-${data.chatId}` : 'educhat-msg',
                    renotify: true,
                },
                fcmOptions: {
                    link: data.url || 'https://chat-app-0zbh.onrender.com/chat.html'
                },
                // data passed through to service worker
                data: {
                    chatId: data.chatId || '',
                    url:    data.url    || '/chat.html',
                }
            },
            tokens,
        };

        const res = await fcm.sendEachForMulticast(message);
        functions.logger.info(`pushToUser result: success=${res.successCount} fail=${res.failureCount}`);

        // Clean up expired/invalid tokens
        const badTokens = [];
        res.responses.forEach((r, i) => {
            if (!r.success) {
                functions.logger.warn(`Token failed: ${r.error?.code} — ${tokens[i].substring(0, 20)}...`);
                const code = r.error?.code;
                if (
                    code === 'messaging/invalid-registration-token' ||
                    code === 'messaging/registration-token-not-registered' ||
                    code === 'messaging/invalid-argument'
                ) {
                    badTokens.push(tokens[i]);
                }
            }
        });

        if (badTokens.length) {
            await db.collection('users').doc(recipientUid).update({
                fcmTokens: admin.firestore.FieldValue.arrayRemove(...badTokens)
            });
            functions.logger.info(`Removed ${badTokens.length} stale tokens for ${recipientUid}`);
        }
    } catch (err) {
        functions.logger.error('pushToUser error:', err);
    }
}

// ── Trigger: new direct message ──────────────────────────────
exports.onNewDirectMessage = functions.firestore
    .document('messages/{msgId}')
    .onCreate(async (snap) => {
        const msg = snap.data();
        if (!msg || !msg.chatId || !msg.sender || !msg.participants) return null;

        const recipientUid = msg.participants.find(uid => uid !== msg.sender);
        if (!recipientUid) return null;

        let senderName = 'Someone';
        try {
            const senderDoc = await db.collection('users').doc(msg.sender).get();
            senderName = senderDoc.data()?.name || senderName;
        } catch(e) {}

        const body = msg.type === 'voice' ? '🎤 Voice message'
                   : msg.type === 'file'  ? '📎 File shared'
                   : (msg.text || '').substring(0, 100);

        return pushToUser(recipientUid, senderName, body, {
            chatId: msg.chatId,
            url:    '/chat.html'
        });
    });

// ── Trigger: new group message ───────────────────────────────
exports.onNewGroupMessage = functions.firestore
    .document('groupMessages/{msgId}')
    .onCreate(async (snap) => {
        const msg = snap.data();
        if (!msg || !msg.groupId || !msg.sender) return null;

        let members   = [];
        let groupName = 'Group';
        try {
            const groupDoc = await db.collection('groups').doc(msg.groupId).get();
            members   = groupDoc.data()?.members || [];
            groupName = groupDoc.data()?.name    || groupName;
        } catch(e) { return null; }

        const senderName = msg.senderName || 'Someone';
        const body = msg.type === 'voice' ? '🎤 Voice message'
                   : msg.type === 'file'  ? '📎 File shared'
                   : `${senderName}: ${(msg.text || '').substring(0, 80)}`;

        const recipients = members.filter(uid => uid !== msg.sender);
        return Promise.all(recipients.map(uid => pushToUser(uid, groupName, body, {
            chatId: msg.groupId,
            url:    '/chat.html'
        })));
    });
