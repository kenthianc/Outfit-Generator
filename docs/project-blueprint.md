# Outfit Generator — Phase 0 project blueprint

**Status:** Phase 0 complete, December 18, 2026

## 1. Product definition

Outfit Generator helps a user catalog their own clothes, discover compatible looks, preview outfits on their photograph, and decide whether prospective purchases fit their wardrobe. The initial release is for personal use. Every account owns its own data so the application can support multiple users later.

Android is the first testing target because the development machine runs Windows. iOS will share the React Native codebase and receive device/build validation when an iOS testing environment is available. Prices are stored with a currency code, with PHP as the initial locale default. Calendar dates follow the user's local time zone.

The MVP includes registration, profile preferences, wardrobe management, complete outfit generation, and saved outfits. Virtual try-on, prospective purchases, the style assistant, calendar and shopping analytics follow in later phases.

## 2. Functional requirements and acceptance criteria

| ID | Capability | Acceptance criteria | Phase |
|---|---|---|---|
| FR-01 | Registration and login | Register, verify email as configured, log in, recover password, sign out and restore a valid session. | 2 |
| FR-02 | Profile management | Edit display name, sizing, preferred colors and styles. Changes persist across sessions. | 2 |
| FR-03 | Clothing photo upload | Pick a gallery photo or use the camera; validate format and size; show progress and retry errors without losing draft metadata. | 3 |
| FR-04 | Wardrobe categorization | Create, list, search, filter, edit and remove owned garments. Automatic background removal and category/color suggestions are editable. | 3 |
| FR-05 | Outfit generation | Return ranked combinations of compatible owned pieces that actually exist in the wardrobe. Explain why pieces match and handle insufficient inventory. | 4 |
| FR-06 | Style and occasion filters | Generate outfits for selected style and occasion; report when no matching combination exists. | 4 |
| FR-07 | Personal photographs | Upload, select, replace and delete personal photos in private storage. | 5 |
| FR-08 | Virtual outfit previews | Submit a personal photo and selected pieces, view job progress, preview individual items and complete looks, retry or save successful results. | 5 |
| FR-09 | Prospective purchases | Add a product photo, link, price, currency, and metadata; edit or remove it. | 6 |
| FR-10 | Mixed outfits | Generate outfits combining a selected prospective item with compatible owned garments; compare alternatives and virtual previews. | 6 |
| FR-11 | Saved outfits | Save, favorite, unfavorite and delete generated looks. Saved outfits belong to one user. | 4 |
| FR-12 | Personalized recommendations | Suggest looks and explain color/style choices using preferences, wardrobe and likes/dislikes. | 7 |
| FR-13 | Outfit calendar | Schedule, reschedule and remove a saved look; mark it worn; view history and wear counts. | 8 |
| FR-14 | Wishlist | View and manage prospective purchases, distinguish planned and purchased items, and transfer acquired pieces into the wardrobe. | 6 |

The shopping assistant adds potential duplicate detection, wardrobe compatibility counts and purchase comparisons in Phase 9. The Phase 7 guided style assistant offers outfit and color advice grounded in the user's real collection.

## 3. Non-functional targets

These are engineering targets to measure during implementation and test on a representative Android phone and mobile network.

| Area | Initial target |
|---|---|
| Usability | Core actions accessible from five main tabs, clear empty states, accessible labels and touch targets, readable text. |
| Performance | Load the first wardrobe page with thumbnails within 2 seconds on a stable connection; generate basic rule-based recommendations within 2 seconds for 200 items. Paginate collections. |
| Security | Authenticated requests, least-privilege grants, ownership policies, private image storage, HTTPS in production, server-only provider secrets. |
| Privacy | Allow photo and account deletion; request camera/gallery permissions only when needed; show provider data processing details before a try-on request. |
| Scalability | Indexed owner/category/date queries, bounded recommendation search, asynchronous image jobs, independent user collections. |
| Reliability | Preserve user-entered metadata on upload errors; report processing failures; make repeated submissions safe; track incomplete uploads and jobs. |
| Compatibility | Validate Android first and maintain iOS-safe APIs. Pin the Expo SDK in Phase 1 and establish supported OS versions using that SDK's compatibility matrix. |
| Maintainability | Typed client interfaces, isolated modules, versioned migrations, repeatable setup and provider abstraction where models may change. |

## 4. User experience and navigation

- **Home** — Today’s outfit, quick generation, wardrobe overview and upcoming plans.
- **Wardrobe** — Clothing grid, category filters, item details, add/edit photo, processing and empty states.
- **Studio** — Outfit generation with style and occasion filters, saved looks, virtual fitting room and purchase comparisons.
- **Planner** — Calendar, daily outfit assignment, wear history and usage insights.
- **Profile** — Personal preferences, personal photos, wishlist, settings and account controls.

