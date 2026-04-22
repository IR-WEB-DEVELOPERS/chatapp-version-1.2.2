# 🔧 3 Manual Steps Required

## ❗ Step 1 — Firestore Indexes Deploy (MOST IMPORTANT)
`failed-precondition` error fix కోసం — indexes Firebase Console లో create అవ్వాలి.

**Option A (Easiest) — Firebase CLI తో:**
```bash
firebase deploy --only firestore:indexes
```

**Option B — Console లో manually:**
Firebase Console → Firestore → Indexes tab → "Add Index":

| Collection | Fields | Order |
|---|---|---|
| `messages` | `chatId` ASC, `time` DESC | Composite |
| `groupMessages` | `groupId` ASC, `time` DESC | Composite |
| `friendRequests` | `to` ASC, `status` ASC | Composite |

⏳ Index build అవ్వడానికి 5-10 minutes పడుతుంది.

---

## ❗ Step 2 — Cloud Functions Deploy (Notifications కోసం)
Background push notifications రావాలంటే Cloud Functions తప్పనిసరిగా deploy చేయాలి.

```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

> ⚠️ **Blaze plan (pay-as-you-go) required** for Cloud Functions.  
> Free Spark plan లో functions పని చేయవు.

---

## ❗ Step 3 — HTTPS Required for Notifications
FCM notifications HTTPS లో మాత్రమే పని చేస్తాయి.
- `http://localhost` → OK (dev only)  
- `https://yourapp.com` → ✅ Works  
- `http://yourapp.com` → ❌ Won't work

---

## ✅ Already Fixed in This Build
| Issue | Fix |
|---|---|
| Page maati maati reload | SW: first install అయినప్పుడు broadcast చేయదు |
| Messages slow | Full HTML comparison → lightweight fingerprint |
| Calls delay | 10s polling → instant event-based init |
| Mobile video call | Mobile-friendly constraints + fallback |
| FCM init delay | 2s delay removed, HTTPS check added |
