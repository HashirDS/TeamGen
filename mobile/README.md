# TeamX Admin (phone app)

The owner's phone app for TeamX. **Manage only**: approve, edit or reject drafts, read messages and the drafted replies, move leads, turn agents on or off, change their model, start a meeting, stop all agents. Every heavy task runs on the TeamX PC.

- One codebase: `www/` is the app. The Android app wraps it with Capacitor; the same files are served by TeamX at `http://<PC Tailscale address>:8790/m/` for any phone browser.
- **Private per company:** each company has its own phone link and key. The PC decides the company from the key, so Ahmed's phone only ever sees Datix AI and Ashir's only XactGen AI.
- Reaches the PC only over Tailscale (encrypted). Plain HTTP inside Tailscale is allowed in the Android manifest for that reason.

## Install on a phone

1. Install Tailscale on the phone and sign in with the company's account.
2. Install the APK (`TeamX-Admin.apk`, see Build). Android asks to allow installs from this source once.
3. On the PC: TeamX, Settings, Phone access On, switch to the company, **Copy link**. Send it to the owner, paste it in the app once, delete the message.

## Build

Needs Node, Java 17+ and the Android SDK (Android Studio).

```
cd mobile
npm install
npm run apk        # debug APK: android/app/build/outputs/apk/debug/app-debug.apk
```

After changing anything in `www/`, run `npx cap sync android` (included in `npm run apk`). For Play Store or wider sharing, sign a release build (`npm run release`) with the company's own keystore; never commit the keystore.

## Design

Apple-style: large titles that turn into a frosted bar, inset grouped lists, bottom sheets with a drag handle, swipe right to approve and left to reject, iOS-style switches, pull to refresh, light and dark following the phone, Inter type, one accent colour per company (Datix AI indigo, XactGen AI teal).