Use a warm neutral palette, editorial clothing photography, strong hierarchy and clothing cards on mobile. Final colors, typography and visual assets will be established in Phase 1.

Primary journeys:

1. Register → choose preferences → home → add a garment → review automatic tags → save.
2. Studio → choose an occasion and style → generate looks → inspect pieces → save or favorite.
3. Studio → choose a personal photo and outfit → review estimated usage → generate → preview → save.
4. Wishlist → add a prospective purchase → compare with wardrobe → preview or mark purchased.
5. Select saved outfit → choose calendar day → mark worn → review usage history.

## 5. Technical architecture

```mermaid
flowchart TD
    Mobile[Expo mobile app] --> Auth[Supabase Auth]
    Mobile --> DB[(Supabase PostgreSQL)]
    Mobile --> Storage[Private Supabase Storage]
    Mobile --> API[FastAPI]
    API --> DB
    API --> Storage
    API --> Worker[Image job processor]
    API --> Recommender[Outfit matching engine]
    Worker --> Rembg[Background removal]
    Worker --> Vision[Clothing recognition provider]
    Worker --> TryOn[Virtual try-on provider]
    API --> Stylist[Style assistant provider]
```

Use Expo Router for screen navigation and feature-specific TypeScript modules. Supabase handles authenticated CRUD and storage operations. FastAPI handles recommendation, AI orchestration and privileged operations, verifying the caller's access token and resource ownership. Durable job status is stored in PostgreSQL; the worker claims queued image jobs atomically and supports bounded retries. A local worker is sufficient for development; production worker hosting is evaluated in Phase 5.

### Repository layout

```text
mobile/
  src/app/             Routes and tab navigation
  src/components/      Shared UI components
  src/features/        Wardrobe, studio, planner, profile, wishlist
  src/lib/             Auth, API, storage clients
  assets/
backend/
  app/api/             FastAPI endpoints
  app/services/        Recommendations and AI/image services
  app/workers/         Background image processing
  tests/
supabase/migrations/   SQL changes and policies
docs/
```

## 6. Database design

The following logical schema is the starting point for versioned migrations in the relevant phases. IDs are UUIDs; user-owned records have an owner reference to `auth.users.id`. Timestamps are timezone-aware. Monetary values use decimal amounts with ISO currency codes.

| Table | Main fields | Phase |
|---|---|---|
| profiles | user_id (PK), display_name, size_preferences, preferred_styles, preferred_colors, timezone, created_at, updated_at | 2 |
| clothing_items | id, user_id, name, ownership (owned/prospective), category, color, secondary_colors, brand, size, material, styles, occasions, original_image_path, processed_image_path, thumbnail_path, product_url, price, currency, shopping_notes, purchased_at, archived_at | 3, 6 |
| outfits | id, user_id, signature, name, occasion, style, rationale, favorite, created_at | 4 |
| outfit_items | outfit_id, clothing_item_id (nullable when deleted), user_id, slot, position, item_snapshot | 4 |
| personal_photos | id, user_id, name, status, image_path, created_at | 5 |
| try_on_results | id, user_id, personal_photo_id, outfit_id (optional), item_ids, item_snapshot, provider, status, processing_token, completed_steps, processing_error, image_path, saved, created_at, updated_at | 5 |
| Wishlist | Stored in clothing_items using ownership, shopping_notes and purchased_at | 6 |
| shopping_purchases | user_id, source_item_id, nullable clothing_item_id, name, price, currency, purchased_at | 9 |
| outfit_feedback | user_id, signature, item_ids, reaction, updated_at | 7 |
| outfit_schedule | user_id, planned_date, outfit_id, created_at | 8 |
| outfit_wear_events | user_id, worn_date, nullable outfit_id, outfit_snapshot, recorded_at | 8 |

```mermaid
erDiagram
    PROFILES ||--o{ CLOTHING_ITEMS : owns
    PROFILES ||--o{ OUTFITS : saves
    OUTFITS ||--|{ OUTFIT_ITEMS : contains
    CLOTHING_ITEMS ||--o{ OUTFIT_ITEMS : referenced_by
    PROFILES ||--o{ PERSONAL_PHOTOS : uploads
    PROFILES ||--o{ TRY_ON_RESULTS : requests
    PERSONAL_PHOTOS ||--o{ TRY_ON_RESULTS : source
    OUTFITS o|--o{ TRY_ON_RESULTS : previews
    CLOTHING_ITEMS ||--o| WISHLIST_ENTRIES : listed_as
    OUTFITS ||--o{ OUTFIT_FEEDBACK : receives
    OUTFITS ||--o{ OUTFIT_SCHEDULE : scheduled
    OUTFITS ||--o{ OUTFIT_WEAR_EVENTS : worn
```

