# Outfit Generator

A personal AI-powered mobile wardrobe, outfit stylist, virtual fitting room, outfit planner, and shopping assistant.

## Development status

Phase 10 Android personal release available (v1.0.0). All seven core modules are implemented. The signed ARM64 APK was installed and tested on a physical Android phone, including real gallery upload and GPU virtual try-on. Keep the PC services running and connect using USB forwarding. Native iOS installation and physical camera capture remain pending. See the personal release guide for the APK, verification and setup details.

- [Project blueprint and development checklist](docs/project-blueprint.md)
- [Personal release guide](docs/personal-release.md)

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

## Phase 5 virtual try-on

- Upload and manage private personal photographs in Studio → Try on or Profile → Personal photographs. Select a photo and one or more supported wardrobe garments, or choose a saved outfit. The model previews tops, bottoms, one-piece garments and outer layers (including blazers), with up to three sequential garment applications. The fitting room indicates unsupported shoes, accessories and full suit sets and omits them from the local preview.
- The local FASHN VTON 1.5 model runs without per-generation API fees. The RTX 2060 (6 GB VRAM) was verified at native 576 × 864 resolution using FP16 weights, CPU pose detection and CPU human parsing, with 30 sampling steps. Lower resolution and fewer steps can be configured if needed. The native-resolution one-garment smoke test took about 76 seconds of diffusion sampling, plus model loading and preprocessing.
- The fitting-room API creates idempotent user-owned preview records, processes jobs asynchronously, persists queued/processing/ready/failed state and completed garment counts, and permits failed or stale jobs to be retried. Successful previews can be saved, viewed alongside the original and deleted. Personal and generated images are private owner-scoped storage objects. Deleting a personal photo cleans up its derived previews; account deletion removes all private images before clearing records.
- Generation happens in a separate inference process. Personal photos are normalized to JPEG for upload, and temporary inputs and outputs are cleaned up after inference. The local worker uses the downloaded model weights and has no hosted image-generation provider configured. AI results approximate appearance and may alter garment details, pose or background, particularly when sequentially applying multiple garments.
- The open-source [FASHN VTON 1.5 repository](https://github.com/fashn-AI/fashn-vton-1.5) provides the inference architecture and weights. Its [human parser component](https://huggingface.co/fashn-ai/fashn-human-parser) has a separate license to review before commercial distribution.

### Local model installation (Windows, NVIDIA CUDA)

The model is already installed on this development machine. Reproduce the setup from the repo root using Python 3.12 and a compatible NVIDIA driver. This is separate from the Python 3.14 FastAPI environment.

```powershell
git clone https://github.com/fashn-AI/fashn-vton-1.5.git backend/local-data/fashn-vton
git -C backend/local-data/fashn-vton checkout 194a30deb69ebf9acc445a13a8695a0d85aa16ea
py -V:3.12 -m venv backend/local-data/vton-venv
$vtonPython = 'backend/local-data/vton-venv/Scripts/python.exe'
& $vtonPython -m pip install torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu128
& $vtonPython -m pip install -r backend/vton-requirements.txt
& $vtonPython -m pip install --no-deps -e backend/local-data/fashn-vton
& $vtonPython backend/local-data/fashn-vton/scripts/download_weights.py --weights-dir backend/local-data/fashn-weights
```

Model weights and runtime files are under the Git-ignored `backend/local-data/` directory. The pose model intentionally uses CPU ONNX Runtime to conserve GPU memory. To enable local inference, set `VTON_ENABLED=1`, `VTON_DEVICE=cuda`, `VTON_HEIGHT=864`, `VTON_WIDTH=576`, `VTON_STEPS=30` and `HF_HUB_OFFLINE=1` in `backend/.env.local` after successful setup. The default executable and weights paths use the directory structure above; set `VTON_PYTHON` and `VTON_WEIGHTS_DIR` when installing elsewhere. Restart FastAPI after changing the settings.

### Phase 5 verification

- Private personal photo upload and signed-image access, cross-user photo and try-on job isolation, idempotent queue, garment processing order and deletion guards passed local API tests.
- CUDA availability and model import verified. Both reduced-resolution and native-resolution GPU-generated single-garment previews succeeded; native-resolution sample fidelity was better.
- The mobile-sized browser uploaded a personal test photo, selected a bottom and top from the real wardrobe, queued a native-resolution preview, observed both garment steps, and displayed and saved the generated image. The two-garment job took 192 seconds end to end on the RTX 2060.
- Original-photo comparison and saved-preview persistence after reload passed. Deleting the personal photo removed its derived preview record and stored image. Temporary test accounts and images were removed after verification.
- ESLint, TypeScript, and web/Android/iOS bundle exports passed. Physical-device camera and hosted deployment remain pending.


## Phase 6 try before you buy

- Open Wardrobe and choose Wishlist, or navigate from Profile. Add a prospective purchase using a product photo downloaded from a shopping site or a screenshot. The wardrobe image pipeline removes backgrounds and suggests categories and colors. The link, price, three-letter currency and shopping notes are optional and editable. Product links open the original website.
- The existing clothing record and private image paths are shared by the owned wardrobe and wishlist. The ownership field identifies prospective items. Mark purchased transfers the same item into the wardrobe and records the purchase date; the Purchased tab shows acquired wishlist items. This preserves photos, saved outfit links and preview history.
- Studio Compare selects one prospective piece and generates complete combinations containing that piece and at least one owned garment. Style, occasion and alternative generation work using the existing matching engine. Normal generation uses owned items only. Saved mixed outfits display wishlist labels and appear in the planner after all their pieces are owned.
- Virtual try-on supports eligible wishlist pieces individually or alongside owned garments. Choose two completed previews of the same personal photograph to compare their images side by side. Local model categories and limitations remain as described in Phase 5.
- Shopping records use existing owner-scoped row and storage access policies. The migration adds product metadata and extends saved outfit and try-on validation to both ownership types. Product import uses gallery or camera uploads; price and product link are entered manually.

### Phase 6 verification

- Local migration applied without resetting the database. API tests verified ordinary owned-only generation, required wishlist-item comparisons, cross-account read/update and compare isolation, mixed outfit saving, and mixed try-on queue validation.
- A mobile-sized browser imported a sample product image, completed real background removal and category/color suggestions, persisted product link, price and notes, and transferred the same item into the Purchased view and owned wardrobe.
- Two real native-resolution local GPU jobs completed successfully. The wishlist shirt with owned trousers took 172 seconds end to end. A second shirt-only preview completed after the first queued job, and the browser showed the actual images side by side and saved a preview.
- Purchase transfer preserved the original image path, metadata, saved outfit references and generated preview history. The acquired item became available to ordinary outfit generation. Temporary test accounts and private images were removed.
- ESLint, TypeScript and web/Android/iOS bundle exports passed. Physical device and hosted deployment testing remain pending.


## Phase 7 personal style assistant

- Open Studio > Stylist or Profile > Personal style assistant. Choose outfit ideas or color combinations, an occasion, and a specific style or the profile's preferred styles. The assistant returns coordinated looks, explanations, and swatches drawn from actual owned pieces. It uses the local rule-based recommendation engine and generates structured styling advice without a hosted conversational model or per-request charges.
- Rate a recommended or saved look using its thumbs-up and thumbs-down controls. Reactions are independent of saving or favoriting, can be changed, and can be cleared by tapping the selected reaction again or using Review feedback in the assistant. Favorites remain saved outfit bookmarks and are also weaker positive signals.
- Each composition has one private feedback record. The owner-scoped RPC validates the garment IDs and upserts the canonical signature, so the same look cannot accumulate repeated votes. The account deletion cascade removes feedback.
- The engine adds bounded item-level affinity scores and a stronger composition-level adjustment. Explicit feedback takes precedence over a favorite of the same look. Style and occasion matching, color harmony, outfit completeness, and the selected prospective item constraint remain active. Feedback influences rankings without permanently excluding disliked outfits. The assistant uses owned garments only; ordinary generation and prospective purchase comparisons also benefit from feedback.
- Color palette suggestions are built from actual generated looks. Each palette includes the wardrobe colors and the corresponding garment names. The assistant offers advice even when a complete outfit cannot be formed, using the engine's missing-wardrobe or filter guidance.

### Phase 7 verification

- Local migration applied without resetting the database. API tests verified that explicit likes and dislikes alter ranking, changing a reaction replaces the prior record, clearing restores the original ranking, favorites influence results, and profile preferences and occasion filters remain in effect. Verified real wardrobe palettes, empty wardrobes, prospective purchase comparisons and cross-account isolation.
- A 200-garment synthetic wardrobe with 50 feedback records produced six ranked outfits in 0.70 seconds on the development PC.
- Mobile-sized browser verification passed Profile > Personal style assistant navigation, color and occasion selection, advice and palettes, like/dislike controls, updated first-ranked look after refreshing advice, feedback persistence after reload and clearing from the feedback review. Temporary test accounts and private images were removed.
- ESLint, TypeScript, Python compilation and web/Android/iOS bundle exports passed. Physical-device and hosted deployment testing remain pending.


## Phase 8 outfit planner

- Open Planner > Calendar, choose any date in the monthly calendar, and select a saved look containing available owned wardrobe items. One scheduled outfit can be assigned per day. Replace plan updates an occupied date, Reschedule moves it to an unoccupied date, and Remove plan clears the assignment. Calendar markers distinguish planned and worn dates; Home shows today's available plan.
- The profile's calendar timezone (default Asia/Manila) determines the current day. Plans and wear records store date-only keys so reopening the calendar on another device does not shift the selected day.
- Mark worn logs a scheduled outfit for today or a past date. Log as worn records another saved look for the selected day without requiring a plan. One recorded outfit is supported per day, with repeat submissions treated idempotently. Removing a wear record permits a correction.
- History displays the actual garment names, colors and outfit metadata captured at the time of recording. Deleting the saved look removes its calendar plans but preserves wear snapshots. Deleting wardrobe pieces leaves their historical snapshots available; an outfit with a missing or prospective piece cannot be newly scheduled or recorded.
- Usage ranks current owned clothing by the number of days it appears in recorded outfits, shows last-worn dates and identifies pieces with no recorded wear. Counts are derived from the history rather than an incremented counter, so undoing a record cannot leave inflated counts.
- The versioned migration adds private owner-scoped schedule and history tables, indexed by date, and caller-scoped RPCs that validate available clothing and perform scheduling, rescheduling and wear recording atomically. Account deletion removes calendar and history records.

### Phase 8 verification

- The local migration applied without resetting existing data. API tests passed idempotent scheduling, explicit replacement, destination conflict protection, rescheduling, future wear rejection, duplicate wear prevention, rejection of prospective or missing pieces, and cross-account access isolation.
- Historical garment and outfit snapshots survived deletion of their original saved look and a wardrobe item. Deleting the original look removed its calendar plan. Account deletion cleared the planner and wear history.
- The mobile-sized browser scheduled today's look, rescheduled it to tomorrow, reloaded to confirm persistence, navigated across the year boundary and returned to today, then marked a look worn. History included both the new and earlier records. Usage showed two wears for shared clothing, one for each distinct top, and retained counts after reload.
- Removing today's wear record left the schedule intact, reduced shared garment counts from two to one, and reset the newly worn top to zero. Removing today's plan left the following day's plan intact. Temporary test accounts and private images were deleted.
- ESLint, TypeScript, Python compilation and web/Android/iOS bundle exports passed. Physical-device and hosted deployment testing remain pending.


## Phase 9 smart shopping assistant

- Open Wardrobe > Shopping assistant, Profile > Smart shopping assistant, or Evaluate purchase from a wishlist item. Select a prospective piece and assess it against the owned wardrobe. The existing outfit generation engine evaluates a bounded collection of valid combinations containing the selected item.
- The color compatibility percentage is the share of all evaluated combinations that have complete color tags and for which every color pair satisfies the existing harmony heuristic; combinations with missing color tags are reported separately and do not count as coordinated. The assistant reports the number of coordinated combinations and unique owned pieces in those combinations, shows example outfits, and links to the existing comparison and fitting room. Recorded price divided by coordinated combinations is an estimated price per available combination based on this search; it is independent of actual future wear.
- Potential duplicate detection combines garment category, description, color, brand, material and size with exact uploaded-photo SHA-256 matching and a lightweight perceptual difference hash. Similar-photo signals require compatible image sources, color and aspect ratio. These signals highlight possible duplicates for review, and their reasons are shown in the UI. They cannot establish product identity.
- New garment processing stores a fingerprint with the processed image record. Older photos receive fingerprints on demand when assessed; each comparison backfills at most 24 uncached owned items in the same category, prioritized by metadata similarity, and stops starting further backfill reads after an eight-second time budget. Previously cached fingerprints can be checked without another image download. The UI reports photo comparison coverage. Metadata matching remains available if an image cannot be read.
- Purchase history is recorded automatically when a wishlist piece is acquired. The migration backfills previously purchased pieces. Editing an acquired item's recorded price, currency or name updates the corresponding purchase record. Removing a purchased garment keeps its purchase record for spending summaries, and archived records can be removed from the assistant.
- Spending totals show recorded prices by currency for all time and the current month in the user's calendar timezone. Wishlist value is shown separately. Items without recorded prices are counted explicitly and omitted from numeric sums. There is no exchange-rate conversion. The owner-scoped summary uses PostgreSQL numeric aggregation and the private purchase ledger is removed with the account.

### Phase 9 verification

- The migration applied locally while preserving existing data. A real image processing job stored its fingerprint. A previously uploaded wardrobe photo was backfilled and the assistant found an exact-photo match. A resized and recompressed sample also produced a similar-photo signal; metadata-only fallback and unrelated-category rejection passed.
- API comparisons returned wardrobe-owned combinations containing the requested prospective piece and coordinated combination counts. An untagged color did not count as a coordinated combination. Cross-account comparison and purchase-history access were denied.
- Purchase totals used exact numeric aggregation, separated PHP and USD, retained a purchase after its garment was deleted, and distinguished missing prices from recorded prices.
- A mobile-sized browser evaluated a wishlist sample, displayed two coordinated combinations, three compatible owned pieces, the duplicate warning and its photo/metadata reasons. It then marked another wishlist piece purchased, updated its recorded price, recalculated spending and wishlist totals, removed an archived purchase with confirmation, and retained the corrected totals after reload.
- Temporary test accounts, private photos and purchase ledgers were removed. ESLint, TypeScript, Python compilation and web/Android/iOS bundle exports passed. Physical-device and hosted deployment testing remain pending.
