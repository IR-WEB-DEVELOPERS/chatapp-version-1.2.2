// ============================================================
//  app.js — Auth, initialization, event listeners, tab switching
// ============================================================

// ── Auth state ───────────────────────────────────────────────
auth.onAuthStateChanged(async (user) => {
    console.log('Auth state changed:', user ? 'logged in' : 'no user');
    if (!user) {
        window.location.href = 'index.html';
        return;
    }
    currentUser        = user;
    window.currentUser = currentUser;
    await initializeApp();
});

// ── App initialization ───────────────────────────────────────
async function initializeApp() {
    console.log('Starting app initialization...');
    try {
        // Critical path: user data + UI first
        await loadUserData();
        initializeDarkMode();
        setupEventListeners();
        startListeners();
        updateUI();

        // Non-critical: run in parallel
        Promise.all([
            initializeWebRTCManagers(),
            setupPresence(),
        ]).catch(console.error);

        enhancedCache.cleanup();

        // Notifications — FREE plan (no Cloud Functions needed)
        const notifGranted = await requestNotificationPermission();
        if (notifGranted && currentUser) {
            // Tell SW to start background polling for this user
            startBackgroundNotificationListener(currentUser.uid);
            // Keep SW updated with latest message timestamps
            syncTimestampsToSW();
        }

        // Auto-backup — background, well after load
        setTimeout(() => {
            if (window.autoBackup) autoBackup.run();
        }, 8000);

        console.log('App initialized ✅');
    } catch (error) {
        console.error('Error initializing app:', error);
        modalManager.showModal('Error', 'Error initializing app: ' + error.message, 'error');
    }
}

// ── Start realtime listeners ─────────────────────────────────
function startListeners() {
    let prevRequestCount = 0;
    let firstReqSnapshot = true;

    // Friend requests
    db.collection('friendRequests')
        .where('to', '==', currentUser.uid)
        .where('status', '==', 'pending')
        .onSnapshot(snapshot => {
            const newCount = snapshot.size;
            badgeManager.updateBadge('requests', newCount);

            if (!firstReqSnapshot && newCount > prevRequestCount) {
                badgeManager.playNotificationSound();
                snapshot.docChanges().forEach(change => {
                    if (change.type === 'added') {
                        const req = change.doc.data();
                        getUserData(req.from).then(senderData => {
                            toastManager.show({
                                icon: '🤝', title: 'Friend Request',
                                body: `${senderData?.name || 'Someone'} sent you a friend request`,
                                type: 'request',
                                onClick: () => switchTab('friends')
                            });
                        });
                        if (Notification.permission === 'granted') {
                            new Notification('EduChat — Friend Request', {
                                body: 'You have a new friend request!', icon: '/icon-192.png'
                            });
                        }
                    }
                });
            }
            firstReqSnapshot = false;
            prevRequestCount = newCount;
            if (activeTab === 'friends') loadFriendRequests();
        });

    // Own user document (friends list, unread counts)
    db.collection('users').doc(currentUser.uid)
        .onSnapshot(doc => {
            if (doc.exists) {
                const prevFriends = currentUserData?.friends || [];
                currentUserData        = doc.data();
                window.currentUserData = currentUserData;

                const newFriends = currentUserData.friends || [];
                if (JSON.stringify(prevFriends.sort()) !== JSON.stringify(newFriends.sort())) {
                    startFriendsPresenceListener();
                }

                if (activeTab === 'chats')   loadFriendsList();
                else if (activeTab === 'friends') loadAllFriends();
            }
        });
}

function updateUI() {
    loadFriendsList();
    loadFriendRequests();
    loadAllFriends();
    loadGroupsList();
}

// ── Tab switching ────────────────────────────────────────────
function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    const activeTabBtn = document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
    if (activeTabBtn) activeTabBtn.classList.add('active');

    document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
    const activePane = document.getElementById(`${tabName}-tab`);
    if (activePane) activePane.classList.add('active');

    activeTab = tabName;

    switch (tabName) {
        case 'chats':   loadFriendsList(); break;
        case 'friends': loadFriendRequests(); loadAllFriends(); break;
        case 'groups':  loadGroupsList(); loadFriendsForGroup(); break;
    }
}