### Data integrity and privacy

- Require same-owner foreign keys for records connected to clothing, outfits, photos and jobs. Enforce valid categories, positive prices, valid status changes and unique job idempotency keys.
- Index user ID, category, ownership, favorites, scheduled date and job status as query patterns require.
- Use immutable outfit snapshots for historical names and metadata. Archive referenced garments for historical consistency; explicit photo removal must also remove stored copies and dependent previews as applicable. Ignore archived garments during new generation.
- Enable row-level security and restricted grants for all exposed tables, including links. Derive ownership from authenticated user identity. Use private buckets for wardrobe photos, personal photos and generated previews with matching owner policies.
- Use short-lived access URLs or authenticated downloads for images. For external try-on, transfer the selected image via a provider-supported private method such as base64 or short-lived URL. Never expose service credentials in the mobile app.
- Delete account data and stored files using a tracked, retryable cleanup operation. Discard expired upload drafts and orphaned files. Review external providers' retention and deletion capabilities before adopting them.

## 7. API design

Supabase supplies standard CRUD for the user-owned tables. Versioned FastAPI endpoints cover backend-specific operations.

| Method and route | Purpose | Phase |
|---|---|---|
| GET /health | Service health | 1 |
| POST /v1/wardrobe/{id}/process | Claim and process a wardrobe photo, including retry of eligible failed or stale processing | 3 |
| Supabase `clothing_items.image_status` | Persist and retrieve wardrobe processing state (general-purpose image jobs follow in Phase 5) | 3 |
| POST /v1/outfits/generate | Generate ranked outfits from authenticated wardrobe, filters and previously returned signatures | 4 |
| Supabase RPC `save_outfit` | Atomically save a deduplicated owned-garment combination and its snapshot metadata | 4 |
| POST /v1/try-on | Queue an asynchronous preview with personal photo and garment or outfit IDs | 5 |
| GET /v1/try-on/config | Check local try-on model availability and supported categories | 5 |
| POST /v1/try-on/{id}/retry | Retry failed or stale preview jobs | 5 |
| POST /v1/outfits/generate (optional prospective_id) | Generate combinations with one prospective item and owned garments | 6 |
| POST /v1/shopping/compare | Potential duplicates, coordinated outfit coverage, compatible-item counts, recorded price per combination | 9 |
| Supabase RPC shopping_summary | Owner-scoped purchase and wishlist totals by currency and recent purchase history | 9 |
| POST /v1/stylist | Get styling advice grounded in owned clothes and feedback | 7 |
| Supabase RPC `delete_my_account` | Delete the authenticated account and its profile; future phases extend storage cleanup | 2 |

Use validated JSON schemas, meaningful HTTP status codes, structured errors and consistent timestamps. Long-running requests return a job ID and status. Provider submissions use a client request key to avoid accidental duplicate generation when the network fails.

## 8. AI strategy and cost

| Component | Starting choice | Evaluation |
|---|---|---|
| Background removal | Rembg CPU locally or on backend | Test garment edge quality, white items, transparency, memory and processing time. |
| Clothing recognition | Vision model with structured output, user-editable labels | Compare category and color accuracy on actual wardrobe images; support manual entry when processing fails. |
| Outfit generation | Deterministic category, color, occasion and style matching | Rank bounded combinations with diversity and user preferences. Optional AI-generated rationale grounded in valid garment IDs. |
| Virtual try-on | Compare FASHN Try-On Max/v1.6 with a locally runnable model | Check identity preservation, garment detail, multiple-piece consistency, category coverage, cost, latency and licensing. |
| Personal style assistant | Local recommendation engine with bounded feedback weights | Ground responses in actual owned items, profile preferences, likes, dislikes and favorites. |

Outfit matching first creates combinations with compatible slots (top and bottom, or a one-piece; optional outerwear, footwear and accessories). Scoring favors requested occasion, color harmony, style compatibility and preferences. An outfit can show missing optional pieces transparently when inventory is limited. New alternatives should diversify the results while respecting the same filters.

Phase 5 uses locally installed FASHN VTON 1.5 with separate CUDA inference environment, CPU human parsing and pose detection, native-resolution 576 × 864 preview and sequential applications of up to three clothing garments. Results support tops, bottoms, one-pieces and outer layers. The local model omits footwear, accessories and full suit sets. Preview imagery estimates appearance; users select sizing based on actual measurements. A hosted provider supporting additional categories remains a future integration option.

