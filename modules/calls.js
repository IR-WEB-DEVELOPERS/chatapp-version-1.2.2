// ============================================================
//  calls.js — WebRTC call buttons & initialization
// ============================================================

// FIX: Event-based init instead of 10-second polling loop.
// Old code polled every 200ms for up to 10 seconds → calls took 3+ minutes to work.
// New code: tries immediately, listens for 'webrtcReady' event, polls max 3s fallback.
function initializeWebRTCManagers() {
    return new Promise((resolve) => {
        console.log('🔄 Initializing WebRTC managers...');

        const tryInit = () => {
            if (typeof window.webRTCManager !== 'undefined' &&
                typeof window.signalingManager !== 'undefined') {
                webRTCManager    = window.webRTCManager;
                signalingManager = window.signalingManager;
                console.log('✅ WebRTC managers ready');
                if (signalingManager && typeof signalingManager.initialize === 'function') {
                    signalingManager.initialize();
                }
                return true;
            }
            return false;
        };

        // Try immediately — scripts may already be loaded
        if (tryInit()) { resolve(); return; }

        // Listen for webrtcReady event dispatched by webrtc.js
        const onReady = () => { tryInit(); resolve(); };
        window.addEventListener('webrtcReady', onReady, { once: true });

        // Fallback short poll (max 3s)
        let elapsed = 0;
        const poll = setInterval(() => {
            elapsed += 200;
            if (tryInit()) {
                clearInterval(poll);
                window.removeEventListener('webrtcReady', onReady);
                resolve();
            } else if (elapsed >= 3000) {
                clearInterval(poll);
                window.removeEventListener('webrtcReady', onReady);
                console.warn('⚠️ WebRTC not ready after 3s');
                resolve();
            }
        }, 200);
    });
}

function addCallButtonsToChat() {
    document.querySelectorAll('.call-buttons').forEach(b => b.remove());

    const activeContainer = chatWithUID
        ? document.getElementById('individualChat')
        : document.getElementById('groupChatContainer');
    const chatHeader = activeContainer?.querySelector('.chat-header');

    if (!chatHeader || (!chatWithUID && !groupChatID)) return;

    const callButtons = document.createElement('div');
    callButtons.className = 'call-buttons';

    if (chatWithUID) {
        callButtons.innerHTML = `
            <button class="chat-call-btn voice-call" title="Voice Call">📞</button>
            <button class="chat-call-btn video-call" title="Video Call">📹</button>
        `;
        callButtons.querySelector('.voice-call').addEventListener('click', startVoiceCall);
        callButtons.querySelector('.video-call').addEventListener('click', startVideoCall);
    } else if (groupChatID) {
        callButtons.innerHTML = `
            <button class="chat-call-btn group-call" title="Group Call (Coming Soon)" disabled>👥</button>
        `;
    }

    chatHeader.appendChild(callButtons);
}

async function startVoiceCall() {
    if (!webRTCManager) {
        modalManager.showModal('Error', 'Call system not initialized. Please refresh.', 'error');
        return;
    }
    if (!chatWithUID) {
        modalManager.showModal('Info', 'Please select a chat to start a call', 'info');
        return;
    }
    try {
        await webRTCManager.startCall(chatWithUID, false);
    } catch (error) {
        console.error('Failed to start voice call:', error);
        modalManager.showModal('Error', 'Failed to start voice call: ' + error.message, 'error');
    }
}

async function startVideoCall() {
    if (!webRTCManager) {
        modalManager.showModal('Error', 'Call system not initialized. Please refresh.', 'error');
        return;
    }
    if (!chatWithUID) {
        modalManager.showModal('Info', 'Please select a chat to start a call', 'info');
        return;
    }
    try {
        await webRTCManager.startCall(chatWithUID, true);
    } catch (error) {
        console.error('Failed to start video call:', error);
        modalManager.showModal('Error', 'Failed to start video call: ' + error.message, 'error');
    }
}

window.initializeWebRTCManagers = initializeWebRTCManagers;
window.addCallButtonsToChat     = addCallButtonsToChat;
window.startVoiceCall           = startVoiceCall;
window.startVideoCall           = startVideoCall;

console.log('calls.js loaded ✅');