// ── Open individual chat ─────────────────────────────────────
async function openChat(friendUID) {
    chatWithUID = friendUID;
    groupChatID = null;

    if (unsubscribeGroupMessages) {
        unsubscribeGroupMessages();
        unsubscribeGroupMessages = null;
    }

    startFriendsPresenceListener();

    const defaultChat        = document.getElementById('defaultChat');
    const individualChat     = document.getElementById('individualChat');
    const groupChatContainer = document.getElementById('groupChatContainer');

    if (defaultChat)        defaultChat.style.display        = 'none';
    if (individualChat)     individualChat.style.display     = 'flex';
    if (groupChatContainer) groupChatContainer.style.display = 'none';

    if (window._hideSidebarOnMobile) window._hideSidebarOnMobile();

    const friendData       = await getUserData(friendUID);
    const chatPartnerName  = document.getElementById('chatPartnerName');
    const chatPartnerStatus = document.getElementById('chatPartnerStatus');

    if (chatPartnerName) chatPartnerName.textContent = friendData.name;
    if (chatPartnerStatus) {
        chatPartnerStatus.textContent = formatStatus(friendData.status, friendData.lastSeen);
        chatPartnerStatus.className   = friendData.status === 'online' ? 'status-online' : 'status-offline';
    }

    loadMessages();
    addCallButtonsToChat();
    markChatAsRead(generateChatId(currentUser.uid, friendUID));
    listenTypingIndicator();

    const msgInput = document.getElementById('msg');
    if (msgInput) msgInput.oninput = onTypingInput;
}

