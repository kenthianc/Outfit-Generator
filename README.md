# Outfit Generator

A personal AI-powered mobile wardrobe, outfit stylist, virtual fitting room, outfit planner, and shopping assistant.

## Development status

Phase 4 complete in local development: outfit generation MVP (v0.4.0). The application uses each user's real wardrobe to generate ranked outfit combinations, with style and occasion filters, color matching, profile preferences, alternate combinations and persistent saved outfits and favorites.

- [Project blueprint and development checklist](docs/project-blueprint.md)

## Run locally (Windows PowerShell)

Start Docker Desktop, then start the local Supabase development services from the repository root:

```powershell
npx.cmd --yes supabase@3.7.0 start -x realtime,imgproxy,studio,postgres-meta,edge-runtime,logflare,vector,supavisor
npx.cmd --yes supabase@3.7.0 migration up
```

Run `npx.cmd --yes supabase@3.7.0 status` to find the API URL and publishable key. Copy `mobile/.env.example` to `mobile/.env.local` and `backend/.env.example` to `backend/.env.local`, and populate the local project values. The local Supabase API is normally at `http://127.0.0.1:54321` and image service at `http://127.0.0.1:8000`. These environment files are ignored by Git.

```powershell
cd mobile
npm.cmd ci
npm.cmd run web
```

Open http://localhost:8081. For a supported Android device running Expo Go, use `npm.cmd start` and scan the QR code. For an attached Android emulator, use `npm.cmd run android`.

Register with an email address and enter the six-digit code from [the local mail inbox](http://127.0.0.1:54324). The local stack captures email in Mailpit. Password recovery works the same way. For an Android emulator using the local services, set the Supabase URL to `http://10.0.2.2:54321` and API URL to `http://10.0.2.2:8000`. For a physical device, use hosted services or reachable development-machine addresses.

### Hosted Supabase setup

For multi-device personal use, create a Supabase project, apply the versioned SQL migrations in `supabase/migrations/` in timestamp order, enable email confirmation, set the password minimum to eight characters, and configure the confirmation and recovery email templates from `supabase/templates/` in Authentication → Email Templates. The templates must include the six-digit `{{ .Token }}` value. Set the hosted project URL and publishable key in both environments. Deploy FastAPI with the image-processing dependencies and HTTPS, and set `EXPO_PUBLIC_API_URL` to its URL. Configure email delivery and test sending mail before using it with real users. Keep service-role keys, database passwords, and other privileged credentials out of the app.

From the repository root in a separate terminal, start the backend:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python.exe -m uvicorn backend.app.main:app --env-file backend/.env.local --reload
```

API health is available at http://127.0.0.1:8000/health. Interactive API documentation is available at http://127.0.0.1:8000/docs.

## Technology stack

React Native 0.88, Expo SDK 58, Expo Router, TypeScript, Python, FastAPI, Supabase Auth, PostgreSQL, private Supabase Storage, Rembg and quantized CLIP via ONNX Runtime. SDK 58 supports Android 7+ and iOS 16.4+ according to the [Expo SDK matrix](https://docs.expo.dev/versions/). Device testing is still required.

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

## Phase 2 verification

- Local Supabase database, Auth, PostgREST and Mailpit services started and the profile migration applied.
- Real API tests passed registration, email-code verification, profile edits and persistence, password login, password recovery, account deletion, anonymous access denial and cross-account read/write isolation.
- Mobile-sized browser tests passed registration, confirmation, profile save and reload, restored session, sign-out, protected-route redirection, password recovery, and account deletion. After deletion, the local Auth logout request returns 403 because the user no longer exists; Supabase clears the session and redirects to sign-in, and the database confirms the account was removed.
- ESLint, TypeScript, Expo compatibility, and web/Android/iOS bundling checks passed.
- Native session storage uses Expo SecureStore; the web preview uses Supabase's browser session storage.
- Account deletion uses an authenticated, caller-scoped SQL function and cascades to the profile. When wardrobe/photo storage is introduced, extend this operation to clean up owned objects before deletion.
- Hosted deployment and native runtime testing are pending.

## Phase 3 image processing

- The mobile app normalizes photos to JPEG, resizes to a maximum 1200 pixels on the longest side, uploads to the private wardrobe bucket and requests processing with the authenticated session.
- Rembg's U2NetP model removes foreground backgrounds. The quantized [CLIP ViT-B/32 ONNX model](https://huggingface.co/Xenova/clip-vit-base-patch32) suggests clothing categories. Foreground pixel analysis suggests color and swatch. These are editable suggestions; real-world accuracy depends on lighting, garment visibility and image quality.
- Model files download on initial use or can be preloaded under `backend/local-data/clip/` (`tokenizer.json`, `vision_model_quantized.onnx`, `text_model_quantized.onnx`). The files are ignored by Git. Processing takes place on local CPU without transmitting clothing photos to an AI provider.
- Per-item processing status and claim token are persisted. Retry a pending or failed job, or a stuck processing job after five minutes. Upload-incomplete records can be reopened to attach the missing photo. A failed classification retains the cutout and color suggestion.
- Each garment stores original, processed and thumbnail paths under its owner ID; ownership grants and RLS protect records and objects. Files must be removed before wardrobe/account deletion. Phase 5 will extend job handling for virtual try-on.
- API integration verified photo upload, processing, category and color, private signed image retrieval, edits, persistence, cross-account isolation, orphan prevention, and complete deletion of test data.
- Mobile-sized browser verification passed gallery selection, upload, transparent background preview, automatic Bottoms/Olive tags, original versus processed preview, edit, reload, category filtering and brand search.
- Local model tests recognized the broad categories of the five catalog sample photos. This is an initial smoke test; accuracy on personal clothing photos needs broader evaluation.
- ESLint, TypeScript, and web/Android/iOS bundle exports passed. Hosted deployment and native camera/device testing are pending.

## Phase 4 outfit generation

- The backend reads only the authenticated user's clothing and preferences. The rule-based engine forms valid combinations with a top and bottom, a one-piece outfit, or a top and suit set. Suitable owned shoes, outerwear and accessories complete available looks; missing footwear is explicitly identified.
- Style and occasion filters respect explicit item tags. Untagged clothing may be matched using name/category cues, while color harmony uses the garment's named color and extracted swatch. Profile colors and style preferences influence ranking.
- Results are ranked using compatibility, harmonized colors, matching preferences and completeness. Alternatives exclude previously returned compositions. The bounded search considers up to 18 ranked pieces per clothing category, with no paid AI calls.
- Saved outfits and favorites persist in Supabase. Saving the same collection of garment IDs is idempotent. A user-scoped RPC saves the outfit and its links atomically. A deleted garment's saved metadata remains available with an unavailable-image state, and deleting an outfit removes its links.
- The Home screen features a planned or saved real look and counts actual saved outfits. The planner preview can assign those looks to dates in the current session; persistent calendar scheduling and wear tracking are Phase 8.
- Verified filters, missing-item handling, alternate generation, no fabricated garment IDs, idempotent save, favorite updates, saved-item snapshot retention, deletion and cross-user isolation through local API tests. The bounded search ranked a 200-item test collection in about 0.58 seconds on the development machine.
- Mobile-sized browser verification passed real wardrobe generation, style and occasion filtering, saving, adding a favorite, restoring saved results after reload, assigning an outfit in the planner preview, showing that planned outfit on Home, and deleting a saved look with its planner assignment.
- ESLint, TypeScript, and web/Android/iOS bundle exports passed. Native-device testing and hosted deployment are pending.
