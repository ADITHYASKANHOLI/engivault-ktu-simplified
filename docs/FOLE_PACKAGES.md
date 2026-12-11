# FOLE Packages — Study Material Package Management System

**FOLE Packages** is a curated study material bundle subsystem built inside FOLE WEB (`ENGIVAULT`). It enables administrators to bundle subject-scoped academic materials (notes, previous year questions, slides, archives) behind an uncropped promotional flyer and a permanent landing page for signed-in FOLE users (`/packages/[slug]`).

---

## 1. Architecture Overview

### Data Model (`material_packages` + `package_materials`)
- **`public.material_packages`**: Stores each curated package (`id`, `subject_id`, `title`, `slug`, `description`, `cover_image_path`, `cover_image_alt`, `cover_image_width`, `cover_image_height`, `status` in `draft | published | archived`, `version` for optimistic concurrency, timestamps including `published_at`, `archived_at`, `deleted_at`).
- **`public.package_materials`**: Ordered relational junction table linking `package_id` → `material_id` (`display_order >= 1`, unique constraint on `(package_id, material_id)`).
- **Non-Destructive References**: Packages strictly *reference* existing FOLE study materials. Duplicating a package creates new metadata and junction rows without duplicating files in `engivault-materials`. Deleting a package removes only the bundle and its public URL (`/packages/[slug]`) while original documents stay intact in FOLE.
- **Canonical Subject Ownership**: Material subject ownership is verified along `materials -> lessons -> modules -> subjects` in both TypeScript queries (`lib/queries/packages.ts`) and PostgreSQL RPCs (`supabase/migrations/017_fole_packages.sql`). Cross-subject attachments are blocked on both client and server.

### Converging Creation Workflows
1. **Upload Wizard (`/admin/dashboard/uploads`)**:
   - **Upload individual material**: Original 3-step document upload pipeline preserved identically.
   - **Create a new package**: Mounts the unified playlist editor with multi-document queue and cover flyer uploader.
   - **Upload into an existing package**: Selects an existing package, restricts modules/lectures to the package's subject, uploads multi-file documents (`concurrency = 2`, idempotent retries), and appends them sequentially.
2. **Packages Admin & Bulk Materials (`/admin/dashboard/packages`, `/admin/dashboard/materials`)**:
   - **Packages Dashboard**: Metrics (`Total`, `Published`, `Drafts`, `Archived`), filters, list/card switcher, Create/Edit/Preview/Publish/Unpublish/Archive/Duplicate/Delete.
   - **Bulk Materials**: Multi-select study materials to **Create package from selected** or **Add selected to existing package**, with live multi-subject conflict detection and one-click subject scoping cleanup.
3. **Unified Playlist-Style Editor (`components/admin/packages/PackageEditorWorkspace.tsx`)**:
   - Combines **Select Existing Subject Materials** (searchable, filterable by module/lecture/type/status) and **Upload New Materials** into a single drag-reorderable and keyboard/button-accessible playlist.
   - Prevents accidental silent side effects: draft/unpublished materials trigger an explicit confirmation modal rather than being silently published alongside the package.

### Natural Cover Flyers & Dynamic Open Graph Previews
- **Storage Bucket**: Private bucket `engivault-package-covers` (`public = false`, configurable ceiling defaulting to `10 MB`, `JPEG` / `PNG` / `WebP` only). SVGs, HTML/XML polyglots, path traversal strings, and decompression bombs are rejected by `validatePackageFlyerBuffer` (`lib/packages/flyer.ts`).
- **Uncropped Presentation**: Every cover uploader, admin preview, package card, and `/packages/[slug]` hero renders flyers using `object-contain` and natural image dimensions so landscape, portrait, and square banners display completely uncropped.
- **Dynamic OG Composition (`GET /api/packages/[slug]/og`)**: Uses `next/og` (`ImageResponse`, `runtime = "nodejs"`) to compose a branded `1200 × 630` PNG social card on `#050908` / `#00A86B` obsidian-emerald backdrop using `contain` geometry (`computeContainBox`) for WhatsApp, Telegram, X, and Discord previews without external binary dependencies.

---

## 2. Database Migration & Supabase Setup

Apply `supabase/migrations/017_fole_packages.sql` against your Supabase PostgreSQL instance before deploying production builds:

1. **Prerequisites**: Prior base schema migrations (`materials`, `lessons`, `modules`, `subjects`, `departments`, `semesters`, `activity_logs`, `public.is_admin()`, `public.handle_updated_at()`) must already be applied. Migration 017 creates the private helper schema if needed.
2. **Apply Migration**:
   - Via Supabase SQL Editor: run the contents of `supabase/migrations/017_fole_packages.sql`.
   - Or via Supabase CLI: `supabase db push` / linked migration runner.
3. **What Migration `017` Provisions**:
   - `material_packages` and `package_materials` tables, constraints, and indexes.
   - Private storage bucket `engivault-package-covers` (`10 MB` limit, raster MIME allowlist) and admin storage RLS policies.
   - Public `SELECT` RLS policies filtering strictly to published packages whose subject, module, lecture, and material rows are all published and non-deleted.
   - `SECURITY DEFINER` transactional RPCs (`rpc_package_add_materials`, `rpc_package_reorder_materials`, `rpc_package_publish`) and `app_private.get_material_canonical_subject`, with execution revoked from `public`, `anon`, and `authenticated` and granted solely to `service_role`.

---

Apply `018_require_package_sign_in.sql` after migration 017 to remove guest access through the Supabase Data API. Package links return guests to the requested package after sign-in. Package covers and social preview images also require a session. Apply `019_require_file_login.sql` with the web release to make FOLE file buckets private and restrict direct reads of file-bearing records. Standalone downloads, legacy lecture videos and flyers use authenticated FOLE routes. Previously issued storage links expire on their existing schedules. External providers control access to documents hosted on their own sites.

## 3. Environment Variables & Vercel Configuration

No private secrets belong in client bundles (`NEXT_PUBLIC_*`). Keep `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY`, `ADMIN_ACCESS_CODE`, `ADMIN_ACCESS_CODE_HASH`, and `ADMIN_SESSION_SECRET` strictly server-side.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Recommended (Prod) | `https://${VERCEL_URL}` / `http://localhost:3000` | Canonical origin for `<link rel="canonical">`, share URLs, and Open Graph `og:image` links |
| `PACKAGE_FLYER_MAX_BYTES` | Optional | `10485760` (`10 MB`) | Maximum uploaded cover flyer byte size |
| `PACKAGE_FLYER_MAX_DIMENSION` | Optional | `8192` | Maximum width or height (px) guard against image bombs |
| `PACKAGE_FLYER_MAX_PIXELS` | Optional | `40000000` (`40 MP`) | Maximum total decoded pixel count guard |

### Dual-Mode Persistence & Production Safety
- When Supabase credentials are valid, all package reads, mutations, flyer uploads, and audit logs use **Supabase PostgreSQL & Storage**.
- In local zero-config development (`isSupabaseConfigured() === false`), FOLE Packages persists cleanly to `.engivault-local-store.json` via `lib/queries/fallback-store.ts`.
- In production (`NODE_ENV === "production"` or `VERCEL === "1"`), local filesystem reads/writes are strictly disabled; missing Supabase configuration returns controlled `503 SERVICE_UNAVAILABLE` JSON responses.

---

## 4. Verification Commands

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run test:security
node scripts/test-engivault.mjs
npx playwright test e2e/tests/packages.spec.ts
```