// ── Event listeners setup ─────────────────────────────────────
function setupEventListeners() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const tabBtn  = e.target.closest('.tab-btn');
            const tabName = tabBtn?.dataset.tab;
            if (tabName) switchTab(tabName);
        });
    });

    function showSidebar() {
        const sidebar = document.querySelector('.sidebar');
        if (!sidebar) return;
        sidebar.classList.remove('mobile-hidden');
        let backdrop = document.getElementById('sidebarBackdrop');
        if (!backdrop) {
            backdrop           = document.createElement('div');
            backdrop.id        = 'sidebarBackdrop';
            backdrop.className = 'sidebar-backdrop';
            backdrop.addEventListener('click', hideSidebar);
            document.body.appendChild(backdrop);
        }
        backdrop.style.display = 'block';
    }

    function hideSidebar() {
        const sidebar = document.querySelector('.sidebar');
        if (!sidebar) return;
        if (window.innerWidth <= 599) sidebar.classList.add('mobile-hidden');
        const backdrop = document.getElementById('sidebarBackdrop');
        if (backdrop) backdrop.style.display = 'none';
    }

    window._hideSidebarOnMobile = hideSidebar;

    document.getElementById('backToSidebarBtn1')?.addEventListener('click', showSidebar);
    document.getElementById('backToSidebarBtn2')?.addEventListener('click', showSidebar);
    document.getElementById('openSidebarBtn')?.addEventListener('click', showSidebar);

    window.addEventListener('resize', () => {
        const sidebar = document.querySelector('.sidebar');
        if (!sidebar) return;
        if (window.innerWidth > 599) {
            sidebar.classList.remove('mobile-hidden');
            const backdrop = document.getElementById('sidebarBackdrop');
            if (backdrop) backdrop.style.display = 'none';
        }
    });

    document.getElementById('searchBtn')?.addEventListener('click', searchUsers);
    document.getElementById('searchUser')?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') searchUsers();
    });

    const sendBtn  = document.getElementById('sendBtn');
    const msgInput = document.getElementById('msg');
    if (sendBtn)  sendBtn.addEventListener('click', sendMessage);
    if (msgInput) {
        msgInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
        });
        msgInput.addEventListener('input', () => {
            msgInput.style.height = 'auto';
            msgInput.style.height = Math.min(msgInput.scrollHeight, 120) + 'px';
        });
    }

    const sendGroupBtn  = document.getElementById('sendGroupBtn');
    const groupMsgInput = document.getElementById('groupMsg');
    if (sendGroupBtn)  sendGroupBtn.addEventListener('click', sendGroupMessage);
    if (groupMsgInput) {
        groupMsgInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendGroupMessage(); }
        });
        groupMsgInput.addEventListener('input', () => {
            groupMsgInput.style.height = 'auto';
            groupMsgInput.style.height = Math.min(groupMsgInput.scrollHeight, 120) + 'px';
        });
    }

    document.getElementById('createGroupBtn')?.addEventListener('click', createGroup);

    document.getElementById('toggleCreateGroup')?.addEventListener('click', () => {
        const body  = document.getElementById('createGroupBody');
        const arrow = document.getElementById('createGroupArrow');
        if (body && arrow) {
            body.classList.toggle('open');
            arrow.classList.toggle('open');
        }
    });

    document.getElementById('addMemberBtn')?.addEventListener('click', openAddMemberModal);
    document.getElementById('closeAddMemberModal')?.addEventListener('click', () => {
        document.getElementById('addMemberModal').style.display = 'none';
    });
    document.getElementById('cancelAddMember')?.addEventListener('click', () => {
        document.getElementById('addMemberModal').style.display = 'none';
    });
    document.getElementById('confirmAddMember')?.addEventListener('click', confirmAddMembers);

    document.getElementById('leaveGroupBtn')?.addEventListener('click', openLeaveGroupModal);
    document.getElementById('closeLeaveModal')?.addEventListener('click', () => {
        document.getElementById('leaveGroupModal').style.display = 'none';
    });
    document.getElementById('cancelLeave')?.addEventListener('click', () => {
        document.getElementById('leaveGroupModal').style.display = 'none';
    });
    document.getElementById('confirmLeave')?.addEventListener('click', confirmLeaveGroup);

    document.getElementById('logoutBtn')?.addEventListener('click', logout);
    document.getElementById('toggleDark')?.addEventListener('click', toggleDarkMode);

    document.querySelectorAll('.emoji-toggle').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const input = e.target.closest('.message-input-container')?.querySelector('textarea');
            if (input && window.emojiPicker) window.emojiPicker.toggle(input);
        });
    });
}

// ── Logout ────────────────────────────────────────────────────
async function logout() {
    try {
        if (currentUser) {
            await db.collection('users').doc(currentUser.uid).update({
                status: 'offline', lastSeen: new Date()
            });
        }
        friendsPresenceUnsubscribers.forEach(unsub => unsub());
        friendsPresenceUnsubscribers = [];
        if (window.fcmManager) await window.fcmManager.removeToken();
        await auth.signOut();
        window.location.href = 'index.html';
    } catch (error) {
        console.error('Logout error:', error);
        window.location.href = 'index.html';
    }
}

window.addEventListener('load', () => {
    setTimeout(() => {
        if (window.driveShare) window.driveShare.init();
    }, 1500);
});

// Tell SW which chats we care about + last seen timestamps
function syncTimestampsToSW() {
    if (!('serviceWorker' in navigator) || !currentUser) return;
    navigator.serviceWorker.ready.then(reg => {
        // Collect all chat IDs from unreadMap
        const chatIds = Object.keys(unreadMap);
        reg.active?.postMessage({ type: 'UPDATE_CHAT_IDS', chatIds });
        // Sync current timestamp as "last seen" baseline
        Object.keys(unreadMap).forEach(chatId => {
            reg.active?.postMessage({
                type: 'UPDATE_LAST_TIMESTAMP',
                chatId,
                timestamp: Date.now() - 5000 // 5s buffer
            });
        });
    });
}

window.initializeApp = initializeApp;
window.switchTab     = switchTab;
window.openChat      = openChat;
window.updateUI      = updateUI;
window.logout        = logout;
window.syncTimestampsToSW = syncTimestampsToSW;

console.log('app.js loaded ✅');
