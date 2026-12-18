# Outfit Generator

A personal AI-powered mobile wardrobe, outfit stylist, virtual fitting room, outfit planner, and shopping assistant.

## Development status

Phase 1 complete: navigable mobile prototype (v0.1.0). The app uses sample clothing and session-only preview state. Phase 2 will connect authentication and persistent profiles.

- [Project blueprint and development checklist](docs/project-blueprint.md)

## Run locally (Windows PowerShell)

```powershell
cd mobile
npm.cmd ci
npm.cmd run web
```

Open http://localhost:8081. For a supported Android device running Expo Go, use `npm.cmd start` and scan the QR code. For an attached Android emulator, use `npm.cmd run android`.

From the repository root in a separate terminal, start the backend:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python.exe -m uvicorn backend.app.main:app --reload
```

API health is available at http://127.0.0.1:8000/health. Interactive API documentation is available at http://127.0.0.1:8000/docs.

## Technology stack

React Native 0.88, Expo SDK 58, Expo Router, TypeScript, Python and FastAPI. Supabase Auth, PostgreSQL and private Supabase Storage are planned from Phase 2 onward. SDK 58 supports Android 7+ and iOS 16.4+ according to the [Expo SDK matrix](https://docs.expo.dev/versions/). Device testing is still required.

## Repository structure

```text
mobile/               Expo mobile application
backend/              FastAPI services and image processing
supabase/migrations/  Versioned database schema and access policies
docs/                 Requirements and design decisions
```

Keep credentials in local environment files. Commit example variable names without secret values.

## Phase 1 verification

- ESLint, TypeScript and Expo dependency compatibility checks passed.
- Web, Android and iOS bundle exports succeeded.
- Browser preview at 390 × 844 verified five-tab navigation, category filtering, style filtering, saving and planning an outfit, profile navigation and the welcome/sign-in/registration previews.
- FastAPI `/health` verified over HTTP.
- Android emulator was offline after launch. Native device execution and iOS testing remain pending.
- npm audit reported three moderate advisories in the Expo/fingerprint/minimatch dependency chain. The proposed automatic fix downgrades Expo across major SDK versions, so the current compatible SDK remains in place for prototype development. Recheck during dependency updates.

Sample clothing imagery lives in `mobile/assets/wardrobe/`. Created using built-in image generation, with the prompt for a 3-by-2 photorealistic editorial contact sheet of an ivory cotton tee, olive trousers, white sneakers, tan linen shirt, black loafers and combined outfit on a neutral studio background. The six panels were saved as individual JPEG assets.
