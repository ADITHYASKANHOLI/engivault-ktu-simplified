import { test, expect, APIRequestContext } from "@playwright/test";
import zlib from "node:zlib";

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const TEST_ADMIN_CODE = process.env.PLAYWRIGHT_ADMIN_CODE || process.env.ADMIN_ACCESS_CODE || "";

const SEED_PUB_PKG_ID = "pkg-00001-mat101-exam-essentials";
const SEED_PUB_SLUG = "engineering-mathematics-exam-essentials";
const SEED_PUB_TITLE = "Engineering Mathematics — Complete Exam Essentials";
const SEED_DRAFT_SLUG = "engineering-graphics-drafting-kit";
const SEED_DRAFT_TITLE = "Engineering Graphics — Previous Year Drafting Kit";
const SEED_SUBJECT_SLUG = "engineering-mathematics";

/**
 * Generates a minimal valid deflated RGB PNG buffer of arbitrary dimensions
 * using Node's built-in zlib so tests need no external binary assets.
 */
function createValidTestPng(width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      raw[idx] = 16;
      raw[idx + 1] = 185;
      raw[idx + 2] = 129;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function loginAdmin(apiCtx: APIRequestContext): Promise<boolean> {
  if (!TEST_ADMIN_CODE) return false;
  const res = await apiCtx.post(`${BASE_URL}/api/admin/login`, {
    headers: {
      Origin: BASE_URL,
      "Content-Type": "application/json",
    },
    data: { code: TEST_ADMIN_CODE, redirect: "/admin/dashboard/packages" },
  });
  return res.ok();
}

test.describe("FOLE Packages — End-to-End, Security, SSR OG & Sharing", () => {
  test("1. All admin package endpoints fail closed (401) and admin UI redirects unauthenticated users", async ({
    request,
    page,
  }) => {
    const adminGets = [
      "/api/admin/packages",
      "/api/admin/packages/eligible-materials?subjectId=11111111-1111-1111-1111-111111111111",
      `/api/admin/packages/${SEED_PUB_PKG_ID}`,
      `/api/admin/packages/${SEED_PUB_PKG_ID}/flyer`,
    ];
    for (const url of adminGets) {
      const res = await request.get(`${BASE_URL}${url}`);
      expect(res.status(), `GET ${url} must require admin auth`).toBe(401);
    }

    const adminMutations = [
      { method: "post" as const, url: "/api/admin/packages", data: { title: "X", subject_id: "1" } },
      { method: "patch" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}`, data: { title: "Y" } },
      { method: "post" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}/materials`, data: { material_ids: ["m1"] } },
      { method: "patch" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}/reorder`, data: { ordered_material_ids: ["m1"] } },
      { method: "patch" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}/status`, data: { status: "draft" } },
      { method: "post" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}/duplicate`, data: {} },
      { method: "delete" as const, url: `/api/admin/packages/${SEED_PUB_PKG_ID}`, data: {} },
    ];

    for (const m of adminMutations) {
      const res = await request[m.method](`${BASE_URL}${m.url}`, {
        headers: { Origin: BASE_URL, "Content-Type": "application/json" },
        data: m.data,
      });
      expect(res.status(), `${m.method.toUpperCase()} ${m.url} must reject unauthenticated callers`).toBe(401);
    }

    await page.goto(`${BASE_URL}/admin/dashboard/packages`);
    await expect(page).toHaveURL(/\/admin\/login(?:\?|$)/);
  });

  test("Guests must sign in to access published packages", async ({ request, page }) => {
    const pkg = `/api/packages/${SEED_PUB_SLUG}`;
    for (const path of ["/api/packages", pkg, `${pkg}/flyer`, `${pkg}/og`,
      `/api/materials/download?package=${SEED_PUB_SLUG}&id=test`]) {
      expect((await request.get(`${BASE_URL}${path}`)).status()).toBe(401);
    }

    await page.goto(`${BASE_URL}/packages/${SEED_PUB_SLUG}`);
    await expect(page).toHaveURL(url =>
      url.searchParams.get("auth") === "login" &&
      url.searchParams.get("returnTo") === `/packages/${SEED_PUB_SLUG}`
    );
    await expect(page.getByText(SEED_PUB_TITLE)).toHaveCount(0);
  });

  test("2. Signed-in visibility: published seeded package renders cleanly; draft package is hidden everywhere", async ({
    page,
  }) => {
    const request = page.request;
    test.skip(!TEST_ADMIN_CODE, "A test admin code is required to verify signed-in package access.");
    expect(await loginAdmin(request)).toBe(true);
    // Public API list includes published Math bundle but excludes Draft Graphics bundle
    const listRes = await request.get(`${BASE_URL}/api/packages`);
    expect(listRes.status()).toBe(200);
    const listData = await listRes.json();
    expect(Array.isArray(listData)).toBeTruthy();

    const slugs = listData.map((p: any) => p.slug);
    expect(slugs).toContain(SEED_PUB_SLUG);
    expect(slugs).not.toContain(SEED_DRAFT_SLUG);

    // Draft slug API endpoints MUST return HTTP 404, and SSR/Browser MUST render Unavailable + noindex (never leaking draft content)
    expect((await request.get(`${BASE_URL}/api/packages/${SEED_DRAFT_SLUG}`)).status()).toBe(404);
    expect((await request.get(`${BASE_URL}/api/packages/${SEED_DRAFT_SLUG}/flyer`)).status()).toBe(404);
    expect((await request.get(`${BASE_URL}/api/packages/${SEED_DRAFT_SLUG}/og`)).status()).toBe(404);

    const draftSsr = await request.get(`${BASE_URL}/packages/${SEED_DRAFT_SLUG}`);
    const draftHtml = await draftSsr.text();
    expect(draftHtml).toContain("noindex");
    expect(draftHtml).not.toContain(SEED_DRAFT_TITLE);
    await page.goto(`${BASE_URL}/packages/${SEED_DRAFT_SLUG}`);
    await expect(page.getByRole("heading", { name: /Study Package Unavailable/i })).toBeVisible({
      timeout: 15000,
    });

    // Search API surfaces published package cleanly
    const searchMath = await request.get(`${BASE_URL}/api/search?q=Exam%20Essentials`);
    expect(searchMath.status()).toBe(200);
    const searchResults = await searchMath.json();
    expect(
      searchResults.some((item: any) => item.type === "package" && item.url === `/packages/${SEED_PUB_SLUG}`)
    ).toBeTruthy();

    // Materials catalog page supports All | Materials | Packages switcher
    await page.goto(`${BASE_URL}/materials`);
    await expect(page.getByRole("tab", { name: /^Packages/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole("tab", { name: /^Packages/i }).click();
    await expect(page).toHaveURL(/view=packages/);
    await expect(page.getByText(SEED_PUB_TITLE)).toBeVisible();
    await expect(page.getByText(SEED_DRAFT_TITLE)).toHaveCount(0);

    // Subject page displays Study Material Packages section
    await page.goto(`${BASE_URL}/subjects/${SEED_SUBJECT_SLUG}`);
    await expect(page.getByRole("heading", { name: /Study Material Packages/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(SEED_PUB_TITLE)).toBeVisible();
  });

  test("3. SSR Open Graph metadata, 1200x630 dynamic PNG OG endpoint, uncropped flyer, and sharing controls", async ({
    page,
  }) => {
    const request = page.request;
    test.skip(!TEST_ADMIN_CODE, "A test admin code is required to verify signed-in package access.");
    expect(await loginAdmin(request)).toBe(true);
    // Inspect raw SSR HTML for WhatsApp/Telegram link preview tags
    const ssrRes = await request.get(`${BASE_URL}/packages/${SEED_PUB_SLUG}`);
    expect(ssrRes.status()).toBe(200);
    const html = await ssrRes.text();
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain(`/api/packages/${SEED_PUB_SLUG}/og`);
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain("summary_large_image");
    expect(html).toContain('rel="canonical"');

    // Verify dynamic OG PNG endpoint actually returns valid PNG image
    const ogRes = await request.get(`${BASE_URL}/api/packages/${SEED_PUB_SLUG}/og`);
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()["content-type"]).toContain("image/png");
    const ogBytes = await ogRes.body();
    expect(ogBytes.subarray(0, 4).toString("hex")).toBe("89504e47");

    // Verify public landing page renders uncropped flyer, ordered materials & share tools
    await page.goto(`${BASE_URL}/packages/${SEED_PUB_SLUG}`);
    await expect(
      page.getByRole("heading", { name: /Engineering Mathematics — Complete Exam Essentials/i })
    ).toBeVisible({ timeout: 15000 });

    const flyerImg = page.locator(`img[src*="/api/packages/${SEED_PUB_SLUG}/flyer"]`).first();
    await expect(flyerImg).toBeVisible();
    await expect(flyerImg).toHaveCSS("object-fit", "contain");

    // Share modal opens with WhatsApp, Telegram, Copy Caption, Flyer & QR modal
    await page.getByRole("button", { name: /^Share Options$/i }).first().click();
    const shareDialog = page.getByRole("dialog");
    await expect(shareDialog.getByRole("link", { name: /WhatsApp/i })).toBeVisible();
    await expect(shareDialog.getByRole("link", { name: /Telegram/i })).toBeVisible();
    await expect(shareDialog.getByRole("button", { name: /Copy Caption/i })).toBeVisible();
    await expect(shareDialog.getByRole("link", { name: /Download Original Cover Flyer/i })).toBeVisible();
    await shareDialog.getByRole("button", { name: /^QR Code$/i }).click();
    await expect(page.getByAltText(/QR code for Engineering Mathematics/i)).toBeVisible();
  });

  test("4. Authenticated Admin Package full lifecycle: validation, preview, publish, slug immutability, concurrency 409, archive & safe delete", async ({
    page,
  }) => {
    const api = page.request;
    const loggedIn = await loginAdmin(api);
    test.skip(!loggedIn, "Skipped authenticated lifecycle: set PLAYWRIGHT_ADMIN_CODE / ADMIN_ACCESS_CODE + ADMIN_SESSION_SECRET in test env");

    // Verify Upload Wizard has all 3 modes including Individual Material preserved untouched
    await page.goto(`${BASE_URL}/admin/dashboard/uploads`);
    await expect(page).toHaveURL(/\/admin\/dashboard\/uploads/);
    await expect(page.getByRole("button", { name: /Upload individual material/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /Create a new package/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Upload into an existing package/i })).toBeVisible();

    // Verify Bulk Materials selection & multi-subject conflict banner
    await page.goto(`${BASE_URL}/admin/dashboard/materials`);
    const desktopTable = page.locator("table");
    await expect(desktopTable).toBeVisible({ timeout: 15000 });
    const mathBox = desktopTable.getByLabel(/Select Module 1 Handwritten Class Notes/i).first();
    const egBox = desktopTable.getByLabel(/Select Engineering Graphics Drawing Sheet Standards/i).first();
    if ((await mathBox.count()) > 0 && (await egBox.count()) > 0) {
      await mathBox.check();
      await egBox.check();
      await expect(page.getByText(/different subjects/i)).toBeVisible();
    }

    // Reject SVG upload cleanly on cover endpoint
    const svgRes = await api.post(`${BASE_URL}/api/admin/upload`, {
      headers: { Origin: BASE_URL },
      multipart: {
        bucket: "engivault-package-covers",
        folder: "package-covers",
        file: {
          name: "bad.svg",
          mimeType: "image/svg+xml",
          buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        },
      },
    });
    expect(svgRes.status()).toBe(400);

    // Upload valid portrait PNG flyer (600x900 arbitrary aspect ratio)
    const pngBuf = createValidTestPng(600, 900);
    const upRes = await api.post(`${BASE_URL}/api/admin/upload`, {
      headers: { Origin: BASE_URL },
      multipart: {
        bucket: "engivault-package-covers",
        folder: "package-covers",
        file: {
          name: "portrait-flyer.png",
          mimeType: "image/png",
          buffer: pngBuf,
        },
      },
    });
    expect(upRes.status()).toBe(200);
    const upJson = await upRes.json();
    expect(upJson.storagePath).toContain("package-covers/");
    expect(upJson.width).toBe(600);
    expect(upJson.height).toBe(900);

    // Reject cross-subject attachment on create
    const crossSubRes = await api.post(`${BASE_URL}/api/admin/packages`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        title: "E2E Cross Subject Test",
        subject_id: "11111111-1111-1111-1111-111111111111", // Math
        cover_image_path: upJson.storagePath,
        cover_image_width: 600,
        cover_image_height: 900,
        material_ids: ["m3333333-3333-3333-3333-333333333333"], // Graphics material
      },
    });
    expect(crossSubRes.status()).toBe(400);

    // Create Draft Math package with 2 Math materials
    const createRes = await api.post(`${BASE_URL}/api/admin/packages`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        title: "E2E Calculus Sprint Pack",
        subject_id: "11111111-1111-1111-1111-111111111111",
        description: "End-to-end automated verification package.",
        cover_image_path: upJson.storagePath,
        cover_image_width: 600,
        cover_image_height: 900,
        material_ids: [
          "m1111111-1111-1111-1111-111111111111",
          "m2222222-2222-2222-2222-222222222222",
        ],
      },
    });
    expect(createRes.status()).toBe(201);
    const createdPkg = await createRes.json();
    const initialSlug = createdPkg.slug;
    expect(createdPkg.status).toBe("draft");

    // Admin preview works while Draft, while Public endpoints/page hide draft completely
    await page.goto(`${BASE_URL}/admin/dashboard/packages/${createdPkg.id}/preview`);
    await expect(page.getByText(/Admin Preview/i).first()).toBeVisible({ timeout: 15000 });
    expect((await api.get(`${BASE_URL}/api/packages/${initialSlug}`)).status()).toBe(404);
    const draftCreatedSsr = await (await api.get(`${BASE_URL}/packages/${initialSlug}`)).text();
    expect(draftCreatedSsr).toContain("noindex");
    expect(draftCreatedSsr).not.toContain("E2E Calculus Sprint Pack");

    // Reorder materials and verify persisted sequence reverses correctly
    const reorderRes = await api.patch(`${BASE_URL}/api/admin/packages/${createdPkg.id}/reorder`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        ordered_material_ids: [
          "m2222222-2222-2222-2222-222222222222",
          "m1111111-1111-1111-1111-111111111111",
        ],
        expected_version: createdPkg.version,
      },
    });
    expect(reorderRes.status()).toBe(200);
    const reorderPayload = await reorderRes.json();
    const reorderedPkg = reorderPayload.package || reorderPayload;
    expect(reorderedPkg.package_materials[0].material_id).toBe("m2222222-2222-2222-2222-222222222222");

    // Publish package
    const pubRes = await api.patch(`${BASE_URL}/api/admin/packages/${createdPkg.id}/status`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        status: "published",
        expected_version: reorderedPkg.version,
      },
    });
    expect(pubRes.status()).toBe(200);
    const publishedPkg = await pubRes.json();
    expect(publishedPkg.status).toBe("published");

    // Verify public landing page now works AND OG portrait cover renders 200
    expect((await api.get(`${BASE_URL}/packages/${initialSlug}`)).status()).toBe(200);
    const ogPortrait = await api.get(`${BASE_URL}/api/packages/${initialSlug}/og`);
    expect(ogPortrait.status()).toBe(200);

    // Update title and verify permanent slug stays unchanged; also check optimistic 409 conflict
    const staleVersion = createdPkg.version;
    const conflictRes = await api.patch(`${BASE_URL}/api/admin/packages/${createdPkg.id}`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        title: "Should Conflict",
        expected_version: staleVersion,
      },
    });
    expect(conflictRes.status()).toBe(409);

    const renameRes = await api.patch(`${BASE_URL}/api/admin/packages/${createdPkg.id}`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        title: "E2E Calculus Sprint Pack Updated",
        expected_version: publishedPkg.version,
      },
    });
    expect(renameRes.status()).toBe(200);
    const renamedPkg = await renameRes.json();
    expect(renamedPkg.slug).toBe(initialSlug);

    // Archive -> Public API returns 404 and SSR hides archived package cleanly
    const archRes = await api.patch(`${BASE_URL}/api/admin/packages/${createdPkg.id}/status`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        status: "archived",
        expected_version: renamedPkg.version,
      },
    });
    expect(archRes.status()).toBe(200);
    expect((await api.get(`${BASE_URL}/api/packages/${initialSlug}`)).status()).toBe(404);
    const archivedSsr = await (await api.get(`${BASE_URL}/packages/${initialSlug}`)).text();
    expect(archivedSsr).toContain("noindex");

    // Hard cleanup delete of test package -> original Math material MUST remain intact
    const delRes = await api.delete(`${BASE_URL}/api/admin/packages/${createdPkg.id}?hard=true`, {
      headers: { Origin: BASE_URL },
    });
    expect(delRes.status()).toBe(200);

    const matsAfterRes = await api.get(`${BASE_URL}/api/admin/materials`);
    expect(matsAfterRes.status()).toBe(200);
    const matsAfter = await matsAfterRes.json();
    expect(matsAfter.some((m: any) => m.id === "m1111111-1111-1111-1111-111111111111")).toBeTruthy();

    await page.goto(`${BASE_URL}/subjects/${SEED_SUBJECT_SLUG}`);
    await expect(page.getByText(/Limits & Derivatives/i).first()).toBeVisible();
  });
});

test("Direct file URLs require a current FOLE session", async ({ request }) => {
  const paths = [
    "/api/materials/download?id=m1111111-1111-1111-1111-111111111111",
    "/api/materials/download?path=materials/example.pdf",
    "/api/videos/play?id=sample",
    "/api/works/example/flyer",
    "/api/fole-works/example/flyer",
    "/api/space/events/example/flyer",
    "/api/files/image/engivault-avatars/example/card.png",
    "/videos/fole-intro.mp4",
  ];
  for (const path of paths) {
    for (const method of ["GET", "HEAD"]) {
      const response = await request.fetch(BASE_URL + path, { method, maxRedirects: 0 });
      expect(response.status(), method + " " + path).toBe(401);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(response.headers()["location"]).toBeUndefined();
    }
  }
});
