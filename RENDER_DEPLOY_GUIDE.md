# Render లో Deploy అయిన App కి Setup

మీ app Render లో ఉంది: https://chat-app-0zbh.onrender.com
Firebase backend (Firestore, FCM) separately manage చేయాలి.

---

## Problem 1: `failed-precondition` (Index Error)
## Fix: Firebase Console లో manually indexes create చేయాలి

**ఇక్కడ click చేయండి (direct link):**

1. https://console.firebase.google.com → మీ project → Firestore Database → Indexes tab

**Create చేయాల్సిన indexes:**

### Index 1 (MOST IMPORTANT — messages):
- Collection: `messages`
- Field 1: `chatId` — Ascending
- Field 2: `time` — Descending
- Click "Save"

### Index 2 (groupMessages):
- Collection: `groupMessages`  
- Field 1: `groupId` — Ascending
- Field 2: `time` — Descending
- Click "Save"

### Index 3 (friendRequests):
- Collection: `friendRequests`
- Field 1: `to` — Ascending
- Field 2: `status` — Ascending
- Click "Save"

⏳ Build అవ్వడానికి 5-10 minutes పడుతుంది. "Building" → "Enabled" అయ్యాక పని చేస్తుంది.

---

## Problem 2: Push Notifications పని చేయట్లేదు
## Fix: Cloud Functions deploy చేయాలి (మీ local machine నుండి)

మీ computer లో ఒకసారి run చేస్తే చాలు:

```bash
# Step 1: Firebase CLI install (already ఉంటే skip)
npm install -g firebase-tools

# Step 2: Login
firebase login

# Step 3: Project folder లో
cd functions
npm install
cd ..

# Step 4: Functions only deploy
firebase deploy --only functions
```

Firebase Console → Functions లో `onNewDirectMessage` మరియు `onNewGroupMessage` కనిపిస్తే deploy అయినట్టు.

---

## Problem 3: Mobile Video Call పని చేయట్లేదు
## Fix: Already code లో fix అయింది (webrtc.js)
Render లో నత్త code upload చేయండి — mobile constraints fix included.

---

## Render Deployment (Code Update):

మీరు Render లో GitHub repo connect చేసి ఉంటే:
1. Updated files GitHub కి push చేయండి
2. Render automatically redeploy చేస్తుంది

Manual deploy అయితే:
1. Render Dashboard → మీ service → "Manual Deploy" → "Deploy latest commit"

