# Outfit Generator personal release

## Version 1.0.0

The personal Android build connects to the local development machine's private Supabase and FastAPI services over ports forwarded by Android Debug Bridge (ADB). It uses the locally installed FASHN model on the PC's GPU. The mobile app has no paid AI integration configured.

The APK is intended for ARM64 Android devices. Its native network security configuration permits local cleartext connections only to loopback addresses. Other hosts require HTTPS. Android application backup is disabled, the microphone and overlay permissions are blocked, and session credentials use encrypted SecureStore. Local uploaded photos and generated previews are in private, owner-scoped storage. The device build has no secret service-role key.

## Use on your Android phone

1. Start Docker Desktop and the local Supabase services as documented in [README](../README.md).
2. Start the FastAPI process with the configured local model.
3. Connect the phone using USB debugging and confirm the PC is authorized.
4. Create the two port forwards from PowerShell:

```powershell
adb reverse tcp:54321 tcp:54321
adb reverse tcp:8000 tcp:8000
```

Install the APK produced in `output/android/` with ADB or the Android package installer. For ADB:

```powershell
adb install -r output/android/OutfitGenerator-1.0.0-arm64-usb.apk
```

Open Outfit Generator on the phone and register or sign in to your own local account. Verification codes arrive in the local [Mailpit inbox](http://127.0.0.1:54324).

Keep the PC services running while using the app. If the USB connection is reset, reconnect and rerun the port forwards. The web interface runs separately at http://localhost:8081. A hosted HTTPS backend and Supabase project would be required to use the app independently of this local connection.

## Rebuild and sign the Android APK

From the repository root run:

```powershell
.\mobile\scriptsuild-android-local.ps1
```

The script uses a short isolated build path, `C:\ogb\m`, to avoid Windows CMake/NDK path-length errors. It copies the app source and only the public local connection settings, installs the locked dependencies, generates the native project with Expo Prebuild, builds the ARM64 release APK, and signs and verifies it using a dedicated personal signing key. The original generated native directories are outside the source repository.

The private key and its password are stored in the current user's `%LOCALAPPDATA%\OutfitGeneratorSigning` directory. Keep that directory private and back up both files. Future APK updates must use the same signing key. The APK and its SHA-256 verification are separate from signing credentials.

The native build process is based on [Expo local release builds](https://docs.expo.dev/guides/local-app-production/) and [Android APK signing](https://developer.android.com/tools/apksigner).

## Repeatable local release regression

From `mobile/`:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npx.cmd --yes expo-doctor
npm.cmd audit
node --env-file=.env.local scripts/verify-release.mjs --try-on
npx.cmd expo export --platform all --output-dir "$env:TEMP/outfit-release-export"
```

The integration suite creates unique local-only test accounts, confirms email through Mailpit, verifies account isolation and each module, and deletes its own test rows and private images. The optional `--try-on` argument runs the installed GPU model. It uses the existing sample fixture in `backend/local-data/tryon-test-person.jpg` or a local sample image path supplied through `OUTFIT_TEST_PERSON_PHOTO`. Without that argument the non-GPU regression is faster. Do not point the suite at hosted services.

## iOS and hosted deployment

The iOS JavaScript bundle can be built and checked on Windows. A native signed iOS installation requires Xcode on macOS or an authenticated Expo cloud build with suitable Apple provisioning. No hosted deployment or app-store submission is included in the USB Android build. Use a hosted Supabase project and HTTPS backend only after configuring their actual connection details and checking the image-processing and GPU requirements.


## Release verification

| Check | Result |
|---|---|
| ESLint, TypeScript, Expo Doctor | Passed (20/20 Expo checks) |
| npm audit | 0 reported vulnerabilities |
| Expo fingerprint generation | Passed with scoped minimatch 11.0.18 override |
| Web, Android and iOS JavaScript exports | Passed |
| Native config introspection | iOS camera/photo descriptions present, microphone description absent; Android backup disabled |
| Database privacy | Row-level security enabled on all 10 application tables, anonymous table reads denied, all 3 photo buckets private |
| Email registration, confirmation, login, recovery and profile | Passed with two isolated local test accounts |
| Wardrobe CRUD, real processing, failed processing retry, signed-image isolation | Passed |
| Outfit generation, saving, feedback, color advice, wishlist compatibility and duplicate detection | Passed |
| Calendar scheduling, rescheduling, wear history and duplicate wear prevention | Passed |
| Real two-garment GPU preview, idempotent queue and private output | Passed in 216 seconds |
| Shopping purchase conversion, recorded price, history retention and account removal guard | Passed |
| Browser interface | Passed navigation, live data, generation, styling, fitting room, planner, profile, sign-out and protected route redirect; layouts checked at 390px and 320px |
| Backend dependency consistency | Passed main FastAPI environment; the FASHN environment intentionally uses CPU ONNX Runtime for pose detection, despite upstream package metadata requesting onnxruntime-gpu |
| Native Android APK and physical-device test | Passed signed ARM64 v1.0.0 installation on Android API 36, login, session restoration, gallery upload and processing, all five tabs, GPU preview and saving, sign-out |
| Native iOS build and physical-device test | Pending Apple build access |

Release fixes include deleting temporary normalized images after reading them, paginating account deletion cleanup, guarding wardrobe refresh order, refreshing private signed image links on foregrounding and periodically before expiry, improving text contrast and tap targets, honoring the light theme on native devices, and disabling Android application backup.

The npm audit previously reported moderate advisories affecting minimatch through Expo's fingerprint package. The scoped override uses minimatch 11.0.18; the fingerprint command, Expo Doctor, lint and builds were rechecked. See [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4).

## Android release artifact

- [OutfitGenerator-1.0.0-arm64-usb.apk](../output/android/OutfitGenerator-1.0.0-arm64-usb.apk) (33,593,780 bytes).
- SHA-256: `30C269F37C41B31CCB5A3A9392707143367B8E1F9C0996CCDEA513733FFAE2AD`.
- Version code 10, Android minimum API 24, target API 36. APK signature verification passed using the personal release key.
- Installed and tested on a physical Android API 36 phone. The native gallery upload processed a sample into black shoes. A real GPU single-garment try-on was generated, displayed and saved. The app restored its session after restart.
- The temporary test account, uploaded sample and generated test data were removed after signing out. The installed app is ready for personal registration or login.
- Physical camera capture and native iOS installation remain pending. The Android release uses the PC's local services through USB port forwarding.
