# KS Electro Solutions — Android APK project

This project packages the existing **KS Electro Solutions — Field & Site Attendance** interface and application logic as a standalone Android app using Capacitor. It does not need a website, custom domain, GitHub Pages, or a browser address bar.

## What is included

- `src/index.html` — redesigned Employee, Supervisor and Admin UI, retaining the existing DOM IDs and event handlers.
- `public/app.js` — the existing attendance application logic, with a small native compatibility layer for service-worker bypass and native export sharing.
- `src/native-loader.js` — loads the classic app script after Capacitor's Filesystem and Share bridges are ready.
- `@capacitor/filesystem` + `@capacitor/share` — save/share XLSX, PDF and CSV exports from Android.
- Supabase JS, Leaflet, XLSX, html2pdf and Tailwind are bundled locally into the APK rather than loaded from remote CDNs.
- `capacitor.config.json` — app ID `com.kselectrosolutions.attendance`, app name and local web asset settings.
- `.github/workflows/android-release.yml` — builds a signed APK and attaches it to a GitHub Release when that release is published.
- `scripts/configure_android.py` — adds camera/location/network permissions, launcher icon and release signing configuration to the generated Android project.

The Supabase URL and publishable key already present in the original application are retained. Keep Supabase Row Level Security enabled and never put a service-role key in this app.

## Important compatibility notes

1. The app uses Android's embedded Capacitor WebView. Camera (`getUserMedia`) and GPS (`navigator.geolocation`) permissions are declared in the Android manifest and handled by Capacitor's Android WebChromeClient. Test both on a real phone before operational use.
2. Supabase JS, Tailwind, Leaflet, XLSX and html2pdf are bundled inside the APK. The app interface and localStorage offline punch queue can therefore open without a network connection after installation. Supabase authentication/sync and online map tiles still require internet access; offline map tiles are not included.
3. XLSX, PDF and CSV exports use Android's share/save sheet. Test all six existing export flows on a real device. The workbook contents, styling and filenames are retained.
4. GPS accuracy, selfie capture, camera switching, Leaflet map sizing, offline queue sync, role permissions, auto clock-out, cleanup and all exports still require device/Supabase end-to-end tests. This package has only static checks; no APK has been built or installed in this environment.
5. Android app ID is fixed as `com.kselectrosolutions.attendance`. Do not change it after distributing the first APK. Keep the signing keystore and passwords backed up; losing them prevents signed updates to the installed app.

## Step 1 — Create a GitHub repository

1. Sign in to GitHub and create a repository named `ks-attendance-android`.
2. For a no-cost GitHub Actions setup, a public repository is simplest. The app contains a Supabase publishable key, which is designed for client use; database security must come from correct RLS policies, not from hiding that key.
3. Upload the contents of this project ZIP to the repository root, including the hidden `.github` folder.
4. Do not upload any `.jks` or `.keystore` file.

## Step 2 — Create the Android signing key (one time)

Use a computer with Java JDK 21 installed (Android Studio installs a compatible JDK). In the project folder, run one of:

**Windows PowerShell**

```powershell
.\tools\create-signing-key.ps1
```

**macOS / Linux**

```bash
./tools/create-signing-key.sh
```

Choose and securely record the keystore password and key password when prompted. The default alias is `ksattendance`. Back up `ks-attendance-release.jks` in two secure places. Never upload it to the repository or send it in chat.

## Step 3 — Add four GitHub Actions secrets

Open the repository → **Settings → Secrets and variables → Actions → New repository secret**. Add:

| Secret name | Value |
|---|---|
| `KS_KEYSTORE_BASE64` | Base64 text of the complete `.jks` file |
| `KS_KEYSTORE_PASSWORD` | Keystore password |
| `KS_KEY_ALIAS` | `ksattendance` (unless you chose another alias) |
| `KS_KEY_PASSWORD` | Password for the alias/private key |

To create the Base64 text:

**Windows PowerShell**

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("ks-attendance-release.jks")) | Set-Clipboard
```

Paste the clipboard contents as `KS_KEYSTORE_BASE64`.

**macOS / Linux**

```bash
base64 < ks-attendance-release.jks | tr -d '\n'
```

Copy the output into `KS_KEYSTORE_BASE64`.

## Step 4 — Build and publish the first APK

1. Open the GitHub repository and select **Releases → Create a new release**.
2. Create a new tag named `v1.0.0` and target the `main` branch.
3. Publish the release.
4. GitHub Actions automatically builds the signed APK and attaches it to that release's **Assets** section.
5. Open the workflow under **Actions** if you need to inspect build logs.

For later APK updates, commit your changes and publish another GitHub Release with a new tag such as `v1.0.1`, `v1.0.2`, etc. The published-release event starts the build automatically. Always use the same signing key.

You can also run the workflow manually from **Actions → Build KS Attendance APK → Run workflow**. That run uploads an APK as a workflow artifact. Publishing a GitHub Release is what attaches the APK to the Releases page.

## Step 5 — Install and test

Download the APK from the GitHub Release Assets onto an Android phone. Allow installation from that source when Android asks. Then test:

- Employee, Supervisor and Admin login and role permissions.
- GPS permission, Location ON prompt, geofence acceptance/rejection and accuracy checks.
- Front camera permission, live mirrored selfie preview, capture and Supabase Storage upload.
- Clock-in/out, offline queue, manual/automatic sync and duplicate prevention.
- IST dates/times, half-day, overtime, Sundays, holidays and paid-day calculations.
- Admin force-out, manual remarks, edit/delete confirmation and employee remark privacy.
- All XLSX, PDF and CSV exports and saving from the Android share sheet.

Do not use this APK for official attendance/payroll until those tests pass on the target phones and with test accounts.

## Local development (optional)

Requires Node.js 22, Java 21 and Android Studio/Android SDK:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
python scripts/configure_android.py
npx cap open android
```

Build a local release after configuring signing in Android Studio, or use the GitHub Actions release workflow.

## Official references

- Capacitor Android setup: https://capacitorjs.com/docs/android
- Capacitor Android permissions: https://capacitorjs.com/docs/android/configuration
- Capacitor CI/CD: https://capacitorjs.com/docs/v8/guides/ci-cd
