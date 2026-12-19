from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / 'android'
APP = ANDROID / 'app'
MANIFEST = APP / 'src/main/AndroidManifest.xml'
GRADLE = APP / 'build.gradle'
STRINGS = APP / 'src/main/res/values/strings.xml'

if not MANIFEST.exists() or not GRADLE.exists():
    raise SystemExit('Android project not found. Run: npx cap add android')

# Declare permissions used by the existing browser APIs inside Capacitor WebView.
manifest = MANIFEST.read_text(encoding='utf-8')
permissions = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.CAMERA'
]
for permission in permissions:
    tag = f'<uses-permission android:name="{permission}" />'
    if permission not in manifest:
        manifest = manifest.replace('<application', f'    {tag}\n    <application', 1)
feature = '<uses-feature android:name="android.hardware.camera.front" android:required="false" />'
if 'android.hardware.camera.front' not in manifest:
    manifest = manifest.replace('<application', f'    {feature}\n    <application', 1)
MANIFEST.write_text(manifest, encoding='utf-8')

# Set the launcher label.
if STRINGS.exists():
    strings = STRINGS.read_text(encoding='utf-8')
    for key in ('app_name', 'title_activity_main'):
        pattern = rf'(<string\s+name="{key}"[^>]*>).*?(</string>)'
        if re.search(pattern, strings):
            strings = re.sub(pattern, rf'\g<1>KS Attendance\g<2>', strings, count=1)
    STRINGS.write_text(strings, encoding='utf-8')

# Configure a stable release signing identity supplied only through GitHub Secrets.
gradle = GRADLE.read_text(encoding='utf-8')
if 'signingConfigs {' not in gradle:
    signing = '''    signingConfigs {
        release {
            storeFile file("release-keystore.jks")
            storeType "JKS"
            storePassword System.getenv("KS_KEYSTORE_PASSWORD")
            keyAlias System.getenv("KS_KEY_ALIAS")
            keyPassword System.getenv("KS_KEY_PASSWORD")
        }
    }'''
    # Declare signingConfigs before buildTypes, which references signingConfigs.release.
    bt_pos = re.search(r'\bbuildTypes\s*\{', gradle)
    if bt_pos:
        gradle = gradle[:bt_pos.start()] + signing + "\n    " + gradle[bt_pos.start():]
    else:
        match = re.search(r'\bandroid\s*\{', gradle)
        if not match:
            raise SystemExit('Could not find android { } block in app/build.gradle')
        opening = gradle.find('{', match.start())
        depth = 0
        closing = None
        in_single = in_double = False
        escaped = False
        for i in range(opening, len(gradle)):
            ch = gradle[i]
            if escaped:
                escaped = False
                continue
            if ch == '\\' and (in_single or in_double):
                escaped = True
                continue
            if ch == "'" and not in_double:
                in_single = not in_single
                continue
            if ch == '\"' and not in_single:
                in_double = not in_double
                continue
            if in_single or in_double:
                continue
            if ch == '{': depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    closing = i
                    break
        if closing is None:
            raise SystemExit('Could not parse android block in app/build.gradle')
        gradle = gradle[:closing] + signing + "\n" + gradle[closing:]

# Add signingConfig to release build type, or create the block if the template lacks it.
bt = re.search(r'\bbuildTypes\s*\{', gradle)
if bt:
    bt_open = gradle.find('{', bt.start())
    def find_close(text, start):
        depth = 0
        q1 = q2 = False
        esc = False
        for j in range(start, len(text)):
            c = text[j]
            if esc:
                esc = False; continue
            if c == '\\' and (q1 or q2):
                esc = True; continue
            if c == "'" and not q2: q1 = not q1; continue
            if c == '"' and not q1: q2 = not q2; continue
            if q1 or q2: continue
            if c == '{': depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0: return j
        return None
    bt_close = find_close(gradle, bt_open)
    release_match = re.search(r'\brelease\s*\{', gradle[bt_open:bt_close]) if bt_close else None
    if release_match:
        rel_open = bt_open + release_match.end() - 1
        if 'signingConfig signingConfigs.release' not in gradle[rel_open:find_close(gradle, rel_open)]:
            gradle = gradle[:rel_open+1] + '\n            signingConfig signingConfigs.release' + gradle[rel_open+1:]
    else:
        gradle = gradle[:bt_close] + '\n        release { signingConfig signingConfigs.release; minifyEnabled false }\n    ' + gradle[bt_close:]
else:
    # Find android block close again after signing insertion.
    match = re.search(r'\bandroid\s*\{', gradle)
    opening = gradle.find('{', match.start())
    depth = 0; closing = None; q1 = q2 = False; esc = False
    for i in range(opening, len(gradle)):
        c = gradle[i]
        if esc: esc=False; continue
        if c == '\\' and (q1 or q2): esc=True; continue
        if c == "'" and not q2: q1=not q1; continue
        if c == '"' and not q1: q2=not q2; continue
        if q1 or q2: continue
        if c == '{': depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0: closing=i; break
    gradle = gradle[:closing] + '\n    buildTypes { release { signingConfig signingConfigs.release; minifyEnabled false } }\n' + gradle[closing:]
GRADLE.write_text(gradle, encoding='utf-8')

# Replace default Capacitor launcher icons with the KS brand assets.
source = ROOT / 'assets' / 'launcher-icon.png'
if source.exists():
    for density in ('mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'):
        dest = APP / f'src/main/res/mipmap-{density}'
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, dest / 'ic_launcher.png')
        shutil.copy2(source, dest / 'ic_launcher_round.png')
    adaptive = APP / 'src/main/res/mipmap-anydpi-v26'
    for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        target = adaptive / name
        if target.exists():
            target.unlink()

print('Android manifest, app label, release signing and launcher icon configured.')


# Expose a narrowly-scoped native bridge so the in-app Turn On Location button
# can open Android's system Location settings (ACTION_LOCATION_SOURCE_SETTINGS).
main_activity_files = list((APP / 'src/main/java').rglob('MainActivity.java'))
if not main_activity_files:
    raise SystemExit('MainActivity.java not found after npx cap add android')
main_activity = main_activity_files[0]
activity = main_activity.read_text(encoding='utf-8')
if 'KSLocationSettings' not in activity:
    package_end = activity.find(chr(10))
    if not activity.startswith('package ') or package_end < 0:
        raise SystemExit('Could not identify MainActivity.java package declaration')
    imports = '''import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
'''
    activity = activity[:package_end + 1] + imports + activity[package_end + 1:]
    marker = 'extends BridgeActivity {'
    if marker not in activity:
        raise SystemExit('Unexpected Capacitor MainActivity template')
    bridge_code = """
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void openLocationSettings() {
                runOnUiThread(() -> {
                    Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                });
            }

            @JavascriptInterface
            public void requestAppPermissions() {
                runOnUiThread(() -> requestRequiredAppPermissions());
            }
        }, "KSLocationSettings");
    }

    // Ask for essential runtime permissions after the user has authenticated.
    // Location is used for site/geofence attendance; camera is used for selfie verification.
    private void requestRequiredAppPermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;

        java.util.ArrayList<String> missing = new java.util.ArrayList<>();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.CAMERA);
        }
        if (!missing.isEmpty()) {
            requestPermissions(missing.toArray(new String[0]), 7101);
        }
    }
"""
    activity = activity.replace(marker, marker + bridge_code, 1)
    main_activity.write_text(activity, encoding='utf-8')