### Personal-use cost estimate (USD, verified December 18, 2026)

- Expo, local development and rule-based outfit generation have no required per-generation fee.
- Supabase Free includes 500 MB of database and 1 GB of file storage. Monitor photo storage and free-project inactivity pauses.
- Rembg can run with local CPU resources. Hosted execution may add compute expense.
- FASHN API pricing lists $0.075 per credit with a $7.50 minimum top-up. A single v1.6 output uses one credit; Try-On Max uses 1–3 depending on settings. At that rate, 100 successful one-credit previews use $7.50 of credits. A three-piece sequential preview at one credit per step would use $0.225. Actual spending depends on selected model and generation count.
- AI vision and text providers and production backend hosting will be priced once their models and workloads are selected. Keep paid integrations disabled until configured and expose generation counts and estimated credit cost before submission.

## 9. Phase implementation checklist

Each phase is complete after its acceptance criteria work through normal app entry points and are validated on a supported device or suitable environment. The time estimates are planning ranges.

| Phase | Work | Exit milestone | Estimate |
|---|---|---|---|
| 0 | Requirements, architecture, data model, AI evaluation plan, tooling check, version control | Documented implementation baseline | 2–3 days |
| 1 | Initialize Expo TypeScript and FastAPI, establish design system, implement five-tab navigation and representative screens with demo data, run app | v0.1 navigable prototype | 3–5 days |
| 2 | Configure Supabase project, authentication, password recovery, sessions, profile and owner policies | v0.2 private user account | 3–5 days |
| 3 | Image picker and camera, upload, garment CRUD, tags, search, filters, background processing and retry | v0.3 digital wardrobe | 1–2 weeks |
| 4 | Recommendation engine, filters, alternative outfits, favorites and saved looks | v0.4 MVP | 1–2 weeks |
| 5 | Photo management, provider benchmark, image jobs and real individual/full-look previews | v0.5 virtual fitting room | 2–3 weeks |
| 6 | Wishlist, imported product photos, mixed owned/prospective outfits, preview comparisons, purchase management | v0.6 try before you buy | 1 week |
| 7 | Personalized suggestions, color advice, feedback and stylist | v0.7 personal style assistant | 1 week |
| 8 | Calendar, rescheduling, outfit history and clothing usage | v0.8 outfit planner | 1 week |
| 9 | Duplicate detection, compatible-item counts, purchase value and spending summaries | v0.9 shopping assistant | 1 week |
| 10 | End-to-end and multi-account testing, accessibility, performance, privacy verification, Android build and iOS build/testing | v1.0 personal release | 1–2 weeks |

### Phase 0 completion

- [x] Document all 14 functional requirements and non-functional targets.
- [x] Establish navigation and core user journeys.
- [x] Choose an initial stack, modular architecture, and database blueprint.
- [x] Define API boundaries, image jobs, and owner-specific access design.
- [x] Evaluate initial AI options and estimate early operational costs.
- [x] Record milestones and acceptance criteria.
- [x] Check development tooling.
- [x] Initialize local Git repository on the `main` branch.

## 10. Local development readiness

Verified on the Windows development machine:

| Tool | Result |
|---|---|
| Node.js | 24.21.0 |
| npm | 11.19.0 |
| Python | 3.14.7 |
| pip | 26.2.1 |
| Git | Available |
| Android Debug Bridge | Available; no device attached during check |
| Java | Executable available; build compatibility to be checked in Phase 1 |
| Docker | Executable available; daemon readiness to be checked if local Supabase is used |

Phase 1 initialized Expo SDK 58 and locked dependencies, created the five-tab prototype with a sample wardrobe, and verified the web, Android and iOS bundles plus the backend health endpoint. The SDK's published minimums are Android 7 and iOS 16.4. The Android emulator did not reach an online state; native device validation is pending. Phase 2 requires a Supabase project for real authentication/storage. Phase 5 requires a selected virtual try-on integration and its credentials if using a hosted provider. iOS validation requires a physical device or appropriate build/testing access.

## 11. References

- [Expo setup and requirements](https://docs.expo.dev/tutorial/create-your-first-app/)
- [Expo SDK compatibility matrix](https://docs.expo.dev/versions/)
- [Supabase React Native integration](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase pricing](https://supabase.com/pricing)
- [Rembg project](https://github.com/danielgatis/rembg)
- [FASHN try-on API](https://fashn.ai/products/api)
- [FASHN API pricing](https://help.fashn.ai/plans-and-pricing/api-pricing)
