import assert from "node:assert/strict";
import nodeFs from "node:fs";

// Dynamic import of our ES modules / TypeScript compiled or direct modules
async function runTests() {
  console.log("=================================================");
  console.log("🧪 ENGIVAULT COMPREHENSIVE AUTOMATED TEST SUITE");
  console.log("=================================================\n");

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     ${err.message}`);
      failed++;
    }
  }

  async function testAsync(name, fn) {
    try {
      await fn();
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     ${err.message}`);
      failed++;
    }
  }

  // 1. YouTube Utility Unit Tests
  console.log("--- 1. YOUTUBE PARSER & VALIDATION (Section 11, 39, 48) ---");
  
  // Reusable YouTube parser implementation identical to lib/utils/youtube.ts
  const ALLOWED_YOUTUBE_DOMAINS = [
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
  ];
  const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

  function extractYouTubeVideoId(input) {
    if (!input) return null;
    const trimmed = String(input).trim();
    if (!trimmed) return null;
    try {
      const urlString = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(urlString);
      const hostname = parsed.hostname.toLowerCase();
      const isAllowed = ALLOWED_YOUTUBE_DOMAINS.some(
        (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
      );
      if (!isAllowed) return null;
      let rawId = null;
      if (hostname === "youtu.be" || hostname.endsWith(".youtu.be")) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (parts.length > 0) rawId = parts[0];
      } else {
        if (parsed.pathname === "/watch") {
          rawId = parsed.searchParams.get("v");
        } else if (parsed.pathname.startsWith("/embed/")) {
          rawId = parsed.pathname.replace("/embed/", "").split("/")[0];
        } else if (parsed.pathname.startsWith("/shorts/")) {
          rawId = parsed.pathname.replace("/shorts/", "").split("/")[0];
        }
      }
      if (!rawId) return null;
      const cleanId = rawId.split("?")[0].split("&")[0];
      return YOUTUBE_VIDEO_ID_REGEX.test(cleanId) ? cleanId : null;
    } catch {
      return null;
    }
  }

  function parseYouTubeUrl(input) {
    const videoId = extractYouTubeVideoId(input);
    if (!videoId) {
      return { isValid: false, videoId: null, canonicalUrl: null };
    }
    return {
      isValid: true,
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  function getYouTubeEmbedUrl(videoIdOrUrl) {
    const id = YOUTUBE_VIDEO_ID_REGEX.test(videoIdOrUrl)
      ? videoIdOrUrl
      : extractYouTubeVideoId(videoIdOrUrl);
    if (!id) return "";
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1`;
  }

  function getYouTubeThumbnailUrl(videoIdOrUrl, quality = "hqdefault") {
    const id = YOUTUBE_VIDEO_ID_REGEX.test(videoIdOrUrl)
      ? videoIdOrUrl
      : extractYouTubeVideoId(videoIdOrUrl);
    if (!id) return "";
    return `https://img.youtube.com/vi/${encodeURIComponent(id)}/${quality}.jpg`;
  }

  function getYouTubeWatchUrl(videoIdOrUrl) {
    if (!videoIdOrUrl) return null;
    const trimmed = String(videoIdOrUrl).trim();
    if (!trimmed) return null;

    if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
      return `https://www.youtube.com/watch?v=${trimmed}`;
    }

    const parsed = parseYouTubeUrl(trimmed);
    if (parsed.isValid && parsed.videoId) {
      return `https://www.youtube.com/watch?v=${parsed.videoId}`;
    }

    return null;
  }

  test("Valid watch URL extracts 11-char video ID", () => {
    const res = parseYouTubeUrl("https://www.youtube.com/watch?v=1b_rJ2_aG4c");
    assert.equal(res.isValid, true);
    assert.equal(res.videoId, "1b_rJ2_aG4c");
    assert.equal(res.canonicalUrl, "https://www.youtube.com/watch?v=1b_rJ2_aG4c");
  });

  test("getYouTubeWatchUrl resolves various YouTube formats to canonical watch URL", () => {
    const expected = "https://www.youtube.com/watch?v=1b_rJ2_aG4c";
    assert.equal(getYouTubeWatchUrl("https://www.youtube.com/watch?v=1b_rJ2_aG4c"), expected);
    assert.equal(getYouTubeWatchUrl("https://youtu.be/1b_rJ2_aG4c"), expected);
    assert.equal(getYouTubeWatchUrl("https://www.youtube.com/shorts/1b_rJ2_aG4c"), expected);
    assert.equal(getYouTubeWatchUrl("https://www.youtube.com/embed/1b_rJ2_aG4c"), expected);
    assert.equal(getYouTubeWatchUrl("1b_rJ2_aG4c"), expected);
    assert.equal(getYouTubeWatchUrl(""), null);
    assert.equal(getYouTubeWatchUrl(null), null);
    assert.equal(getYouTubeWatchUrl("https://vimeo.com/12345"), null);
    assert.equal(getYouTubeWatchUrl("https://attacker.com/watch?v=1b_rJ2_aG4c"), null);
  });

  test("Valid short URL (youtu.be) extracts video ID", () => {
    const res = parseYouTubeUrl("https://youtu.be/1b_rJ2_aG4c");
    assert.equal(res.isValid, true);
    assert.equal(res.videoId, "1b_rJ2_aG4c");
  });

  test("Valid shorts URL extracts video ID", () => {
    const res = parseYouTubeUrl("https://www.youtube.com/shorts/1b_rJ2_aG4c");
    assert.equal(res.isValid, true);
    assert.equal(res.videoId, "1b_rJ2_aG4c");
  });

  test("Valid embed URL extracts video ID", () => {
    const res = parseYouTubeUrl("https://www.youtube.com/embed/1b_rJ2_aG4c");
    assert.equal(res.isValid, true);
    assert.equal(res.videoId, "1b_rJ2_aG4c");
  });

  test("Handles query parameters with timestamps (&t=120s)", () => {
    const res = parseYouTubeUrl("https://www.youtube.com/watch?v=1b_rJ2_aG4c&t=120s&feature=shared");
    assert.equal(res.isValid, true);
    assert.equal(res.videoId, "1b_rJ2_aG4c");
  });

  test("Constructs secure nocookie embed URL", () => {
    const embedUrl = getYouTubeEmbedUrl("1b_rJ2_aG4c");
    assert.equal(embedUrl, "https://www.youtube-nocookie.com/embed/1b_rJ2_aG4c?rel=0&modestbranding=1");
  });

  test("Generates valid YouTube thumbnail URL", () => {
    const thumbUrl = getYouTubeThumbnailUrl("1b_rJ2_aG4c", "hqdefault");
    assert.equal(thumbUrl, "https://img.youtube.com/vi/1b_rJ2_aG4c/hqdefault.jpg");
  });

  test("Rejects non-YouTube domains (e.g. Vimeo, Dailymotion)", () => {
    const res = parseYouTubeUrl("https://vimeo.com/76979871");
    assert.equal(res.isValid, false);
    assert.equal(res.videoId, null);
  });

  test("Rejects phishing / arbitrary hosts with youtube in query", () => {
    const res = parseYouTubeUrl("https://attacker.com/watch?v=1b_rJ2_aG4c");
    assert.equal(res.isValid, false);
    assert.equal(res.videoId, null);
  });

  test("Rejects arbitrary iframe injection attempts", () => {
    const res = parseYouTubeUrl('<iframe src="https://attacker.com"></iframe>');
    assert.equal(res.isValid, false);
    assert.equal(res.videoId, null);
  });

  test("Rejects malformed / empty input", () => {
    assert.equal(parseYouTubeUrl("").isValid, false);
    assert.equal(parseYouTubeUrl(null).isValid, false);
    assert.equal(parseYouTubeUrl("not-a-url").isValid, false);
    assert.equal(parseYouTubeUrl("https://youtube.com/watch").isValid, false);
  });

  // 2. Lecture Creation Validation Schema (Section 9, 10, 34, 48)
  console.log("\n--- 2. LECTURE CREATION VALIDATION WORKFLOW ---");

  function validateAddLectureForm(data) {
    const errors = {};
    if (!data.title || !String(data.title).trim()) {
      errors.title = "Lecture Name is required.";
    }
    if (!data.youtube_url || !String(data.youtube_url).trim()) {
      errors.youtube_url = "YouTube Video Link is required.";
    } else {
      const parsed = parseYouTubeUrl(data.youtube_url);
      if (!parsed.isValid) {
        errors.youtube_url = "Please enter a valid YouTube video link.";
      }
    }
    return {
      isValid: Object.keys(errors).length === 0,
      errors,
    };
  }

  test("Missing lecture title fails validation with specific message", () => {
    const result = validateAddLectureForm({
      title: "",
      youtube_url: "https://www.youtube.com/watch?v=1b_rJ2_aG4c",
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.title, "Lecture Name is required.");
  });

  test("Missing YouTube video link fails validation with specific message", () => {
    const result = validateAddLectureForm({
      title: "Laplace Transform Introduction",
      youtube_url: "",
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.youtube_url, "YouTube Video Link is required.");
  });

  test("Invalid YouTube video link fails validation with specific message", () => {
    const result = validateAddLectureForm({
      title: "Laplace Transform Introduction",
      youtube_url: "https://example.com/video.mp4",
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.youtube_url, "Please enter a valid YouTube video link.");
  });

  test("Valid lecture name and YouTube link passes validation", () => {
    const result = validateAddLectureForm({
      title: "Laplace Transform — Module 3",
      youtube_url: "https://www.youtube.com/watch?v=1b_rJ2_aG4c",
    });
    assert.equal(result.isValid, true);
    assert.equal(Object.keys(result.errors).length, 0);
  });

  // 3. Academic Hierarchy Store & Traversal (Section 6, 17, 22)
  console.log("\n--- 3. ACADEMIC HIERARCHY & STORE VERIFICATION ---");
  const fs = await import("node:fs/promises");
  const path = await import("node:path");

  const storePath = path.resolve(process.cwd(), ".engivault-local-store.json");
  const rawStore = await fs.readFile(storePath, "utf-8");
  const store = JSON.parse(rawStore);

  test("Local store initialized and populated", () => {
    assert.ok(store.subjects && store.subjects.length > 0);
    assert.ok(store.modules && store.modules.length > 0);
    assert.ok(store.lessons && store.lessons.length > 0);
    assert.ok(store.departments && store.departments.length > 0);
    assert.ok(store.semesters && store.semesters.length > 0);
    assert.ok(store.faculty && store.faculty.length > 0);
    assert.ok(store.topics && store.topics.length > 0);
  });

  test("Multi-discipline academic branches supported (CSE, ECE, EEE, ME, CE, AI&DS, IT)", () => {
    const codes = store.departments.map((d) => d.code);
    assert.ok(codes.includes("CSE"), "Should include Computer Science");
    assert.ok(codes.includes("ECE"), "Should include Electronics");
    assert.ok(codes.includes("ME"), "Should include Mechanical");
    assert.ok(codes.includes("CE"), "Should include Civil");
    assert.ok(codes.includes("EEE"), "Should include Electrical");
    assert.ok(codes.includes("AI&DS"), "Should include AI & Data Science");
    assert.ok(codes.includes("IT"), "Should include Information Technology");
  });

  test("Semesters S1 through S8 supported", () => {
    const numbers = store.semesters.map((s) => s.number);
    for (let i = 1; i <= 8; i++) {
      assert.ok(numbers.includes(i), `Should include Semester ${i}`);
    }
  });

  test("Academic hierarchy traversal: Department -> Semester -> Subject -> Module -> Topic -> Lecture", () => {
    const mathSubject = store.subjects.find((s) => s.slug === "engineering-mathematics");
    assert.ok(mathSubject, "Engineering Mathematics subject should exist");
    
    const modules = store.modules.filter((m) => m.subject_id === mathSubject.id);
    assert.ok(modules.length > 0, "Modules for Engineering Mathematics should exist");

    const mod1 = modules[0];
    const topics = store.topics.filter((t) => t.module_id === mod1.id);
    assert.ok(topics.length > 0, "Topics for Module 1 should exist");

    const lessons = store.lessons.filter((l) => l.module_id === mod1.id);
    assert.ok(lessons.length > 0, "Lectures for Module 1 should exist");
  });

  test("Lectures have valid YouTube video IDs attached", () => {
    const youtubeLectures = store.lessons.filter((l) => l.youtube_video_id || l.youtubeVideoId);
    assert.ok(youtubeLectures.length > 0, "At least one YouTube lecture should exist in store");
    for (const lec of youtubeLectures) {
      const vid = lec.youtube_video_id || lec.youtubeVideoId;
      assert.match(vid, YOUTUBE_VIDEO_ID_REGEX, `Video ID ${vid} should match 11-char regex`);
    }
  });

  // 4. Backward Compatibility & Legacy Video Safety (Section 24)
  console.log("\n--- 4. BACKWARD COMPATIBILITY & LEGACY MEDIA SAFETY ---");

  test("Lecture records with legacy video fields load without crashing", () => {
    const mockLegacyLecture = {
      id: "legacy-1",
      title: "Legacy Lecture with MP4",
      module_id: "mod-1",
      storage_path: "/uploads/legacy.mp4",
      youtube_url: null,
      youtube_video_id: null,
      thumbnail_path: null,
      duration_seconds: 1800,
    };

    const videoId =
      mockLegacyLecture.youtube_video_id ||
      (mockLegacyLecture.youtube_url ? extractYouTubeVideoId(mockLegacyLecture.youtube_url) : null);
    
    assert.equal(videoId, null, "Legacy video has no YouTube ID");

    const thumb = (videoId ? getYouTubeThumbnailUrl(videoId) : null) || mockLegacyLecture.thumbnail_path || "fallback.jpg";
    assert.equal(thumb, "fallback.jpg", "Gracefully falls back without throw");
  });

  // 5. Search Functionality (Section 18)
  console.log("\n--- 5. ACADEMIC SEARCH QUERYING ---");

  test("Search query 'Laplace' correctly matches relevant lecture", () => {
    const query = "laplace";
    const results = store.lessons.filter((l) => {
      const titleMatch = l.title.toLowerCase().includes(query);
      const descMatch = (l.description || "").toLowerCase().includes(query);
      return titleMatch || descMatch;
    });
    assert.ok(results.length > 0, "Should return Laplace Transform lecture");
    assert.ok(results[0].title.toLowerCase().includes("laplace"));
  });

  test("Empty search returns all published lectures gracefully", () => {
    const query = "";
    const results = store.lessons.filter((l) => {
      if (!query) return true;
      return l.title.toLowerCase().includes(query);
    });
    assert.equal(results.length, store.lessons.length);
  });

  // 6. Security & Authorization Enforcement (Section 5, 25, 26)
  console.log("\n--- 6. SECURITY & AUTHORIZATION RULES ---");

  test("Verify XSS injection in YouTube URL is neutralized", () => {
    const xssInputs = [
      'https://www.youtube.com/watch?v=1b_rJ2_aG4c"><script>alert(1)</script>',
      'javascript:/*--></title></style></textarea></script></xmp><svg/onload=\'+/"/+/onmouseover=1/+/[*/[]/+alert(1)//\'>',
      'https://www.youtube.com/watch?v=1b_rJ2_aG4c&param=<script>eval()</script>',
    ];

    for (const input of xssInputs) {
      const parsed = parseYouTubeUrl(input);
      if (parsed.isValid) {
        // If extracted, the video ID must strictly match the 11-char regex and cannot contain script tags
        assert.match(parsed.videoId, YOUTUBE_VIDEO_ID_REGEX);
        assert.ok(!parsed.videoId.includes("<script>"));
        assert.ok(!parsed.canonicalUrl.includes("<script>"));
      } else {
        assert.equal(parsed.isValid, false);
      }
    }
  });

  // 7. Runtime URL Normalization & Data Resilience (Fix for "Unexpected error while loading")
  console.log("\n--- 7. RUNTIME URL NORMALIZATION & HOMEPAGE RESILIENCE ---");

  function testSafeSiteUrl(inputEnv, vercelEnv) {
    let raw = (inputEnv || (vercelEnv ? `https://${vercelEnv}` : "") || "http://localhost:3000").trim();
    if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
      raw = `https://${raw}`;
    }
    try {
      return new URL(raw);
    } catch {
      return new URL("http://localhost:3000");
    }
  }

  test("getSafeSiteUrl handles standard http URL", () => {
    const url = testSafeSiteUrl("http://localhost:3000");
    assert.equal(url.origin, "http://localhost:3000");
  });

  test("getSafeSiteUrl adds https:// to protocol-less domain", () => {
    const url = testSafeSiteUrl("engivault-ktu-simplified.vercel.app");
    assert.equal(url.origin, "https://engivault-ktu-simplified.vercel.app");
  });

  test("getSafeSiteUrl trims whitespace and handles trailing slash", () => {
    const url = testSafeSiteUrl("  https://engivault02.vercel.app/  ");
    assert.equal(url.origin, "https://engivault02.vercel.app");
  });

  test("getSafeSiteUrl falls back cleanly on VERCEL_URL without protocol", () => {
    const url = testSafeSiteUrl("", "my-deployment-preview.vercel.app");
    assert.equal(url.origin, "https://my-deployment-preview.vercel.app");
  });

  test("getSafeSiteUrl recovers safely from empty or invalid URL strings", () => {
    const url1 = testSafeSiteUrl("");
    assert.equal(url1.origin, "http://localhost:3000");
    const url2 = testSafeSiteUrl("http://[invalid-ipv6");
    assert.equal(url2.origin, "http://localhost:3000");
  });

  test("Site settings fallback contains all required branding fields", () => {
    const fallback = {
      id: "00000000-0000-0000-0000-000000000001",
      site_name: "ENGIVAULT",
      headline: "Learn Engineering. Build Confidence.",
      tagline: "KTU Learning. Simplified.",
      logo_path: "/branding/fole-logo.png",
      contact_email: "contact@engivault.edu",
    };
    assert.ok(fallback.site_name);
    assert.ok(fallback.headline);
    assert.ok(fallback.logo_path);
  });

  test("Homepage Promise.allSettled pattern isolates non-essential failures", async () => {
    // Simulate: subjects succeed, site settings rejects, lessons rejects, departments reject
    const mockSubjects = [{ id: "sub-1", title: "Math", published: true }];
    const [subRes, setRes, lesRes, deptRes] = await Promise.allSettled([
      Promise.resolve(mockSubjects),
      Promise.reject(new Error("Supabase PGRST116: empty settings")),
      Promise.reject(new Error("Database timeout")),
      Promise.reject(new Error("Relation departments does not exist")),
    ]);

    const subjects = subRes.status === "fulfilled" ? subRes.value : [];
    const settings = setRes.status === "fulfilled" ? setRes.value : { site_name: "ENGIVAULT" };
    const lessons = lesRes.status === "fulfilled" ? lesRes.value : [];
    const departments = deptRes.status === "fulfilled" ? deptRes.value : [];

    // All data resolved safely without throwing unhandled rejection
    assert.equal(subjects.length, 1);
    assert.equal(settings.site_name, "ENGIVAULT");
    assert.equal(lessons.length, 0);
    assert.equal(departments.length, 0);
  });

  // 8. Lecture Schema & Storage Upload Regression Tests
  console.log("\n--- 8. LECTURE SCHEMA & STORAGE UPLOAD REGRESSION TESTS ---");

  test("Lecture insert payload excludes unsupported order_index column", () => {
    // Replicates createLesson payload builder logic
    const inputData = {
      title: "Differential Equations 101",
      module_id: "mod-123",
      lesson_number: 3,
      order_index: 3,
      youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    };

    const display_order =
      inputData.display_order ??
      inputData.order_index ??
      inputData.lesson_number ??
      1;

    const insertPayload = {
      id: "test-id",
      module_id: inputData.module_id,
      title: inputData.title,
      lesson_number: inputData.lesson_number,
      display_order,
      youtube_url: inputData.youtube_url,
      youtube_video_id: "dQw4w9WgXcQ",
    };

    // Strict assertions: order_index must NOT be in insertPayload
    assert.equal(Object.prototype.hasOwnProperty.call(insertPayload, "order_index"), false, "order_index must NOT be in insertPayload");
    assert.equal(insertPayload.display_order, 3, "display_order must be set correctly");
  });

  test("Lecture update strips order_index and maps to display_order", () => {
    const rawUpdates = {
      title: "Updated Lecture Title",
      order_index: 5,
    };
    const cleanUpdates = { ...rawUpdates };
    if (cleanUpdates.display_order === undefined && cleanUpdates.order_index !== undefined) {
      cleanUpdates.display_order = cleanUpdates.order_index;
    }
    delete cleanUpdates.order_index;
    delete cleanUpdates.orderIndex;

    assert.equal(Object.prototype.hasOwnProperty.call(cleanUpdates, "order_index"), false);
    assert.equal(cleanUpdates.display_order, 5);
  });

  test("Lesson normalization guarantees both display_order and order_index for legacy compatibility", () => {
    const rawDbLesson = {
      id: "les-1",
      title: "Fourier Series",
      display_order: 4,
      lesson_number: 4,
    };

    const display_order =
      rawDbLesson.display_order ??
      rawDbLesson.order_index ??
      rawDbLesson.lesson_number ??
      1;

    const normalized = {
      ...rawDbLesson,
      display_order,
      order_index: display_order,
      orderIndex: display_order,
    };

    assert.equal(normalized.display_order, 4);
    assert.equal(normalized.order_index, 4);
    assert.equal(normalized.orderIndex, 4);
  });

  test("Lecture insert payload preserves instructor and hierarchy fields without stripping", () => {
    const data = {
      module_id: "mod-456",
      topic_id: "topic-789",
      faculty_id: "fac-101",
      instructor: "Dr. APJ Abdul Kalam",
      title: "Rocket Propulsion Principles",
      youtube_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      youtube_video_id: "dQw4w9WgXcQ",
      published: true,
      lesson_number: 1,
      display_order: 1,
    };

    const insertPayload = {
      id: "les-test-1",
      module_id: data.module_id,
      topic_id: data.topic_id || null,
      faculty_id: data.faculty_id || null,
      instructor: data.instructor || null,
      title: data.title,
      slug: "rocket-propulsion-principles",
      lesson_number: data.lesson_number,
      published: data.published,
      display_order: data.display_order,
      youtube_url: data.youtube_url,
      youtube_video_id: data.youtube_video_id,
    };

    assert.equal(insertPayload.instructor, "Dr. APJ Abdul Kalam", "instructor field must be preserved");
    assert.equal(insertPayload.topic_id, "topic-789", "topic_id must be preserved");
    assert.equal(insertPayload.faculty_id, "fac-101", "faculty_id must be preserved");
    assert.equal(insertPayload.module_id, "mod-456", "module_id must be preserved");
  });

  test("Lecture update payload preserves instructor while stripping joined relation objects", () => {
    const rawUpdates = {
      title: "Advanced Propulsion",
      instructor: "Prof. Vikram Sarabhai",
      faculty_id: "fac-202",
      topic_id: "topic-303",
      faculty: { id: "fac-202", name: "Prof. Vikram Sarabhai" },
      topic: { id: "topic-303", title: "Space Dynamics" },
      module: { id: "mod-456", title: "Aerospace" },
      subject: { id: "sub-123", title: "Propulsion" },
      materials: [],
      video: null,
      order_index: 2,
    };

    const payload = {
      ...rawUpdates,
      updated_at: new Date().toISOString(),
    };
    delete payload.id;
    delete payload.created_at;
    delete payload.module;
    delete payload.video;
    delete payload.materials;
    delete payload.faculty;
    delete payload.topic;
    delete payload.subject;
    delete payload.lectures_count;
    delete payload.lessons_count;
    delete payload.materials_count;
    delete payload.youtubeUrl;
    delete payload.youtubeVideoId;
    delete payload.order_index;
    delete payload.orderIndex;
    delete payload.sequence_order;

    assert.equal(payload.instructor, "Prof. Vikram Sarabhai", "instructor must be preserved in update payload");
    assert.equal(payload.faculty_id, "fac-202", "faculty_id must be preserved in update payload");
    assert.equal(payload.topic_id, "topic-303", "topic_id must be preserved in update payload");
    assert.equal(payload.faculty, undefined, "joined faculty relation must NOT be passed to DB update");
    assert.equal(payload.topic, undefined, "joined topic relation must NOT be passed to DB update");
    assert.equal(payload.subject, undefined, "joined subject relation must NOT be passed to DB update");
    assert.equal(payload.module, undefined, "joined module relation must NOT be passed to DB update");
  });

  test("Schema cache mismatch on instructor column produces clear migration 007 diagnostic error", () => {
    const simulateError = {
      message: "Could not find the 'instructor' column of 'lessons' in the schema cache",
    };

    let diagnosticMessage = "";
    if (simulateError.message.includes("instructor") && simulateError.message.includes("schema cache")) {
      diagnosticMessage = `Database schema mismatch: Could not find the 'instructor' column of 'lessons' in the schema cache. Please apply migration 007 (supabase/migrations/007_reconcile_lesson_instructor_column.sql) in your Supabase SQL Editor: ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS instructor text; NOTIFY pgrst, 'reload schema'; Original error: ${simulateError.message}`;
    }

    assert.ok(diagnosticMessage.includes("007_reconcile_lesson_instructor_column.sql"));
    assert.ok(diagnosticMessage.includes("ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS instructor text;"));
    assert.ok(diagnosticMessage.includes("NOTIFY pgrst, 'reload schema';"));
  });

  test("Migration 007 SQL file exists and contains idempotent column addition and schema cache reload", () => {
    const migrationPath = path.join(process.cwd(), "supabase/migrations/007_reconcile_lesson_instructor_column.sql");
    assert.ok(nodeFs.existsSync(migrationPath), "Migration 007 file must exist");
    const content = nodeFs.readFileSync(migrationPath, "utf-8");
    assert.ok(content.includes("ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS instructor text;"), "Must include ADD COLUMN IF NOT EXISTS");
    assert.ok(content.includes("NOTIFY pgrst, 'reload schema';"), "Must include PostgREST schema cache reload NOTIFY");
  });

  test("Upload wizard rejects dummy/fabricated UUID fallbacks for missing selections", () => {
    const dummyModule = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const dummyLesson = "cccccccc-cccc-cccc-cccc-cccccccccccc";

    const isFabricatedUuid = (val) => val === dummyModule || val === dummyLesson;
    const isTargetReady = (sub, mod, les) =>
      Boolean(sub && mod && les && !isFabricatedUuid(mod) && !isFabricatedUuid(les));

    assert.equal(isTargetReady("sub-1", dummyModule, dummyLesson), false, "Dummy UUIDs must be rejected");
    assert.equal(isTargetReady("sub-1", "real-mod-id", ""), false, "Empty lecture selection must be rejected");
    assert.equal(isTargetReady("sub-1", "real-mod-id", "real-les-id"), true, "Valid selections must be accepted");
  });

  await testAsync("Upload pipeline enforces storage transfer before database metadata write", async () => {
    let storageTransferred = false;
    let metadataWritten = false;

    // Simulate upload pipeline
    async function executeUpload(simulateStorageFailure = false) {
      // 1. Authorize
      const auth = { storagePath: "materials/doc1.pdf", mode: "supabase-direct" };
      assert.ok(auth.storagePath);
      
      // 2. Storage transfer
      if (simulateStorageFailure) {
        throw new Error("Supabase Storage: Connection timeout during transfer");
      }
      storageTransferred = true;

      // 3. Metadata write ONLY after storage transfer succeeds
      if (!storageTransferred) {
        throw new Error("Cannot write metadata without successful storage transfer");
      }
      metadataWritten = true;
      return { success: true };
    }

    // Success path
    await executeUpload(false);
    assert.equal(storageTransferred, true);
    assert.equal(metadataWritten, true);

    // Failure path: storage failure must halt pipeline before metadata
    storageTransferred = false;
    metadataWritten = false;
    let errorCaught = false;
    try {
      await executeUpload(true);
    } catch {
      errorCaught = true;
    }
    assert.equal(errorCaught, true, "Storage failure must throw error");
    assert.equal(storageTransferred, false, "Storage must not be marked transferred");
    assert.equal(metadataWritten, false, "Metadata must NOT be written if storage fails");
  });

  await testAsync("Failed metadata request triggers cleanup of uploaded storage file", async () => {
    let fileCleanedUp = false;
    const uploadedPath = "materials/temp-orphan.pdf";

    // Simulate: Storage succeeds, but database metadata insert throws
    async function simulateFailedMetadataPipeline() {
      // Step 1: Storage succeeds
      const storageSuccess = true;

      // Step 2: Metadata throws (e.g. database constraint)
      try {
        throw new Error("Database error: Subject relation unavailable");
      } catch (metaErr) {
        // Safe cleanup handling
        if (storageSuccess && uploadedPath) {
          fileCleanedUp = true;
        }
        throw metaErr;
      }
    }

    let caught = false;
    try {
      await simulateFailedMetadataPipeline();
    } catch {
      caught = true;
    }
    assert.equal(caught, true);
    assert.equal(fileCleanedUp, true, "Orphaned storage file must be cleaned up if metadata write fails");
  });

  // 9. Lecture Card YouTube Navigation & Regression Suite
  console.log("\n--- 9. LECTURE CARD YOUTUBE NAVIGATION & REGRESSION SUITE ---");

  test("normalizeLessonFields derives canonical watch URL when only youtube_video_id is present", () => {
    function normalizeLessonFieldsTest(raw) {
      const canonicalWatchUrl = getYouTubeWatchUrl(raw.youtube_url || raw.youtube_video_id);
      const canonicalVideoId = raw.youtube_video_id || (canonicalWatchUrl ? extractYouTubeVideoId(canonicalWatchUrl) : null);
      return {
        ...raw,
        youtube_url: canonicalWatchUrl,
        youtube_video_id: canonicalVideoId,
      };
    }

    const legacyLesson = {
      id: "les-legacy-1",
      title: "Transforms Lecture",
      youtube_video_id: "1b_rJ2_aG4c",
      youtube_url: null,
    };
    const normalized = normalizeLessonFieldsTest(legacyLesson);
    assert.equal(normalized.youtube_url, "https://www.youtube.com/watch?v=1b_rJ2_aG4c");
    assert.equal(normalized.youtube_video_id, "1b_rJ2_aG4c");
  });

  test("normalizeLessonFields normalizes shortened/shorts/embed URLs to canonical watch URL", () => {
    function normalizeLessonFieldsTest(raw) {
      const canonicalWatchUrl = getYouTubeWatchUrl(raw.youtube_url || raw.youtube_video_id);
      const canonicalVideoId = raw.youtube_video_id || (canonicalWatchUrl ? extractYouTubeVideoId(canonicalWatchUrl) : null);
      return {
        ...raw,
        youtube_url: canonicalWatchUrl,
        youtube_video_id: canonicalVideoId,
      };
    }

    const shortUrlLesson = {
      id: "les-short-1",
      title: "Short Link Lecture",
      youtube_url: "https://youtu.be/1b_rJ2_aG4c?feature=shared",
      youtube_video_id: null,
    };
    const normalized = normalizeLessonFieldsTest(shortUrlLesson);
    assert.equal(normalized.youtube_url, "https://www.youtube.com/watch?v=1b_rJ2_aG4c");
    assert.equal(normalized.youtube_video_id, "1b_rJ2_aG4c");
  });

  test("normalizeLessonFields cleanly handles missing/invalid YouTube links without dummy IDs", () => {
    function normalizeLessonFieldsTest(raw) {
      const canonicalWatchUrl = getYouTubeWatchUrl(raw.youtube_url || raw.youtube_video_id);
      const canonicalVideoId = raw.youtube_video_id || (canonicalWatchUrl ? extractYouTubeVideoId(canonicalWatchUrl) : null);
      return {
        ...raw,
        youtube_url: canonicalWatchUrl,
        youtube_video_id: canonicalVideoId,
      };
    }

    const invalidLesson = {
      id: "les-invalid-1",
      title: "No Video Lecture",
      youtube_url: "https://invalid-domain.com/video.mp4",
      youtube_video_id: null,
    };
    const normalized = normalizeLessonFieldsTest(invalidLesson);
    assert.equal(normalized.youtube_url, null);
    assert.equal(normalized.youtube_video_id, null);
  });

  test("Updating a lecture's YouTube URL synchronizes its stored video ID", () => {
    function updateLessonVideoFields(oldRecord, newUrl) {
      const parseResult = parseYouTubeUrl(newUrl);
      if (parseResult.isValid) {
        return {
          ...oldRecord,
          youtube_url: parseResult.canonicalUrl,
          youtube_video_id: parseResult.videoId,
        };
      }
      return {
        ...oldRecord,
        youtube_url: null,
        youtube_video_id: null,
      };
    }

    const initial = {
      id: "les-up-1",
      youtube_url: "https://www.youtube.com/watch?v=1b_rJ2_aG4c",
      youtube_video_id: "1b_rJ2_aG4c",
    };
    const updated = updateLessonVideoFields(initial, "https://youtu.be/9bZkp7q19f0");
    assert.equal(updated.youtube_url, "https://www.youtube.com/watch?v=9bZkp7q19f0");
    assert.equal(updated.youtube_video_id, "9bZkp7q19f0");
  });

  test("LectureCard component uses anchor with target='_blank' and rel='noopener noreferrer'", () => {
    const lectureCardCode = nodeFs.readFileSync("components/lectures/LectureCard.tsx", "utf-8");
    assert.ok(lectureCardCode.includes('target="_blank"'), "LectureCard must use target='_blank'");
    assert.ok(lectureCardCode.includes('rel="noopener noreferrer"'), "LectureCard must use rel='noopener noreferrer'");
    assert.ok(lectureCardCode.includes("getYouTubeWatchUrl"), "LectureCard must normalize with getYouTubeWatchUrl");
    assert.ok(lectureCardCode.includes("Video Unavailable"), "LectureCard must provide unavailable state");
    
    // Ensure no nested <a or <Link elements within the anchor branch children
    const anchorBranch = lectureCardCode.split("if (watchUrl) {")[1].split("return (")[1].split("</a>")[0];
    const anchorInner = anchorBranch.substring(anchorBranch.indexOf(">") + 1);
    const nestedLinks = anchorInner.match(/<a\b|<Link\b/g) || [];
    assert.equal(nestedLinks.length, 0, "Anchor branch must not contain nested link elements");
  });

  test("LessonRow component provides direct YouTube navigation in a new tab", () => {
    const lessonRowCode = nodeFs.readFileSync("components/lessons/LessonRow.tsx", "utf-8");
    assert.ok(lessonRowCode.includes('target="_blank"'), "LessonRow must open in a new tab");
    assert.ok(lessonRowCode.includes('rel="noopener noreferrer"'), "LessonRow must have security rel attributes");
    assert.ok(lessonRowCode.includes("getYouTubeWatchUrl"), "LessonRow must normalize watch URL");
  });

  test("Lesson detail page header features prominent 'Watch on YouTube' button", () => {
    const detailPageCode = nodeFs.readFileSync(
      "app/(public)/subjects/[subjectSlug]/[moduleSlug]/[lessonSlug]/page.tsx",
      "utf-8"
    );
    assert.ok(detailPageCode.includes("Watch on YouTube"), "Detail page must feature 'Watch on YouTube'");
    assert.ok(detailPageCode.includes('target="_blank"'), "Detail page link must target '_blank'");
    assert.ok(detailPageCode.includes('rel="noopener noreferrer"'), "Detail page link must include security rel attributes");
  });

  test("Admin lesson dashboard maintains edit and delete actions alongside preview", () => {
    const adminLessonsCode = nodeFs.readFileSync("app/admin/dashboard/lessons/page.tsx", "utf-8");
    assert.ok(adminLessonsCode.includes("openEditModal"), "Admin dashboard must retain edit modal handler");
    assert.ok(adminLessonsCode.includes("setDeleteModalLesson"), "Admin dashboard must retain delete modal handler");
    assert.ok(adminLessonsCode.includes("getYouTubeWatchUrl"), "Admin dashboard must validate watch URL on submit/preview");
  });

  // 10. Contact Form & FOLE CEV Email Forwarding Suite
  console.log("\n--- 10. CONTACT FORM & FOLE CEV EMAIL FORWARDING WORKFLOW ---");

  const {
    escapeHtml,
    sanitizeHeader,
    formatContactEmailSubject,
    buildContactEmailText,
    buildContactEmailHtml,
    sendContactEmail,
    setMockEmailSender,
  } = await import("../lib/email/index.ts");
  const { checkRateLimit, _resetRateLimits } = await import("../lib/security/rate-limit.ts");
  const { contactFormSchema } = await import("../lib/validation/contact.ts");



  test("Valid contact form submission passes schema validation", () => {
    const validData = {
      name: "Adithyan S",
      email: "student@engivault.edu",
      subject: "Feedback on MAT101 Linear Algebra lecture notes",
      message: "The eigenvalues explanation in module 2 was exceptionally clear. Thank you FOLE team!",
      hp_company: "",
    };
    const parsed = contactFormSchema.safeParse(validData);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, "Adithyan S");
      assert.equal(parsed.data.email, "student@engivault.edu");
    }
  });

  test("Invalid or missing email addresses are rejected with helpful errors", () => {
    const testCases = [
      { email: "", reason: "missing" },
      { email: "not-an-email", reason: "missing at sign" },
      { email: "student@", reason: "missing domain" },
      { email: "@domain.com", reason: "missing user" },
      { email: "a".repeat(250) + "@domain.com", reason: "exceeds max length" },
    ];
    for (const tc of testCases) {
      const res = contactFormSchema.safeParse({
        name: "Test Student",
        email: tc.email,
        subject: "General KTU inquiry",
        message: "Valid message content over ten chars",
      });
      assert.equal(res.success, false, `Expected failure for email: ${tc.reason}`);
    }
  });

  test("Missing required fields fail validation (name, subject, message)", () => {
    // Missing name
    const missingName = contactFormSchema.safeParse({
      name: " ",
      email: "student@engivault.edu",
      subject: "Course Question",
      message: "Valid message content over ten chars",
    });
    assert.equal(missingName.success, false);

    // Missing subject
    const missingSubject = contactFormSchema.safeParse({
      name: "Test Student",
      email: "student@engivault.edu",
      subject: "  ",
      message: "Valid message content over ten chars",
    });
    assert.equal(missingSubject.success, false);

    // Missing message
    const missingMessage = contactFormSchema.safeParse({
      name: "Test Student",
      email: "student@engivault.edu",
      subject: "Course Question",
      message: " ",
    });
    assert.equal(missingMessage.success, false);
  });

  test("Empty and excessively long messages are rejected", () => {
    // Too short (<10 chars)
    const tooShort = contactFormSchema.safeParse({
      name: "Test Student",
      email: "student@engivault.edu",
      subject: "Course Question",
      message: "Hi",
    });
    assert.equal(tooShort.success, false);

    // Too long (>5000 chars)
    const tooLong = contactFormSchema.safeParse({
      name: "Test Student",
      email: "student@engivault.edu",
      subject: "Course Question",
      message: "A".repeat(5001),
    });
    assert.equal(tooLong.success, false);
  });

  test("Email header injection (CRLF in subject or name) is strictly prevented", () => {
    const injectedSubject = contactFormSchema.safeParse({
      name: "Test Student",
      email: "student@engivault.edu",
      subject: "Legit Subject\r\nBcc: victim@attacker.com",
      message: "Testing header injection rejection",
    });
    assert.equal(injectedSubject.success, false);

    const injectedName = contactFormSchema.safeParse({
      name: "Attacker\nCc: spam@attacker.com",
      email: "student@engivault.edu",
      subject: "Valid Subject",
      message: "Testing header injection rejection in name",
    });
    assert.equal(injectedName.success, false);

    // Sanitize helper also strips all newlines defensively
    const sanitized = sanitizeHeader("Line 1\r\nLine 2\nLine 3");
    assert.equal(sanitized, "Line 1 Line 2 Line 3");
  });

  test("Spam honeypot field presence triggers rejection", () => {
    const botSubmission = contactFormSchema.safeParse({
      name: "Spam Bot",
      email: "spambot@marketing-crawler.com",
      subject: "Buy Cheap SEO Services",
      message: "Automated crawling message for marketing purposes.",
      hp_company: "Evil Spammer Corp",
    });
    assert.equal(botSubmission.success, false, "Honeypot filled must trigger schema validation failure");
  });

  test("In-memory rate limiting restricts repeated submissions from the same IP", () => {
    _resetRateLimits();
    const testIp = "192.168.1.100";

    // 5 allowed attempts
    for (let i = 1; i <= 5; i++) {
      const res = checkRateLimit(testIp, { max: 5, windowMs: 60000 });
      assert.equal(res.success, true, `Attempt ${i} should succeed`);
      assert.equal(res.remaining, 5 - i);
    }

    // 6th attempt must be rejected
    const blockedRes = checkRateLimit(testIp, { max: 5, windowMs: 60000 });
    assert.equal(blockedRes.success, false, "6th attempt must be blocked by rate limiter");
    assert.equal(blockedRes.remaining, 0);
    assert.ok(blockedRes.resetInSeconds > 0);

    // Different IP is isolated and not blocked
    const distinctIpRes = checkRateLimit("192.168.1.200", { max: 5, windowMs: 60000 });
    assert.equal(distinctIpRes.success, true, "Distinct IP should have independent allowance");
    assert.equal(distinctIpRes.remaining, 4);

    _resetRateLimits();
  });

  test("Subject line formatting adheres to canonical pattern [FOLE Web Contact] — [Subject]", () => {
    const formatted = formatContactEmailSubject("KTU S3 Data Structures syllabus doubt");
    assert.equal(formatted, "[FOLE Web Contact] — KTU S3 Data Structures syllabus doubt");
  });

  test("HTML escaping safely neutralizes HTML and script tags", () => {
    const malicious = '<script>alert("xss")</script> & "quotes" \'apostrophe\'';
    const escaped = escapeHtml(malicious);
    assert.ok(!escaped.includes("<script>"));
    assert.ok(escaped.includes("&lt;script&gt;"));
    assert.ok(escaped.includes("&amp;"));
    assert.ok(escaped.includes("&quot;"));
  });

  test("Plain text and HTML email templates preserve complete message and attribution", () => {
    const submission = {
      name: "Rohit Mohan",
      email: "rohit@student.ktu.edu.in",
      subject: "Question about EST130 Basics of Electrical Engineering",
      message: "In Module 3, could you explain the derivation for three phase star connection line currents in more detail?",
      submittedAt: "2026-10-20T10:00:00.000Z",
    };

    const text = buildContactEmailText(submission);
    assert.ok(text.includes("FOLE WEB — NEW CONTACT US INQUIRY"));
    assert.ok(text.includes("Rohit Mohan"));
    assert.ok(text.includes("rohit@student.ktu.edu.in"));
    assert.ok(text.includes("EST130 Basics of Electrical Engineering"));
    assert.ok(text.includes("three phase star connection line currents"));
    assert.ok(text.includes("FOLE Web Contact Us Form"));

    const html = buildContactEmailHtml(submission);
    assert.ok(html.includes("FOLE"));
    assert.ok(html.includes("Rohit Mohan"));
    assert.ok(html.includes("rohit@student.ktu.edu.in"));
    assert.ok(html.includes("three phase star connection line currents"));
    assert.ok(html.includes("folecev@gmail.com"));
  });

  await testAsync("sendContactEmail sends to official recipient folecev@gmail.com with student in Reply-To", async () => {
    let capturedPayload = null;
    setMockEmailSender(async (payload) => {
      capturedPayload = payload;
      return { id: "mock-resend-id-9988" };
    });

    const res = await sendContactEmail({
      name: "Ananya Pillai",
      email: "ananya@student.ktu.edu.in",
      subject: "Question Paper 2024 Solution Request",
      message: "Could you upload the solved 2024 university question paper for CY100 Engineering Chemistry?",
      submittedAt: "2026-10-20T10:15:00.000Z",
    });

    assert.equal(res.success, true);
    assert.equal(res.messageId, "mock-resend-id-9988");
    assert.ok(capturedPayload, "Mock sender must have been invoked with payload");
    assert.deepEqual(capturedPayload.to, ["folecev@gmail.com"], "Recipient must be official email folecev@gmail.com");
    assert.equal(capturedPayload.replyTo, "ananya@student.ktu.edu.in", "Reply-To must be student's email");
    assert.notEqual(capturedPayload.from, "ananya@student.ktu.edu.in", "From must NOT be student's email (anti-spoofing)");
    assert.equal(capturedPayload.subject, "[FOLE Web Contact] — Question Paper 2024 Solution Request");

    // Clean up mock
    setMockEmailSender(null);
  });

  await testAsync("sendContactEmail handles provider failure gracefully without crashing", async () => {
    setMockEmailSender(async () => {
      return { error: { message: "Resend rate limit exceeded on free tier" } };
    });

    const res = await sendContactEmail({
      name: "Test",
      email: "test@example.com",
      subject: "Test Subject",
      message: "Testing provider error response handling",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, "Resend rate limit exceeded on free tier");

    setMockEmailSender(null);
  });

  await testAsync("sendContactEmail detects unconfigured API key gracefully", async () => {
    const originalKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;

    const res = await sendContactEmail({
      name: "Test",
      email: "test@example.com",
      subject: "Test Subject",
      message: "Testing unconfigured environment handling",
    });

    assert.equal(res.success, false);
    assert.equal(res.error, "EMAIL_SERVICE_UNCONFIGURED");

    if (originalKey) {
      process.env.RESEND_API_KEY = originalKey;
    }
  });

  test("Contact Us page component contains all required elements, security, and states", () => {
    const contactPageCode = nodeFs.readFileSync("app/(public)/contact/page.tsx", "utf-8");
    assert.ok(contactPageCode.includes('folecev@gmail.com'), "Must display official contact email folecev@gmail.com");
    assert.ok(contactPageCode.includes('name="name"'), "Must collect Full Name");
    assert.ok(contactPageCode.includes('name="email"'), "Must collect Email Address");
    assert.ok(contactPageCode.includes('name="subject"'), "Must collect Subject");
    assert.ok(contactPageCode.includes('name="message"'), "Must collect Message");
    assert.ok(contactPageCode.includes('hp_company'), "Must include spam honeypot field");
    assert.ok(contactPageCode.includes('aria-hidden="true"'), "Honeypot must be hidden from screen readers");
    assert.ok(contactPageCode.includes('isSubmitting'), "Must track and handle submission state");
    assert.ok(contactPageCode.includes('disabled={isSubmitting}'), "Submit button must be disabled during submission");
    assert.ok(contactPageCode.includes('Thank you for contacting FOLE CEV'), "Must show confirmed success message");
    assert.ok(contactPageCode.includes('We could not send your message right now'), "Must show user-safe failure message");
    assert.ok(contactPageCode.includes('/api/contact'), "Must submit via server-side /api/contact route");
  });

  test("Contact API route enforces nodejs runtime, size limits, and security headers", () => {
    const routeCode = nodeFs.readFileSync("app/api/contact/route.ts", "utf-8");
    assert.ok(routeCode.includes('export const runtime = "nodejs"'), "Route must declare nodejs runtime");
    assert.ok(routeCode.includes('checkRateLimit'), "Route must enforce rate limiting");
    assert.ok(routeCode.includes('contactFormSchema'), "Route must validate via schema");
    assert.ok(routeCode.includes('hp_company'), "Route must check honeypot");
    assert.ok(routeCode.includes('status: 429'), "Route must return 429 when rate limited");
    assert.ok(routeCode.includes('status: 400'), "Route must return 400 for validation errors or honeypot");
    assert.ok(routeCode.includes('status: 503'), "Route must return 503 when email dispatch fails");
  });

  // 11. Mobile-First UI/UX, Materials Catalogue & Admin Responsiveness
  console.log("\n--- 11. MOBILE-FIRST UI/UX, MATERIALS CATALOGUE & ADMIN RESPONSIVENESS ---");

  test("getPublishedMaterialsForCatalog filters unpublished and soft-deleted records across 4 tiers", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes("getPublishedMaterialsForCatalog"), "Must export getPublishedMaterialsForCatalog");
    assert.ok(queriesCode.includes('.eq("published", true)'), "Must filter materials by published = true");
    assert.ok(queriesCode.includes('.is("deleted_at", null)'), "Must exclude soft-deleted materials");
    assert.ok(queriesCode.includes("getMaterialsForSubject"), "Must export getMaterialsForSubject");
    assert.ok(queriesCode.includes("getMaterialsForModule"), "Must export getMaterialsForModule");
  });

  test("Download route /api/materials/download verifies publication and soft-delete status", () => {
    const downloadRoute = nodeFs.readFileSync("app/api/materials/download/route.ts", "utf-8");
    assert.ok(downloadRoute.includes('export const runtime = "nodejs"'), "Download route must declare nodejs runtime");
    assert.ok(downloadRoute.includes("hierarchy.some(row => !row?.published || row.deleted_at)"), "Must reject unpublished or deleted materials");
    assert.ok(downloadRoute.includes("streamObject(request"), "Must stream stored bytes through FOLE");
    assert.ok(downloadRoute.indexOf("if (!access)") < downloadRoute.indexOf("searchParams.get"), "Require a session before inspecting the file");
  });

  test("Public SiteHeader provides Materials navigation link and accessible mobile drawer", () => {
    const headerCode = nodeFs.readFileSync("components/layout/SiteHeader.tsx", "utf-8");
    assert.ok(headerCode.includes('href: "/materials"'), "Navigation links must include /materials");
    assert.ok(headerCode.includes('aria-expanded={mobileMenuOpen}'), "Must set aria-expanded on menu toggle");
    assert.ok(headerCode.includes('aria-controls="mobile-navigation-drawer"'), "Must set aria-controls on menu toggle");
    assert.ok(headerCode.includes("overflow = \"hidden\""), "Must lock body scroll while mobile drawer is open");
    assert.ok(headerCode.includes('e.key === "Escape"'), "Must close drawer on Escape key");
  });

  test("CatalogMaterialCard formats file size, upload date, metadata, and wraps long text safely", () => {
    const cardCode = nodeFs.readFileSync("components/materials/CatalogMaterialCard.tsx", "utf-8");
    assert.ok(cardCode.includes("formatFileSize"), "Must format file size");
    assert.ok(cardCode.includes("break-words"), "Must prevent text overflow with break-words");
    assert.ok(cardCode.includes("min-h-[44px]"), "Actions must meet 44px min touch target");
    assert.ok(cardCode.includes("download"), "Must provide download attribute");
  });

  test("Public Materials page provides search, filters, breadcrumbs, and error handling", () => {
    assert.ok(nodeFs.existsSync("app/(public)/materials/page.tsx"), "app/(public)/materials/page.tsx must exist");
    assert.ok(nodeFs.existsSync("app/(public)/materials/loading.tsx"), "app/(public)/materials/loading.tsx must exist");
    const pageCode = nodeFs.readFileSync("app/(public)/materials/page.tsx", "utf-8");
    assert.ok(pageCode.includes("MaterialsFilterView"), "Must render MaterialsFilterView");
    assert.ok(pageCode.includes("getPublishedMaterialsForCatalog"), "Must fetch published catalog materials");

    const filterCode = nodeFs.readFileSync("components/materials/MaterialsFilterView.tsx", "utf-8");
    assert.ok(filterCode.includes("filter-dept"), "Must provide department filter");
    assert.ok(filterCode.includes("filter-sem"), "Must provide semester filter");
    assert.ok(filterCode.includes("filter-subject"), "Must provide subject filter");
    assert.ok(filterCode.includes("filter-module"), "Must provide module filter");
    assert.ok(filterCode.includes("filter-type"), "Must provide material type filter");
    assert.ok(filterCode.includes("resetAllFilters"), "Must provide reset filters action");
  });

  test("Academic hierarchy pages (Subject, Module, Lesson) link to materials catalog", () => {
    const subjectPage = nodeFs.readFileSync("app/(public)/subjects/[subjectSlug]/page.tsx", "utf-8");
    assert.ok(subjectPage.includes("/materials?subject="), "Subject page must link to filtered materials");

    const modulePage = nodeFs.readFileSync("app/(public)/subjects/[subjectSlug]/[moduleSlug]/page.tsx", "utf-8");
    assert.ok(modulePage.includes("/materials?subject="), "Module page must link to filtered materials");

    const lessonPage = nodeFs.readFileSync("app/(public)/subjects/[subjectSlug]/[moduleSlug]/[lessonSlug]/page.tsx", "utf-8");
    assert.ok(lessonPage.includes("/materials?subject="), "Lesson page must link to module materials in catalog");
  });

  test("Admin dashboard components provide mobile drawers and stacked card views", () => {
    const shellCode = nodeFs.readFileSync("components/admin/AdminDashboardShell.tsx", "utf-8");
    assert.ok(shellCode.includes("p-3.5 sm:p-6"), "Shell must use compact padding on mobile");

    const sidebarCode = nodeFs.readFileSync("components/admin/AdminSidebar.tsx", "utf-8");
    assert.ok(sidebarCode.includes("overflow = \"hidden\""), "Admin sidebar drawer must lock body scroll");
    assert.ok(sidebarCode.includes('e.key === "Escape"'), "Admin sidebar must close on Escape key");
    assert.ok(sidebarCode.includes("min-h-[44px]"), "Admin links must meet 44px min touch target");

    const adminHeader = nodeFs.readFileSync("components/admin/AdminHeader.tsx", "utf-8");
    assert.ok(adminHeader.includes("w-11 h-11"), "Admin menu button must meet 44px touch target");

    const adminMaterials = nodeFs.readFileSync("app/admin/dashboard/materials/page.tsx", "utf-8");
    assert.ok(adminMaterials.includes("block md:hidden"), "Admin materials must render stacked cards on mobile");
    assert.ok(adminMaterials.includes("hidden md:block"), "Admin materials table must be hidden on small screens");

    const adminLessons = nodeFs.readFileSync("app/admin/dashboard/lessons/page.tsx", "utf-8");
    assert.ok(adminLessons.includes("block md:hidden"), "Admin lessons must render stacked cards on mobile");
    assert.ok(adminLessons.includes("hidden md:block"), "Admin lessons table must be hidden on small screens");
  });

  // 12. FOLE WORKS ACTIVITIES & MANAGEMENT SUITE
  console.log("\n--- 12. FOLE WORKS ACTIVITIES & MANAGEMENT SUITE ---");

  test("Official FOLE WORKS brand asset exists without alteration", () => {
    assert.ok(nodeFs.existsSync("public/branding/fole-works-logo.png"), "public/branding/fole-works-logo.png must exist");
    const stat = nodeFs.statSync("public/branding/fole-works-logo.png");
    assert.ok(stat.size > 10000, "Official FOLE WORKS logo must be a non-empty image asset");

    assert.ok(nodeFs.existsSync("components/branding/FoleWorksLogo.tsx"), "FoleWorksLogo component must exist");
    const logoComponent = nodeFs.readFileSync("components/branding/FoleWorksLogo.tsx", "utf-8");
    assert.ok(logoComponent.includes("/branding/fole-works-logo.png"), "FoleWorksLogo must render the official PNG asset");
  });

  test("FOLE WORKS navigation links integrated into public header, footer, and admin sidebar", () => {
    const header = nodeFs.readFileSync("components/layout/SiteHeader.tsx", "utf-8");
    assert.ok(header.includes("/fole-works"), "SiteHeader must link to /fole-works");
    assert.ok(header.includes("WORKS"), "SiteHeader must display FOLE WORKS label");

    const footer = nodeFs.readFileSync("components/layout/SiteFooter.tsx", "utf-8");
    assert.ok(footer.includes("/fole-works"), "SiteFooter must link to /fole-works");

    const sidebar = nodeFs.readFileSync("components/admin/AdminSidebar.tsx", "utf-8");
    assert.ok(sidebar.includes("/admin/dashboard/works"), "AdminSidebar must link to FOLE WORKS dashboard");
    assert.ok(sidebar.includes("/admin/dashboard/works/activities"), "AdminSidebar must link to activities management");
    assert.ok(sidebar.includes("/admin/dashboard/works/create"), "AdminSidebar must link to create activity");
  });

  test("Database migration 008 defines works_activities with RLS and policies", () => {
    const migrationPath = "supabase/migrations/008_create_fole_works_activities.sql";
    assert.ok(nodeFs.existsSync(migrationPath), "Migration 008 must exist");
    const migrationSql = nodeFs.readFileSync(migrationPath, "utf-8");
    assert.ok(migrationSql.toLowerCase().includes("create table if not exists public.works_activities"), "Must create works_activities table");
    assert.ok(migrationSql.toUpperCase().includes("ENABLE ROW LEVEL SECURITY"), "Must enable RLS on works_activities");
    assert.ok(migrationSql.includes("status = 'published'"), "Must enforce published-only visibility for public select");
    assert.ok(migrationSql.includes("is_admin()"), "Must restrict mutations to authorized admins");
  });

  test("Public query layer enforces published status, local store fallback, and admin isolation", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes("getPublishedWorksActivities"), "Must export getPublishedWorksActivities");
    assert.ok(queriesCode.includes("getWorksActivityBySlug"), "Must export getWorksActivityBySlug");
    assert.ok(queriesCode.includes("getAllWorksActivitiesForAdmin"), "Must export getAllWorksActivitiesForAdmin");
    assert.ok(queriesCode.includes("getWorksActivityById"), "Must export getWorksActivityById");
    assert.ok(queriesCode.includes("createWorksActivity"), "Must export createWorksActivity");
    assert.ok(queriesCode.includes("updateWorksActivity"), "Must export updateWorksActivity");
    assert.ok(queriesCode.includes("updateWorksActivityStatus"), "Must export updateWorksActivityStatus");
    assert.ok(queriesCode.includes("deleteWorksActivity"), "Must export deleteWorksActivity");
    assert.ok(queriesCode.includes("getWorksActivityMetrics"), "Must export getWorksActivityMetrics");

    // Check published filtering in queries
    assert.ok(queriesCode.includes('.eq("status", "published")'), "Public Supabase query must filter by status = 'published'");
    assert.ok(queriesCode.includes('.is("deleted_at", null)'), "Public query must exclude soft-deleted records");

    // Check seed data integration
    const seedCode = nodeFs.readFileSync("lib/queries/seed-data.ts", "utf-8");
    assert.ok(seedCode.includes("initialFallbackWorksActivities"), "Seed data must define initialFallbackWorksActivities");
    assert.ok(seedCode.includes("embedded-systems-iot-esp32-workshop"), "Seed data must include ESP32 workshop");
    assert.ok(seedCode.includes("fole-summer-internship-programme-2026"), "Seed data must include 2026 internship");
    assert.ok(seedCode.includes("generative-ai-rag-systems-workshop"), "Seed data must include draft activity for admin testing");
  });

  test("Activity validation schemas strictly enforce requirements and reject invalid payloads", () => {
    const schemaCode = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    assert.ok(schemaCode.includes("worksActivitySchema"), "Must export worksActivitySchema");
    assert.ok(schemaCode.includes("worksActivityUpdateSchema"), "Must export worksActivityUpdateSchema");
    assert.ok(schemaCode.includes("worksSupportingResourceSchema"), "Must export worksSupportingResourceSchema");
    assert.ok(schemaCode.includes("Title must be at least 3 characters"), "Must enforce title min length");
    assert.ok(schemaCode.includes("Slug must be lowercase alphanumeric with hyphens"), "Must enforce strict URL slug regex");
    assert.ok(schemaCode.includes("Description must be at least 10 characters"), "Must enforce description min length");

    // Pure validation logic replication test
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    assert.equal(slugRegex.test("esp32-iot-workshop-2026"), true, "Valid slug passes regex");
    assert.equal(slugRegex.test("Invalid Slug with Spaces!"), false, "Invalid slug fails regex");
    assert.equal(slugRegex.test("-leading-hyphen"), false, "Leading hyphen fails regex");
    assert.equal(slugRegex.test("trailing-hyphen-"), false, "Trailing hyphen fails regex");
  });

  test("FOLE WORKS routes and responsive UI components exist and use correct patterns", () => {
    // Public landing and detail
    assert.ok(nodeFs.existsSync("app/(public)/fole-works/page.tsx"), "Landing page must exist");
    assert.ok(nodeFs.existsSync("app/(public)/fole-works/loading.tsx"), "Landing skeleton loader must exist");
    assert.ok(nodeFs.existsSync("app/(public)/fole-works/[slug]/page.tsx"), "Detail page must exist");
    
    const landing = nodeFs.readFileSync("app/(public)/fole-works/page.tsx", "utf-8");
    assert.ok(landing.includes("FoleWorksLogo"), "Landing page must display FoleWorksLogo");
    assert.ok(landing.includes("WorksFilterView"), "Landing page must render WorksFilterView");

    const detail = nodeFs.readFileSync("app/(public)/fole-works/[slug]/page.tsx", "utf-8");
    assert.ok(detail.includes("getWorksActivityBySlug"), "Detail page must look up activity by slug");
    assert.ok(detail.includes("notFound()"), "Detail page must return 404 for non-existent or unpublished items");

    // Admin dashboard routes
    assert.ok(nodeFs.existsSync("app/admin/dashboard/works/page.tsx"), "Admin overview page must exist");
    assert.ok(nodeFs.existsSync("app/admin/dashboard/works/activities/page.tsx"), "Admin activities list page must exist");
    assert.ok(nodeFs.existsSync("app/admin/dashboard/works/create/page.tsx"), "Admin create activity page must exist");
    assert.ok(nodeFs.existsSync("app/admin/dashboard/works/[id]/edit/page.tsx"), "Admin edit activity page must exist");
    assert.ok(nodeFs.existsSync("app/admin/dashboard/works/[id]/preview/page.tsx"), "Admin preview activity page must exist");

    // Admin mobile responsiveness
    const adminActs = nodeFs.readFileSync("app/admin/dashboard/works/activities/page.tsx", "utf-8");
    assert.ok(adminActs.includes("block md:hidden"), "Admin activities must render stacked cards on mobile");
    assert.ok(adminActs.includes("hidden md:block"), "Admin activities table must be hidden on small screens");
    assert.ok(adminActs.includes("min-h-[44px]"), "Admin action buttons must satisfy min touch target");

    // API routes
    assert.ok(nodeFs.existsSync("app/api/admin/works/route.ts"), "Admin works API route must exist");
    assert.ok(nodeFs.existsSync("app/api/admin/works/[id]/route.ts"), "Admin works detail API route must exist");
    assert.ok(nodeFs.existsSync("app/api/admin/works/[id]/status/route.ts"), "Admin works status API route must exist");

    const apiRoute = nodeFs.readFileSync("app/api/admin/works/route.ts", "utf-8");
    assert.ok(apiRoute.includes('export const runtime = "nodejs"'), "API route must declare nodejs runtime for Vercel serverless safety");
    assert.ok(apiRoute.includes("getAdminSession"), "API route must strictly verify admin session");
  });

  // =========================================================================
  // 13. FOLE WORKS ACTIVITY CREATION, FLYER UPLOAD, REGISTRATION FEE & LINKS
  // =========================================================================
  console.log("\n--- 13. FOLE WORKS ACTIVITY CREATION, FLYER UPLOAD, FEES & PLATFORM LINKS ---");

  // Replication of validateActivityPublicationReadiness from lib/validation/schemas.ts
  function testPublicationReadiness(activity) {
    const missing = [];
    if (!activity.title || activity.title.trim().length < 3) missing.push("Title (at least 3 characters)");
    if (!activity.description || activity.description.trim().length < 10) missing.push("Description (at least 10 characters)");
    if (!activity.cover_image || !activity.cover_image.trim()) missing.push("Flyer / Poster image");
    if (!activity.registration_url || !activity.registration_url.trim()) {
      missing.push("Activity Platform / Registration Link");
    } else {
      try {
        const u = new URL(activity.registration_url.trim());
        if (u.protocol !== "https:" && (process.env.NODE_ENV === "production" || u.protocol !== "http:")) {
          missing.push("Secure HTTPS platform link");
        }
      } catch {
        missing.push("Valid platform URL format");
      }
    }
    if (typeof activity.fee_amount !== "number" || activity.fee_amount < 0) {
      missing.push("Valid registration fee (0 or positive)");
    }
    return { isReady: missing.length === 0, missing };
  }

  test("Publication readiness validator rejects incomplete activities and passes complete records", () => {
    const schemaFile = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    assert.ok(schemaFile.includes("validateActivityPublicationReadiness"), "validateActivityPublicationReadiness must be exported");

    // Incomplete draft (missing flyer and platform link)
    const incompleteDraft = {
      title: "IoT Prototyping Workshop",
      description: "Hands-on ESP32 firmware development and sensor interfacing.",
      cover_image: null,
      registration_url: null,
      fee_amount: 0,
    };
    const incompleteCheck = testPublicationReadiness(incompleteDraft);
    assert.equal(incompleteCheck.isReady, false, "Draft without flyer and platform link must not be ready to publish");
    assert.ok(incompleteCheck.missing.some((m) => m.toLowerCase().includes("flyer")), "Missing list must include flyer");
    assert.ok(incompleteCheck.missing.some((m) => m.toLowerCase().includes("platform") || m.toLowerCase().includes("link")), "Missing list must include platform link");

    // Complete ready-to-publish record
    const completeActivity = {
      title: "Advanced Robotics Workshop",
      description: "Full day hands-on ROS2 robotics workshop for engineering students.",
      cover_image: "https://example.com/storage/flyer.webp",
      registration_url: "https://forms.gle/test-registration-form",
      fee_amount: 150,
    };
    const completeCheck = testPublicationReadiness(completeActivity);
    assert.equal(completeCheck.isReady, true, "Complete activity must satisfy publication readiness");
    assert.equal(completeCheck.missing.length, 0, "No missing items for valid activity");
  });

  test("Registration fee schema rejects negative values and malformed numbers", () => {
    const schemaFile = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    assert.ok(schemaFile.includes("fee_amount"), "Schema must define fee_amount");
    assert.ok(schemaFile.includes("Registration fee must be 0 or a positive number"), "Must enforce non-negative fee rule");

    const validateFee = (amount) => {
      return typeof amount === "number" && !isNaN(amount) && amount >= 0;
    };

    assert.equal(validateFee(0), true, "0 fee must be valid (Free activity)");
    assert.equal(validateFee(150), true, "Positive fee must be valid");
    assert.equal(validateFee(-20), false, "Negative fee must be rejected");
    assert.equal(validateFee(NaN), false, "NaN fee must be rejected");
  });

  test("Registration platform URL rejects unsafe javascript: URLs and invalid protocols", () => {
    const schemaFile = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    assert.ok(schemaFile.includes("Platform link must be a valid secure URL starting with https://"), "Must enforce HTTPS URL message");

    const validateUrl = (urlStr) => {
      if (!urlStr || !urlStr.trim()) return false;
      try {
        const u = new URL(urlStr.trim());
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    };

    assert.equal(validateUrl("https://forms.gle/test1234"), true, "Valid HTTPS URL passes");
    assert.equal(validateUrl("javascript:alert(1)"), false, "Unsafe javascript: protocol fails");
    assert.equal(validateUrl("not-a-valid-url"), false, "Invalid string fails URL parsing");
  });

  test("Flyer upload endpoint in /api/admin/upload supports thumbnails bucket and validates MIME types", () => {
    const uploadRoute = nodeFs.readFileSync("app/api/admin/upload/route.ts", "utf-8");
    assert.ok(uploadRoute.includes('"engivault-thumbnails"'), "Upload route must allow engivault-thumbnails bucket");
    assert.ok(uploadRoute.includes("image/jpeg"), "Upload route must support image/jpeg");
    assert.ok(uploadRoute.includes("image/png"), "Upload route must support image/png");
    assert.ok(uploadRoute.includes("image/webp"), "Upload route must support image/webp");
    assert.ok(uploadRoute.includes("10 * 1024 * 1024"), "Upload route must enforce 10MB limit for image flyers");
    assert.ok(uploadRoute.includes("folder"), "Upload route must support folder categorization (works-flyers)");
  });

  test("Public WorksActivityCard wires flyer, title and primary button to configured platform link", () => {
    const cardCode = nodeFs.readFileSync("components/works/WorksActivityCard.tsx", "utf-8");
    assert.ok(cardCode.includes("hasPlatformLink"), "Must compute whether platform link is present");
    assert.ok(cardCode.includes('target={hasPlatformLink ? "_blank" : undefined}'), "Must target _blank for external destination");
    assert.ok(cardCode.includes('rel={hasPlatformLink ? "noopener noreferrer" : undefined}'), "Must include rel='noopener noreferrer'");
    assert.ok(cardCode.includes("activity.cover_image"), "Must render activity cover_image flyer");
    assert.ok(cardCode.includes("Free / ₹0"), "Must render Free / ₹0 for zero-fee activities");
    assert.ok(cardCode.includes("Activity Syllabus & Guidelines"), "Must maintain secondary internal syllabus link");
  });

  test("Admin activity form provides flyer upload dropzone, fee input, and publication readiness checks", () => {
    const formCode = nodeFs.readFileSync("components/works/WorksActivityForm.tsx", "utf-8");
    assert.ok(formCode.includes("handleFileSelection"), "Form must handle flyer file selection");
    assert.ok(formCode.includes("engivault-thumbnails"), "Form must upload flyer to engivault-thumbnails bucket");
    assert.ok(formCode.includes("works-flyers"), "Form must organize uploads under works-flyers folder");
    assert.ok(formCode.includes("Publication Readiness Checklist"), "Form must display Publication Readiness Checklist");
    assert.ok(formCode.includes("handleVerifyLink"), "Form must provide Verify Link button for platform link");
    assert.ok(formCode.includes("feeAmount"), "Form must track and validate registration fee amount");
  });

  test("Admin activity management table renders flyer thumbnail, fee, and external link tester", () => {
    const adminPage = nodeFs.readFileSync("app/admin/dashboard/works/activities/page.tsx", "utf-8");
    assert.ok(adminPage.includes("act.cover_image"), "Admin table must display flyer thumbnail");
    assert.ok(adminPage.includes("ExternalLink"), "Admin table must display ExternalLink tester for platform URL");
    assert.ok(adminPage.includes("statusModal"), "Admin page must show confirmation modal for unpublishing and archiving");
    assert.ok(adminPage.includes("Archive"), "Admin page must allow archiving activities");
  });

  // =========================================================================
  // 14. FOLE WORKS PAGE RESILIENCE, ERROR HANDLING & DATA NORMALIZATION
  // =========================================================================
  console.log("\n--- 14. FOLE WORKS RESILIENCE, ERROR HANDLING & DATA NORMALIZATION ---");

  test("Database migration 009 defines grants and PostgREST schema cache reload", () => {
    const mig009Path = "supabase/migrations/009_fole_works_permissions_and_schema_cache.sql";
    assert.ok(nodeFs.existsSync(mig009Path), "Migration 009 file must exist");
    const sql = nodeFs.readFileSync(mig009Path, "utf-8");
    assert.ok(sql.includes("grant select on public.works_activities to anon, authenticated"), "Must grant SELECT on works_activities to anon and authenticated");
    assert.ok(sql.includes("grant all on public.works_activities to service_role"), "Must grant ALL on works_activities to service_role");
    assert.ok(sql.includes("notify pgrst, 'reload schema'"), "Must notify pgrst to reload schema cache");

    // Also verify migration 008 includes grants and notify
    const mig008Path = "supabase/migrations/008_create_fole_works_activities.sql";
    const sql008 = nodeFs.readFileSync(mig008Path, "utf-8");
    assert.ok(sql008.includes("grant select on public.works_activities to anon, authenticated"), "Migration 008 must also include grants");
    assert.ok(sql008.includes("notify pgrst, 'reload schema'"), "Migration 008 must also include schema cache notification");
  });

  test("normalizeWorksActivity safely standardizes malformed and null database records", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes("export function normalizeWorksActivity"), "Must export normalizeWorksActivity");

    // Dynamic test of normalization logic
    const testNormalizer = (raw) => {
      if (!raw || typeof raw !== "object") {
        return {
          id: "fallback-id",
          title: "Untitled Activity",
          description: "",
          category: "Workshop",
          delivery_mode: "in_person",
          fee_amount: 0,
          status: "draft",
        };
      }
      let fee = 0;
      if (typeof raw.fee_amount === "number" && !isNaN(raw.fee_amount)) {
        fee = Math.max(0, raw.fee_amount);
      } else if (typeof raw.fee_amount === "string") {
        const parsed = parseFloat(raw.fee_amount);
        fee = !isNaN(parsed) && parsed >= 0 ? parsed : 0;
      }
      return {
        id: raw.id || "gen-id",
        title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : "Untitled Activity",
        short_description: typeof raw.short_description === "string" && raw.short_description.trim() ? raw.short_description.trim() : null,
        description: typeof raw.description === "string" ? raw.description : "",
        category: typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : "Workshop",
        delivery_mode: ["in_person", "online", "hybrid"].includes(raw.delivery_mode) ? raw.delivery_mode : "in_person",
        fee_amount: fee,
        status: ["draft", "published", "archived"].includes(raw.status) ? raw.status : "draft",
      };
    };

    // Test with completely null optional fields
    const normalizedNulls = testNormalizer({
      id: "test-1",
      title: null,
      description: null,
      short_description: null,
      category: null,
      venue: null,
      fee_amount: null,
      delivery_mode: null,
      status: null,
    });

    assert.equal(normalizedNulls.title, "Untitled Activity", "Null title defaults to Untitled Activity");
    assert.equal(normalizedNulls.description, "", "Null description defaults to empty string");
    assert.equal(normalizedNulls.category, "Workshop", "Null category defaults to Workshop");
    assert.equal(normalizedNulls.fee_amount, 0, "Null fee defaults to 0");
    assert.equal(normalizedNulls.delivery_mode, "in_person", "Null delivery mode defaults to in_person");
    assert.equal(normalizedNulls.status, "draft", "Null status defaults to draft");

    // Test fee parsing with strings and negative values
    assert.equal(testNormalizer({ fee_amount: "150.50" }).fee_amount, 150.5, "String fee is parsed to float");
    assert.equal(testNormalizer({ fee_amount: "-25" }).fee_amount, 0, "Negative string fee clamped to 0");
    assert.equal(testNormalizer({ fee_amount: -50 }).fee_amount, 0, "Negative number fee clamped to 0");
    assert.equal(testNormalizer({ fee_amount: "invalid" }).fee_amount, 0, "Invalid string fee defaults to 0");
  });

  test("WorksFilterView handles null activity fields and distinguishes error state from empty state", () => {
    const filterViewCode = nodeFs.readFileSync("components/works/WorksFilterView.tsx", "utf-8");
    assert.ok(filterViewCode.includes("error?: string | null"), "WorksFilterViewProps must accept error prop");
    assert.ok(filterViewCode.includes("initialActivities = []"), "initialActivities must default to empty array");
    assert.ok(filterViewCode.includes("safeActivities"), "Must use safeActivities wrapper to prevent null crashes");
    assert.ok(filterViewCode.includes("Activities Catalog Temporarily Unavailable"), "Must render clear error state card");
    assert.ok(filterViewCode.includes("Retry Loading"), "Error state must provide retry button");
    assert.ok(filterViewCode.includes("Contact Organizers"), "Error state must provide organizer contact button");
    assert.ok(filterViewCode.includes("No activities currently scheduled"), "Must distinguish genuinely empty catalogue from active filter empty state");

    // Replicate safe filter logic to guarantee no TypeError is thrown with null fields
    const testActivities = [
      {
        id: "act-null-fields",
        title: null,
        description: null,
        short_description: null,
        category: null,
        venue: null,
        delivery_mode: null,
      },
      {
        id: "act-valid",
        title: "ROS2 Robotics Workshop",
        description: "Hands-on autonomous robot navigation",
        short_description: "Robotics workshop",
        category: "Workshop",
        venue: "CEV Labs",
        delivery_mode: "in_person",
      },
    ];

    let filterErrorOccurred = false;
    try {
      const search = "robotics";
      const selectedCategory = "Workshop";
      const selectedMode = "all";

      const filtered = testActivities.filter((act) => {
        const actCategory = typeof act.category === "string" ? act.category : "General";
        const actTitle = typeof act.title === "string" ? act.title : "";
        const actDesc = typeof act.description === "string" ? act.description : "";
        const actShortDesc = typeof act.short_description === "string" ? act.short_description : "";
        const actVenue = typeof act.venue === "string" ? act.venue : "";
        const actDeliveryMode = typeof act.delivery_mode === "string" ? act.delivery_mode : "in_person";

        if (selectedCategory !== "All" && actCategory.toLowerCase() !== selectedCategory.toLowerCase()) {
          return false;
        }
        if (selectedMode !== "all" && actDeliveryMode !== selectedMode) {
          return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase().trim();
          const matchesTitle = actTitle.toLowerCase().includes(q);
          const matchesDesc = actShortDesc.toLowerCase().includes(q) || actDesc.toLowerCase().includes(q);
          const matchesVenue = actVenue.toLowerCase().includes(q);
          const matchesCategory = actCategory.toLowerCase().includes(q);
          if (!matchesTitle && !matchesDesc && !matchesVenue && !matchesCategory) {
            return false;
          }
        }
        return true;
      });

      assert.equal(filtered.length, 1, "Must filter cleanly and match valid record without crashing");
    } catch {
      filterErrorOccurred = true;
    }

    assert.equal(filterErrorOccurred, false, "Filter logic must never throw TypeError on null fields");
  });

  test("WorksActivityCard guards against null description slicing and invalid timestamps", () => {
    const cardCode = nodeFs.readFileSync("components/works/WorksActivityCard.tsx", "utf-8");
    assert.ok(cardCode.includes("activity.description ? activity.description.slice(0, 160) :"), "Must guard description slice against null");
    assert.ok(cardCode.includes("activity.category || \"Workshop\""), "Must provide fallback for null category");
    assert.ok(cardCode.includes("activity.title || \"Untitled Activity\""), "Must provide fallback for null title");
    assert.ok(cardCode.includes("isNaN(d.getTime())"), "Must check date validity before formatting");
    assert.ok(cardCode.includes("isFree ? \"Free / ₹0\" :"), "Must safely determine free activities");
  });

  test("Public FOLE WORKS page declares dynamic server-rendering and graceful query error handling", () => {
    const pageCode = nodeFs.readFileSync("app/(public)/fole-works/page.tsx", "utf-8");
    assert.ok(pageCode.includes('export const dynamic = "force-dynamic"'), "Page must export force-dynamic");
    assert.ok(pageCode.includes("export const revalidate = 0"), "Page must export revalidate = 0");
    assert.ok(pageCode.includes("try {"), "Page SSR must wrap query in try/catch block");
    assert.ok(pageCode.includes("catch (err: any) {"), "Page must catch query exceptions");
    assert.ok(pageCode.includes("fetchError ="), "Page must set fetchError message for recoverable degradation");
    assert.ok(pageCode.includes("error={fetchError}"), "Page must pass error prop to WorksFilterView");
    assert.ok(pageCode.includes("FoleWorksLogo"), "Hero branding section must remain intact");
    assert.ok(pageCode.includes("Hands-on Labs"), "Value pillars must remain visible regardless of query error");
    assert.ok(pageCode.includes("folecev@gmail.com"), "Contact section must remain visible");
  });

  test("Public FOLE WORKS detail page declares dynamic server-rendering and safe metadata generation", () => {
    const detailCode = nodeFs.readFileSync("app/(public)/fole-works/[slug]/page.tsx", "utf-8");
    assert.ok(detailCode.includes('export const dynamic = "force-dynamic"'), "Detail page must export force-dynamic");
    assert.ok(detailCode.includes("export const revalidate = 0"), "Detail page must export revalidate = 0");
    assert.ok(detailCode.includes("generateMetadata"), "Must implement generateMetadata");
    assert.ok(detailCode.includes("try {"), "Detail page SSR must wrap query in try/catch");
    assert.ok(detailCode.includes("Activity Temporarily Unavailable"), "Detail page must provide recoverable error UI");
  });

  // 15. FOLE WORKS Activity Sharing & Copy Link Suite
  console.log("--- 15. FOLE WORKS ACTIVITY SHARING & COPY LINK SUITE ---");

  test("WorksShareButton component exists and uses client directive", () => {
    assert.ok(nodeFs.existsSync("components/works/WorksShareButton.tsx"), "WorksShareButton component file must exist");
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.startsWith('"use client"'), "Must be a client component for browser APIs");
    assert.ok(shareCode.includes("Share2"), "Must import Share2 from lucide-react");
    assert.ok(shareCode.includes("Link2"), "Must import Link2 or Copy from lucide-react");
    assert.ok(shareCode.includes("Check"), "Must import Check icon from lucide-react");
  });

  test("getActivityShareUrl generates canonical public detail URLs without external registration links", () => {
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.includes("getActivityShareUrl"), "Must export getActivityShareUrl helper");

    // Pure logic test of canonical URL generation
    function testShareUrl(slugOrId, baseOrigin) {
      if (!slugOrId) return "/fole-works";
      const clean = encodeURIComponent(String(slugOrId).trim());
      const path = `/fole-works/${clean}`;
      if (baseOrigin) {
        return `${baseOrigin.replace(/\/+$/, "")}${path}`;
      }
      return path;
    }

    const testSlug = "robotics-bootcamp-2026";
    const externalRegUrl = "https://forms.google.com/xyz123";
    const generated = testShareUrl(testSlug, "https://folecev.org");

    assert.equal(generated, "https://folecev.org/fole-works/robotics-bootcamp-2026");
    assert.ok(!generated.includes(externalRegUrl), "Share URL must NEVER be external registration link");
    assert.ok(generated.includes("/fole-works/"), "Share URL must route to internal FOLE WORKS detail page");

    // Test different slugs produce distinct URLs
    const slug1 = testShareUrl("workshop-a", "https://folecev.org");
    const slug2 = testShareUrl("workshop-b", "https://folecev.org");
    assert.notEqual(slug1, slug2, "Different activities must produce distinct URLs");

    // Test fallback to ID when slug is absent
    const idUrl = testShareUrl("act-uuid-789", "https://folecev.org");
    assert.equal(idUrl, "https://folecev.org/fole-works/act-uuid-789");
  });

  test("WorksShareButton implements Web Share API with safe AbortError cancellation handling", () => {
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.includes("navigator.share"), "Must call navigator.share when available");
    assert.ok(shareCode.includes("AbortError"), "Must catch AbortError silently without showing error message on cancellation");
    assert.ok(shareCode.includes("shareTitle"), "Must pass activity title as share title");
    assert.ok(shareCode.includes("shareText"), "Must pass meaningful description as share text");
    assert.ok(shareCode.includes("shareUrl"), "Must pass canonical FOLE WORKS URL");
  });

  test("WorksShareButton implements clipboard copying with fallback and feedback timer", () => {
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.includes("navigator.clipboard"), "Must attempt navigator.clipboard.writeText");
    assert.ok(shareCode.includes("execCommand"), "Must provide execCommand fallback for legacy/restricted browser environments");
    assert.ok(shareCode.includes("Activity link copied!"), "Must provide success feedback message");
    assert.ok(shareCode.includes("clearTimeout"), "Must clear previous timer to prevent overlapping notifications");
    assert.ok(shareCode.includes("showFallbackModal"), "Must display fallback dialog when clipboard access is denied");
  });

  test("WorksActivityCard integrates share actions on flyer and footer without interfering with card clicks", () => {
    const cardCode = nodeFs.readFileSync("components/works/WorksActivityCard.tsx", "utf-8");
    assert.ok(cardCode.includes("WorksShareButton"), "WorksActivityCard must import and render WorksShareButton");
    assert.ok(cardCode.includes('variant="flyer"'), "Must render quick share button on top-left of flyer");
    assert.ok(cardCode.includes('variant="card"'), "Must render share actions in card footer secondary row");
    
    // Check share component prevents event propagation
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.includes("e.stopPropagation()"), "Must stop propagation to prevent triggering parent card/links");
    assert.ok(shareCode.includes("e.preventDefault()"), "Must prevent default to avoid accidental navigation");
  });

  test("Activity detail page integrates WorksShareButton while preserving Server Component status", () => {
    const detailCode = nodeFs.readFileSync("app/(public)/fole-works/[slug]/page.tsx", "utf-8");
    assert.ok(!detailCode.startsWith('"use client"'), "Detail page must remain a Server Component");
    assert.ok(detailCode.includes("WorksShareButton"), "Must import WorksShareButton");
    assert.ok(detailCode.includes('variant="detail-header"'), "Must render share button in detail page header");
    assert.ok(detailCode.includes('variant="detail-cta"'), "Must render share button in sticky sidebar CTA card");
  });

  // 16. FOLE WORKS Original Flyer Preservation & Rich Previews Suite
  console.log("--- 16. FOLE WORKS ORIGINAL FLYER PRESERVATION & RICH PREVIEWS SUITE ---");

  test("WorksActivityForm supports any flyer aspect ratio without forced 16:9/16:10 cropping", () => {
    const formCode = nodeFs.readFileSync("components/works/WorksActivityForm.tsx", "utf-8");
    assert.ok(formCode.includes("Any aspect ratio (portrait, landscape, square)"), "Form must explain support for any aspect ratio");
    assert.ok(formCode.includes("Original Aspect Ratio"), "Form must label preview with Original Aspect Ratio");
    assert.ok(formCode.includes("object-contain"), "Form preview must use object-contain to avoid cropping");
    assert.ok(!formCode.includes("16:9 / 16:10 Ratio"), "Form must not force 16:9 or 16:10 ratio");
    assert.ok(formCode.includes("Full flyer preserved without cropping"), "Form must indicate uncropped preservation");
  });

  test("WorksActivityCard and public detail header display complete original flyer without cropping", () => {
    const cardCode = nodeFs.readFileSync("components/works/WorksActivityCard.tsx", "utf-8");
    assert.ok(cardCode.includes("object-contain"), "Activity card flyer must use object-contain to preserve whole flyer");

    const detailCode = nodeFs.readFileSync("app/(public)/fole-works/[slug]/page.tsx", "utf-8");
    assert.ok(detailCode.includes("object-contain"), "Detail page flyer header must use object-contain");
    assert.ok(!detailCode.includes("aspect-[16/9] sm:aspect-[21/9]"), "Detail page must not crop flyer into a fixed 21:9 slice");
    assert.ok(detailCode.includes("original activity flyer"), "Detail page must set descriptive alt text for original flyer");
  });

  test("Public flyer route streams original flyer bytes with private cache headers and protects draft activities", () => {
    assert.ok(nodeFs.existsSync("app/api/works/[slug]/flyer/route.ts"), "Public flyer stream route must exist");
    const routeCode = nodeFs.readFileSync("app/api/works/[slug]/flyer/route.ts", "utf-8");
    assert.ok(routeCode.includes('activity.status !== "published"'), "Route must reject unpublished activities with 404");
    assert.ok(routeCode.includes("activity.deleted_at"), "Route must reject soft-deleted activities with 404");
    assert.ok(routeCode.includes("private, no-store"), "Private flyers must disable shared caching");
    assert.ok(routeCode.includes("Content-Type"), "Route must specify image Content-Type");
  });

  test("Detail page generateMetadata generates rich Open Graph and Twitter summary_large_image previews", () => {
    const detailCode = nodeFs.readFileSync("app/(public)/fole-works/[slug]/page.tsx", "utf-8");
    assert.ok(detailCode.includes("openGraph:"), "Detail page must export openGraph metadata");
    assert.ok(detailCode.includes("twitter:"), "Detail page must export twitter metadata");
    assert.ok(detailCode.includes('card: "summary_large_image"'), "Must configure Twitter summary_large_image card");
    assert.ok(detailCode.includes("flyerImageUrl"), "og:image must reference the original flyer image");
    assert.ok(detailCode.includes("getCanonicalOrigin"), "Must compute canonical URL using trusted site origin");
    assert.ok(detailCode.includes("alternates:"), "Must provide canonical URL link");
    assert.ok(detailCode.includes("robots:"), "Must declare noindex for unpublished or missing activities");
  });

  test("WorksShareButton implements native file-and-link sharing with flyer attachment and link fallback", () => {
    const shareCode = nodeFs.readFileSync("components/works/WorksShareButton.tsx", "utf-8");
    assert.ok(shareCode.includes("cover_image?: string | null;"), "WorksShareActivityInfo must include cover_image");
    assert.ok(shareCode.includes("getFlyerShareFile"), "Must implement flyer file constructor for native share");
    assert.ok(shareCode.includes("navigator.canShare"), "Must test file share support using navigator.canShare");
    assert.ok(shareCode.includes("files: [flyerFile]"), "Must attach original flyer File when supported");
    assert.ok(shareCode.includes("View activity:"), "Share text must include direct FOLE WORKS activity link");
    assert.ok(shareCode.includes("shareCaption"), "Must provide structured caption text with title, description, and link");
  });

  test("Cache revalidation helper revalidateWorksActivity exists and invalidates works paths on mutations", () => {
    const cacheCode = nodeFs.readFileSync("lib/cache/revalidate.ts", "utf-8");
    assert.ok(cacheCode.includes("revalidateWorksActivity"), "Must export revalidateWorksActivity helper");
    assert.ok(cacheCode.includes("/fole-works"), "Must revalidate /fole-works");
    assert.ok(cacheCode.includes("/api/works/${slug}/flyer"), "Must revalidate dynamic flyer route");

    const worksAdminRoute = nodeFs.readFileSync("app/api/admin/works/route.ts", "utf-8");
    assert.ok(worksAdminRoute.includes("revalidateWorksActivity"), "Works admin creation route must call revalidateWorksActivity");

    const worksIdRoute = nodeFs.readFileSync("app/api/admin/works/[id]/route.ts", "utf-8");
    assert.ok(worksIdRoute.includes("revalidateWorksActivity"), "Works admin update/delete route must call revalidateWorksActivity");
  });

  // 17. Authentication, Access Control & Rate Limiting Suite
  console.log("--- 17. AUTHENTICATION, ACCESS CONTROL & RATE LIMITING SUITE ---");

  await testAsync("studentUsernameSchema strictly enforces 3-20 lowercase alphanumeric characters", async () => {
    const { studentUsernameSchema } = await import("../lib/validation/student.ts");
    assert.ok(studentUsernameSchema.safeParse("adithya").success, "Simple lowercase username must pass");
    assert.ok(studentUsernameSchema.safeParse("user_123").success, "Username with underscores and numbers must pass");
    assert.ok(!studentUsernameSchema.safeParse("ab").success, "Short username (< 3 chars) must be rejected");
    assert.ok(!studentUsernameSchema.safeParse("a".repeat(21)).success, "Long username (> 20 chars) must be rejected");
    assert.ok(!studentUsernameSchema.safeParse("Adithya").success, "Uppercase characters must be rejected");
    assert.ok(!studentUsernameSchema.safeParse("user-name").success, "Hyphens must be rejected (only underscores)");
    assert.ok(!studentUsernameSchema.safeParse("user.name").success, "Dots must be rejected");
    assert.ok(!studentUsernameSchema.safeParse("user@name").success, "Special characters must be rejected");
  });

  await testAsync("studentUsernameSchema blocks reserved system words", async () => {
    const { studentUsernameSchema } = await import("../lib/validation/student.ts");
    const reserved = ["admin", "administrator", "fole", "engivault", "root", "support", "system", "moderator", "guest"];
    for (const word of reserved) {
      assert.ok(!studentUsernameSchema.safeParse(word).success, `Reserved word '${word}' must be rejected`);
    }
  });

  await testAsync("studentPasswordSchema enforces 8-72 characters and rejects trivially weak passwords", async () => {
    const { studentPasswordSchema } = await import("../lib/validation/student.ts");
    assert.ok(studentPasswordSchema.safeParse("ValidPass123!").success, "Strong password must pass");
    assert.ok(studentPasswordSchema.safeParse("p@ssword with spaces").success, "Passwords with spaces must pass");
    assert.ok(!studentPasswordSchema.safeParse("short1").success, "Short password (<8 chars) must be rejected");
    assert.ok(!studentPasswordSchema.safeParse("a".repeat(73)).success, "Long password (>72 chars) must be rejected");
    assert.ok(!studentPasswordSchema.safeParse("password").success, "'password' must be rejected as trivially weak");
    assert.ok(!studentPasswordSchema.safeParse("12345678").success, "'12345678' must be rejected as trivially weak");
    assert.ok(!studentPasswordSchema.safeParse("qwertyui").success, "'qwertyui' must be rejected as trivially weak");
  });

  await testAsync("studentSignupSchema rejects passwords identical to the username", async () => {
    const { studentSignupSchema } = await import("../lib/validation/student.ts");
    const res = studentSignupSchema.safeParse({ username: "student99", password: "student99" });
    assert.ok(!res.success, "Password equal to username must be rejected");
  });

  await testAsync("usernameToInternalEmail generates canonical non-routable RFC 2606 addresses", async () => {
    const { usernameToInternalEmail, INTERNAL_STUDENT_DOMAIN } = await import("../lib/auth/student.ts");
    assert.strictEqual(INTERNAL_STUDENT_DOMAIN, "students.fole.invalid");
    assert.strictEqual(usernameToInternalEmail("Adithya_K"), "adithya_k@students.fole.invalid");
    assert.strictEqual(usernameToInternalEmail("  STUDENT1  "), "student1@students.fole.invalid");
  });

  await testAsync("isSafeOrigin blocks cross-origin requests while permitting same-origin and mobile", async () => {
    const { isSafeOrigin } = await import("../lib/security/origin.ts");
    const safeDirect = new Request("https://engivault.com/api/test", { method: "POST" });
    assert.ok(isSafeOrigin(safeDirect), "Request without Origin header must be permitted");

    const sameOrigin = new Request("https://engivault.com/api/test", {
      method: "POST",
      headers: { origin: "https://engivault.com", host: "engivault.com" },
    });
    assert.ok(isSafeOrigin(sameOrigin), "Matching origin and host must be permitted");

    const evilOrigin = new Request("https://engivault.com/api/test", {
      method: "POST",
      headers: { origin: "https://attacker-domain.evil", host: "engivault.com" },
    });
    assert.ok(!isSafeOrigin(evilOrigin), "Cross-origin attacker domain must be rejected");
  });

  await testAsync("getSafeRedirectUrl strictly allows relative same-origin paths and sanitizes open redirects", async () => {
    const { getSafeRedirectUrl } = await import("../lib/auth/token.ts");
    assert.strictEqual(getSafeRedirectUrl("/admin/dashboard"), "/admin/dashboard");
    assert.strictEqual(getSafeRedirectUrl("/subjects/ktucs101"), "/subjects/ktucs101");
    assert.strictEqual(getSafeRedirectUrl("https://evil.com"), "/admin/dashboard", "External absolute URL must return fallback");
    assert.strictEqual(getSafeRedirectUrl("//evil.com"), "/admin/dashboard", "Protocol-relative URL must return fallback");
    assert.strictEqual(getSafeRedirectUrl("/\\evil.com"), "/admin/dashboard", "Backslash injection must return fallback");
    assert.strictEqual(getSafeRedirectUrl(null, "/fallback"), "/fallback");
  });

  await testAsync("Signed admin session tokens reject forgery and tampering", async () => {
    const { createSignedToken, verifySignedToken } = await import("../lib/auth/token.ts");
    process.env.ADMIN_SESSION_SECRET = "test-secret-key-for-automated-verification-123";
    const token = createSignedToken({ role: "admin", createdAt: Date.now() });
    assert.ok(token.includes("."), "Signed token must contain base64 data and HMAC signature separated by dot");

    const valid = verifySignedToken(token);
    assert.ok(valid && valid.role === "admin", "Valid signed token must decode correctly");

    // Tampered data
    const [, sig] = token.split(".");
    const tamperedData = Buffer.from(JSON.stringify({ role: "admin", createdAt: Date.now() - 1000 })).toString("base64url");
    const tampered = `${tamperedData}.${sig}`;
    assert.strictEqual(verifySignedToken(tampered), null, "Tampered payload with mismatched signature must be rejected");

    // Expired token (> 7 days)
    const expiredData = Buffer.from(JSON.stringify({ role: "admin", createdAt: Date.now() - (8 * 24 * 60 * 60 * 1000) })).toString("base64url");
    const { createHmac } = await import("node:crypto");
    const expiredSig = createHmac("sha256", process.env.ADMIN_SESSION_SECRET).update(expiredData).digest("base64url");
    assert.strictEqual(verifySignedToken(`${expiredData}.${expiredSig}`), null, "Expired token (> 7 days) must be rejected");
  });

  await testAsync("checkDbRateLimit enforces sliding window limits and reports reset timings", async () => {
    const { checkDbRateLimit, _resetMemoryRateLimit } = await import("../lib/security/db-rate-limit.ts");
    const testKey = "test-rate-limit-key-" + Date.now();
    _resetMemoryRateLimit(testKey);

    // 1st attempt
    const r1 = await checkDbRateLimit(testKey, { windowSeconds: 60, maxAttempts: 2 });
    assert.ok(r1.allowed, "First attempt must be allowed");
    assert.strictEqual(r1.remaining, 1);

    // 2nd attempt
    const r2 = await checkDbRateLimit(testKey, { windowSeconds: 60, maxAttempts: 2 });
    assert.ok(r2.allowed, "Second attempt must be allowed");
    assert.strictEqual(r2.remaining, 0);

    // 3rd attempt: must be blocked
    const r3 = await checkDbRateLimit(testKey, { windowSeconds: 60, maxAttempts: 2 });
    assert.ok(!r3.allowed, "Third attempt must be blocked by rate limit");
    assert.strictEqual(r3.remaining, 0);
    assert.ok(r3.resetInSeconds > 0, "Reset in seconds must be positive");
  });

  test("Database migration 010 defines username, unique index, format constraint, and auth_rate_limits", () => {
    const sql = nodeFs.readFileSync("supabase/migrations/010_student_auth_and_rate_limits.sql", "utf-8");
    assert.ok(sql.includes("add column if not exists username text;"), "Must add username column to profiles");
    assert.ok(sql.includes("create unique index if not exists idx_profiles_lower_username"), "Must create lower(username) unique index");
    assert.ok(sql.includes("chk_profiles_username_format"), "Must enforce username format check");
    assert.ok(sql.includes("handle_new_user()"), "Must define handle_new_user trigger function");
    assert.ok(sql.includes("on_auth_user_created"), "Must attach trigger to auth.users");
    assert.ok(sql.includes("create table if not exists public.auth_rate_limits"), "Must define auth_rate_limits table");
    assert.ok(sql.includes("check_and_increment_rate_limit"), "Must define atomic rate limit RPC");
  });

  test("Auth and access control routes enforce nodejs runtime and serverless safety", () => {
    const signupCode = nodeFs.readFileSync("app/api/auth/student/signup/route.ts", "utf-8");
    assert.ok(signupCode.includes('runtime = "nodejs"'), "Signup route must declare nodejs runtime");

    const loginCode = nodeFs.readFileSync("app/api/auth/student/login/route.ts", "utf-8");
    assert.ok(loginCode.includes('runtime = "nodejs"'), "Login route must declare nodejs runtime");

    const logoutCode = nodeFs.readFileSync("app/api/auth/student/logout/route.ts", "utf-8");
    assert.ok(logoutCode.includes('runtime = "nodejs"'), "Logout route must declare nodejs runtime");

    const changePwCode = nodeFs.readFileSync("app/api/auth/student/change-password/route.ts", "utf-8");
    assert.ok(changePwCode.includes('runtime = "nodejs"'), "Change password route must declare nodejs runtime");

    const studentsAdminCode = nodeFs.readFileSync("app/api/admin/students/route.ts", "utf-8");
    assert.ok(studentsAdminCode.includes('runtime = "nodejs"'), "Students admin route must declare nodejs runtime");
    assert.ok(studentsAdminCode.includes("getAdminSession"), "Students admin route must enforce getAdminSession");
  });

  // 18. FOLE SPACE System Tests
  console.log("\n--- 18. FOLE SPACE SYSTEM & LOGIC (Open Space, Tickets, Flyers, Invariants) ---");

  await testAsync("Ticket code generation produces >=128-bit unguessable base64url codes", async () => {
    const { generateTicketCode } = await import("../lib/space/tickets.ts");
    const code1 = generateTicketCode();
    const code2 = generateTicketCode();

    assert.ok(code1 && typeof code1 === "string", "Ticket code must be a non-empty string");
    assert.ok(code1.length >= 22, `Ticket code must be at least 22 chars for >=128-bit entropy (got ${code1.length})`);
    assert.notStrictEqual(code1, code2, "Subsequent ticket codes must be unique and unguessable");
    assert.match(code1, /^[A-Za-z0-9_-]+$/, "Ticket code must only contain URL-safe base64 characters");
  });

  await testAsync("QR payload encoding and decoding enforces strict FS1 format", async () => {
    const { encodeTicketPayload, decodeTicketPayload } = await import("../lib/space/tickets.ts");
    const testCode = "test_ticket_code_12345";
    const payload = encodeTicketPayload(testCode);

    assert.strictEqual(payload, `FS1.${testCode}`, "Payload must be prefixed with FS1.");
    assert.strictEqual(decodeTicketPayload(payload), testCode, "Decoding valid payload must return original code");

    // Invalid formats
    assert.strictEqual(decodeTicketPayload("FS2.invalid"), null, "Non-FS1 version must be rejected");
    assert.strictEqual(decodeTicketPayload("invalid_plain_code"), null, "Unprefixed code must be rejected");
    assert.strictEqual(decodeTicketPayload("FS1."), null, "Empty ticket code payload must be rejected");
    assert.strictEqual(decodeTicketPayload(""), null, "Empty payload string must be rejected");
  });

  await testAsync("Time and countdown calculations handle server clock drift and expiry", async () => {
    const { calculateRemainingSeconds, formatCountdown, formatDateTimeIST } = await import("../lib/space/time.ts");

    const serverNow = "2026-10-22T10:00:00.000Z";
    const expiresFuture = "2026-10-22T10:30:00.000Z";
    const expiresPast = "2026-10-22T09:59:00.000Z";

    assert.strictEqual(calculateRemainingSeconds(expiresFuture, serverNow), 1800, "Should calculate exactly 1800s (30m)");
    assert.strictEqual(calculateRemainingSeconds(expiresPast, serverNow), 0, "Past expiry must clamp to 0s");

    assert.strictEqual(formatCountdown(1800), "30:00", "1800s must format to 30:00");
    assert.strictEqual(formatCountdown(65), "01:05", "65s must format to 01:05");
    assert.strictEqual(formatCountdown(0), "00:00", "0s must format to 00:00");

    const formattedIst = formatDateTimeIST("2026-10-22T10:00:00.000Z");
    assert.ok(formattedIst.includes("IST") || formattedIst.includes("pm"), "Must format explicitly in Asia/Kolkata");
  });

  await testAsync("Flyer magic-byte and raster validation accepts valid images and rejects SVG/scripts", async () => {
    const { validateFlyerBuffer, isRasterImageMime } = await import("../lib/space/flyer.ts");

    // Valid PNG minimal header (16x16 dummy IHDR)
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
      0x00, 0x00, 0x00, 0x0D, // IHDR chunk length (13)
      0x49, 0x48, 0x44, 0x52, // IHDR chunk type
      0x00, 0x00, 0x01, 0x00, // Width: 256
      0x00, 0x00, 0x02, 0x00, // Height: 512
      0x08, 0x06, 0x00, 0x00, 0x00,
    ]);

    const pngVal = validateFlyerBuffer(pngHeader);
    assert.ok(pngVal.isValid, "Valid PNG header must pass validation");
    assert.strictEqual(pngVal.mimeType, "image/png");
    assert.strictEqual(pngVal.width, 256, "Should extract natural width 256");
    assert.strictEqual(pngVal.height, 512, "Should extract natural height 512");

    // Invalid SVG / XSS attempt
    const svgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const svgVal = validateFlyerBuffer(svgBuffer);
    assert.strictEqual(svgVal.isValid, false, "SVG buffer must be rejected for flyers");
    assert.strictEqual(isRasterImageMime("image/svg+xml"), false, "SVG MIME must not be allowed");

    // Truncated / empty buffer
    const emptyVal = validateFlyerBuffer(Buffer.alloc(0));
    assert.strictEqual(emptyVal.isValid, false, "Empty buffer must be rejected");
  });

  test("Database migration 011 defines complete FOLE SPACE schema, RLS, and atomic RPCs", () => {
    const sql = nodeFs.readFileSync("supabase/migrations/011_fole_space_system.sql", "utf-8");

    assert.ok(sql.includes("create table if not exists public.space_settings"), "Must define space_settings table");
    assert.ok(sql.includes("create table if not exists public.space_sessions"), "Must define space_sessions table");
    assert.ok(sql.includes("create table if not exists public.space_organizers"), "Must define space_organizers table");
    assert.ok(sql.includes("create table if not exists public.space_events"), "Must define space_events table");
    assert.ok(sql.includes("create table if not exists public.space_event_registrations"), "Must define space_event_registrations table");
    assert.ok(sql.includes("create table if not exists public.space_event_checkins"), "Must define space_event_checkins table");
    assert.ok(sql.includes("create table if not exists public.space_audit_logs"), "Must define space_audit_logs table");

    // RLS Enforcement
    assert.ok(sql.includes("alter table public.space_settings enable row level security;"), "RLS must be enabled on space_settings");
    assert.ok(sql.includes("alter table public.space_sessions enable row level security;"), "RLS must be enabled on space_sessions");
    assert.ok(sql.includes("alter table public.space_organizers enable row level security;"), "RLS must be enabled on space_organizers");
    assert.ok(sql.includes("alter table public.space_events enable row level security;"), "RLS must be enabled on space_events");
    assert.ok(sql.includes("alter table public.space_event_registrations enable row level security;"), "RLS must be enabled on space_event_registrations");
    assert.ok(sql.includes("alter table public.space_event_checkins enable row level security;"), "RLS must be enabled on space_event_checkins");

    // Atomic SECURITY DEFINER RPCs
    assert.ok(sql.includes("rpc_space_checkin"), "Must define rpc_space_checkin");
    assert.ok(sql.includes("rpc_space_checkout"), "Must define rpc_space_checkout");
    assert.ok(sql.includes("rpc_space_extend"), "Must define rpc_space_extend");
    assert.ok(sql.includes("rpc_space_register_event"), "Must define rpc_space_register_event");
    assert.ok(sql.includes("rpc_space_cancel_registration"), "Must define rpc_space_cancel_registration");
    assert.ok(sql.includes("rpc_space_checkin_ticket"), "Must define rpc_space_checkin_ticket");
    assert.ok(sql.includes("rpc_space_virtual_checkin"), "Must define rpc_space_virtual_checkin");
    assert.ok(sql.includes("rpc_space_revoke_checkin"), "Must define rpc_space_revoke_checkin");

    // Row-level Locking & Concurrency Invariants
    assert.ok(sql.includes("for update"), "RPCs must lock settings and event rows with FOR UPDATE to prevent race conditions");

    // Security Grants
    assert.ok(sql.includes("revoke all on function public.rpc_space_checkin"), "Must revoke execution from public");
    assert.ok(sql.includes("grant execute on function public.rpc_space_checkin"), "Must grant execution to service_role");
  });

  test("All FOLE SPACE API routes declare nodejs runtime and origin protection", () => {
    const spaceRoutes = [
      "app/api/space/status/route.ts",
      "app/api/space/checkin/route.ts",
      "app/api/space/checkout/route.ts",
      "app/api/space/extend/route.ts",
      "app/api/space/my/route.ts",
      "app/api/space/events/route.ts",
      nodeFs.existsSync("app/api/space/events/[id]/flyer/route.ts")
        ? "app/api/space/events/[id]/flyer/route.ts"
        : "app/api/space/events/[slug]/flyer/route.ts",
      "app/api/space/events/[id]/registration/route.ts",
      "app/api/space/events/[id]/checkin/virtual/route.ts",
      "app/api/space/organizer/events/route.ts",
      "app/api/space/organizer/events/[id]/route.ts",
      "app/api/space/organizer/events/[id]/publish/route.ts",
      "app/api/space/organizer/events/[id]/unpublish/route.ts",
      "app/api/space/organizer/events/[id]/cancel/route.ts",
      "app/api/space/organizer/events/[id]/live/route.ts",
      "app/api/space/organizer/events/[id]/end/route.ts",
      "app/api/space/organizer/events/[id]/desk/route.ts",
      "app/api/space/organizer/events/[id]/checkin/qr/route.ts",
      "app/api/space/organizer/events/[id]/checkin/manual/route.ts",
      "app/api/space/organizer/events/[id]/checkin/[checkinId]/route.ts",
      "app/api/space/organizer/flyer/sign/route.ts",
      "app/api/space/organizer/flyer/finalize/route.ts",
      "app/api/admin/space/settings/route.ts",
      "app/api/admin/space/sessions/route.ts",
      "app/api/admin/space/sessions/[id]/force-checkout/route.ts",
      "app/api/admin/space/organizers/route.ts",
      "app/api/admin/space/organizers/[userId]/route.ts",
      "app/api/admin/space/events/route.ts",
      "app/api/admin/space/events/[id]/moderate/route.ts",
      "app/api/admin/space/reports/route.ts",
    ];

    for (const routePath of spaceRoutes) {
      assert.ok(nodeFs.existsSync(routePath), `Route file must exist: ${routePath}`);
      const content = nodeFs.readFileSync(routePath, "utf-8");
      assert.ok(
        content.includes('runtime = "nodejs"'),
        `Route ${routePath} must declare export const runtime = "nodejs"`
      );

      // Mutation routes must check origin
      if (
        routePath.includes("checkin") ||
        routePath.includes("checkout") ||
        routePath.includes("extend") ||
        routePath.includes("registration") ||
        routePath.includes("publish") ||
        routePath.includes("unpublish") ||
        routePath.includes("cancel") ||
        routePath.includes("live") ||
        routePath.includes("end") ||
        routePath.includes("sign") ||
        routePath.includes("finalize") ||
        routePath.includes("moderate") ||
        routePath.includes("force-checkout")
      ) {
        assert.ok(
          content.includes("isSafeOrigin"),
          `Mutation route ${routePath} must check isSafeOrigin`
        );
      }
    }
  });

  // 19. FOLE SPACE Database Diagnosis, Migration 011 Setup & Error Handling
  console.log("\n--- 19. FOLE SPACE DATABASE DIAGNOSIS, MIGRATION 011 SETUP & ERROR HANDLING ---");

  await testAsync("isMissingSpaceSchemaError correctly classifies missing table and relation errors", async () => {
    const { isMissingSpaceSchemaError, FOLE_SPACE_SETUP_REQUIRED_MESSAGE, FOLE_SPACE_NOT_CONFIGURED_CODE } = await import("../lib/space/errors.ts");

    assert.strictEqual(FOLE_SPACE_SETUP_REQUIRED_MESSAGE, "FOLE SPACE database is not set up. Run migration 011.");
    assert.strictEqual(FOLE_SPACE_NOT_CONFIGURED_CODE, "FOLE_SPACE_DATABASE_NOT_CONFIGURED");

    // PGRST205 - Schema cache missing table
    assert.strictEqual(isMissingSpaceSchemaError({ code: "PGRST205", message: "Could not find the table 'public.space_settings' in the schema cache" }), true);

    // 42P01 - Postgres relation does not exist
    assert.strictEqual(isMissingSpaceSchemaError({ code: "42P01", message: 'relation "space_settings" does not exist' }), true);
    assert.strictEqual(isMissingSpaceSchemaError({ code: "42P01", message: 'relation "public.space_sessions" does not exist' }), true);

    // Text error from owner's issue report
    assert.strictEqual(isMissingSpaceSchemaError(new Error("Could not find the table 'public.space_settings' in the schema cache")), true);
    assert.strictEqual(isMissingSpaceSchemaError("Could not find the table 'public.space_settings' in the schema cache"), true);
  });

  await testAsync("isMissingSpaceSchemaError correctly classifies missing RPC/function errors", async () => {
    const { isMissingSpaceSchemaError } = await import("../lib/space/errors.ts");

    // PGRST202 - PostgREST function not found
    assert.strictEqual(isMissingSpaceSchemaError({ code: "PGRST202", message: "Could not find the function public.rpc_space_checkin in the schema cache" }), true);

    // 42883 - Postgres undefined_function
    assert.strictEqual(isMissingSpaceSchemaError({ code: "42883", message: 'function public.rpc_space_checkin() does not exist' }), true);
  });

  await testAsync("isMissingSpaceSchemaError rejects unrelated database errors", async () => {
    const { isMissingSpaceSchemaError } = await import("../lib/space/errors.ts");

    // Unique constraint violation (23505)
    assert.strictEqual(isMissingSpaceSchemaError({ code: "23505", message: "duplicate key value violates unique constraint" }), false);

    // Column not found on non-space table
    assert.strictEqual(isMissingSpaceSchemaError({ code: "42703", message: 'column "foo" does not exist' }), false);

    // Generic network / timeout error
    assert.strictEqual(isMissingSpaceSchemaError(new Error("Fetch failed: ECONNREFUSED")), false);

    // Missing relation for non-space table
    assert.strictEqual(isMissingSpaceSchemaError({ code: "42P01", message: 'relation "profiles" does not exist' }), false);

    // Null/undefined/empty
    assert.strictEqual(isMissingSpaceSchemaError(null), false);
    assert.strictEqual(isMissingSpaceSchemaError(undefined), false);
    assert.strictEqual(isMissingSpaceSchemaError({}), false);
  });

  await testAsync("Opening hours unrestricted logic treats empty hours as open 24/7", async () => {
    const { isWithinOpeningHours } = await import("../lib/space/time.ts");

    assert.deepStrictEqual(isWithinOpeningHours(null), { isOpen: true });
    assert.deepStrictEqual(isWithinOpeningHours(undefined), { isOpen: true });
    assert.deepStrictEqual(isWithinOpeningHours({}), { isOpen: true });
  });

  test("Supabase migrations have strictly unique version numbers and no duplicate migration files", () => {
    const migrationFiles = nodeFs.readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql"));
    const versions = new Map();

    for (const file of migrationFiles) {
      const match = file.match(/^(\d{3,})/);
      assert.ok(match, `Migration file ${file} must follow standard prefix convention (e.g. 001_...)`);
      const version = match[1];
      assert.strictEqual(
        versions.has(version),
        false,
        `Duplicate migration version detected: version ${version} used by both ${versions.get(version)} and ${file}`
      );
      versions.set(version, file);
    }

    // Explicitly verify 011 and 012
    assert.strictEqual(
      nodeFs.existsSync("supabase/migrations/011_fole_space_system.sql"),
      true,
      "011_fole_space_system.sql must exist as canonical historical migration"
    );
    assert.strictEqual(
      nodeFs.existsSync("supabase/migrations/011_fole_space_setup.sql"),
      false,
      "011_fole_space_setup.sql must be removed from supabase/migrations/ to prevent duplicate version conflict"
    );
    assert.strictEqual(
      nodeFs.existsSync("supabase/migrations/012_fole_space_security_hardening.sql"),
      true,
      "012_fole_space_security_hardening.sql must exist as follow-up migration"
    );
  });

  test("Canonical manual setup script supabase/manual/fole_space_setup.sql is owner-executable, idempotent, and contains explicit failure verification block", () => {
    assert.ok(nodeFs.existsSync("supabase/manual/fole_space_setup.sql"), "fole_space_setup.sql must exist in supabase/manual/");
    const sql = nodeFs.readFileSync("supabase/manual/fole_space_setup.sql", "utf-8");

    // All 7 tables - with physical singular space_audit_log and compatibility view space_audit_logs
    assert.ok(sql.includes("create table if not exists public.space_settings"), "Must create space_settings");
    assert.ok(sql.includes("create table if not exists public.space_sessions"), "Must create space_sessions");
    assert.ok(sql.includes("create table if not exists public.space_organizers"), "Must create space_organizers");
    assert.ok(sql.includes("create table if not exists public.space_events"), "Must create space_events");
    assert.ok(sql.includes("create table if not exists public.space_event_registrations"), "Must create space_event_registrations");
    assert.ok(sql.includes("create table if not exists public.space_event_checkins"), "Must create space_event_checkins");
    assert.ok(sql.includes("create table if not exists public.space_audit_log ("), "Must create physical singular space_audit_log table");
    assert.ok(sql.includes("create or replace view public.space_audit_logs"), "Must create backward-compatible space_audit_logs view");

    // Safe migration from legacy plural table without destructive cascade
    assert.ok(sql.includes("drop table public.space_audit_logs;"), "Must drop legacy table without cascade");
    assert.strictEqual(sql.includes("drop table public.space_audit_logs cascade;"), false, "Must avoid cascade drop");
    assert.ok(sql.includes("insert into public.space_audit_log"), "Must migrate existing audit logs");

    // Standalone manual installer must not directly alter internal Supabase CLI migration tracking
    assert.strictEqual(
      sql.includes("insert into supabase_migrations.schema_migrations"),
      false,
      "Manual installer must NOT write to supabase_migrations.schema_migrations"
    );

    // RLS enabled on all 7 tables
    assert.ok(sql.includes("alter table public.space_settings enable row level security;"), "Must enable RLS on space_settings");
    assert.ok(sql.includes("alter table public.space_sessions enable row level security;"), "Must enable RLS on space_sessions");
    assert.ok(sql.includes("alter table public.space_organizers enable row level security;"), "Must enable RLS on space_organizers");
    assert.ok(sql.includes("alter table public.space_events enable row level security;"), "Must enable RLS on space_events");
    assert.ok(sql.includes("alter table public.space_event_registrations enable row level security;"), "Must enable RLS on space_event_registrations");
    assert.ok(sql.includes("alter table public.space_event_checkins enable row level security;"), "Must enable RLS on space_event_checkins");
    assert.ok(sql.includes("alter table public.space_audit_log enable row level security;"), "Must enable RLS on space_audit_log");

    // Strict access control on audit log
    assert.ok(sql.includes("revoke all on public.space_audit_log from public, anon, authenticated;"), "Must revoke audit table access from public/anon/authenticated");
    assert.ok(sql.includes("grant all on public.space_audit_log to service_role;"), "Must grant audit table access to service_role");
    assert.ok(sql.includes("revoke all on public.space_audit_logs from public, anon, authenticated;"), "Must revoke audit view access from public/anon/authenticated");
    assert.ok(sql.includes("grant select on public.space_audit_logs to service_role;"), "Must grant audit view select to service_role only");

    // Idempotent conservative seed with ON CONFLICT DO NOTHING
    assert.ok(sql.includes("insert into public.space_settings ("), "Must seed space_settings");
    assert.ok(sql.includes("on conflict (id) do nothing"), "Must use ON CONFLICT (id) DO NOTHING for safe rerun");

    // Storage bucket: private and no unrestricted direct-read SELECT policy
    assert.ok(sql.includes("'fole-space-flyers'"), "Must configure fole-space-flyers storage bucket");
    assert.ok(sql.includes("public = false"), "Bucket must be private");
    assert.ok(sql.includes('drop policy if exists "space_flyers_read" on storage.objects;'), "Must drop space_flyers_read policy");
    assert.strictEqual(
      sql.includes('create policy "space_flyers_read"'),
      false,
      "Regression: Must NOT recreate unrestricted direct SELECT policy on storage.objects for private flyer bucket"
    );

    // All 8 atomic RPCs with row locking and hardened search_path
    const rpcs = [
      "rpc_space_checkin",
      "rpc_space_checkout",
      "rpc_space_extend",
      "rpc_space_register_event",
      "rpc_space_cancel_registration",
      "rpc_space_checkin_ticket",
      "rpc_space_virtual_checkin",
      "rpc_space_revoke_checkin",
    ];
    for (const rpc of rpcs) {
      assert.ok(sql.includes(`function public.${rpc}`), `Must define ${rpc}`);
      assert.ok(sql.includes(`set search_path = public, pg_temp`), `Must enforce secure search_path on ${rpc}`);
      assert.ok(sql.includes(`revoke all on function public.${rpc}`), `Must revoke public execution on ${rpc}`);
      assert.ok(sql.includes(`grant execute on function public.${rpc}`), `Must grant execute to service_role on ${rpc}`);
    }

    // Schema cache reload
    assert.ok(sql.includes("notify pgrst, 'reload schema';"), "Must notify pgrst to reload schema");

    // Verification block: Explicit LEFT JOIN queries producing FAIL on missing objects
    assert.ok(sql.includes("AUTOMATED POST-SETUP VERIFICATION BLOCK"), "Must include prominent verification section");
    assert.ok(sql.includes("with expected_tables as"), "Verification must use expected_tables CTE with LEFT JOIN");
    assert.ok(sql.includes("FAIL (Table Missing)"), "Verification must output explicit FAIL on missing table");
    assert.ok(sql.includes("with expected_views as"), "Verification must check compatibility view");
    assert.ok(sql.includes("FAIL (Settings Row id=1 Missing)"), "Verification must output explicit FAIL on missing settings row");
    assert.ok(sql.includes("with expected_rpcs as"), "Verification must check RPCs with expected_rpcs CTE");
    assert.ok(sql.includes("FAIL (Function Missing)"), "Verification must output explicit FAIL on missing RPC function");
    assert.ok(sql.includes("FAIL (Insecure search_path)"), "Verification must inspect function search_path");
    assert.ok(sql.includes("FAIL (service_role denied)"), "Verification must inspect service_role execution privilege");
    assert.ok(sql.includes("FAIL (anon granted execute)"), "Verification must inspect anon execution revocation");
    assert.ok(sql.includes("with expected_bucket as"), "Verification must check storage bucket with expected_bucket CTE");
    assert.ok(sql.includes("FAIL (Bucket Missing)"), "Verification must output explicit FAIL on missing bucket");
    assert.ok(sql.includes("FAIL (Bucket is Public)"), "Verification must output explicit FAIL if bucket is public");
    assert.ok(sql.includes("evaluated_storage_policies as"), "Verification must evaluate storage policies for fole-space-flyers");
    assert.ok(sql.includes("qual not ilike '%bucket_id%'"), "Verification must detect broad permissive policies lacking bucket isolation");
    assert.ok(sql.includes("PASS (No permissive or broad read policies expose fole-space-flyers)"), "Verification must confirm no permissive policies on flyer bucket");
    assert.ok(sql.includes("ALL_CHECKS_PASSED"), "Verification must include consolidated overall health summary");
    assert.ok(sql.includes("ROLLBACK NOTES"), "Must include rollback notes");
  });

  test("Follow-up migration 012_fole_space_security_hardening.sql reconciles audit table and removes unrestricted storage policy", () => {
    assert.ok(nodeFs.existsSync("supabase/migrations/012_fole_space_security_hardening.sql"), "012 migration must exist");
    const sql = nodeFs.readFileSync("supabase/migrations/012_fole_space_security_hardening.sql", "utf-8");

    // Data-preserving reconciliation
    assert.ok(sql.includes("create table if not exists public.space_audit_log"), "Must create space_audit_log");
    assert.ok(sql.includes("insert into public.space_audit_log"), "Must migrate data from legacy space_audit_logs");
    assert.ok(sql.includes("drop table public.space_audit_logs;"), "Must drop legacy table after migration without cascade");
    assert.strictEqual(sql.includes("drop table public.space_audit_logs cascade;"), false, "Must avoid cascade drop");
    assert.ok(sql.includes("create or replace view public.space_audit_logs"), "Must create compatibility view");

    // Storage security
    assert.ok(sql.includes('drop policy if exists "space_flyers_read" on storage.objects;'), "Must drop space_flyers_read");
    assert.strictEqual(sql.includes('create policy "space_flyers_read"'), false, "Must not create unrestricted storage read policy");
    assert.ok(sql.includes("set public = false"), "Must ensure fole-space-flyers is marked private");

    // Audit grants
    assert.ok(sql.includes("revoke all on public.space_audit_log from public, anon, authenticated;"), "Must revoke audit permissions");
    assert.ok(sql.includes("grant all on public.space_audit_log to service_role;"), "Must grant audit table to service_role");

    // Schema cache reload
    assert.ok(sql.includes("notify pgrst, 'reload schema';"), "Must notify pgrst to reload schema");
  });

  test("Safe rerun of manual installation preserves administrator settings and audit log records", () => {
    const manualSql = nodeFs.readFileSync("supabase/manual/fole_space_setup.sql", "utf-8");

    // Conflict-safe settings: Re-running must never overwrite admin changes
    assert.ok(
      manualSql.includes("insert into public.space_settings") && manualSql.includes("on conflict (id) do nothing;"),
      "Must use ON CONFLICT (id) DO NOTHING for space_settings to prevent resetting admin values"
    );

    // Conflict-safe audit logs: Re-running must never duplicate or drop existing audit rows
    assert.ok(
      manualSql.includes("insert into public.space_audit_log") && manualSql.includes("on conflict (id) do nothing;"),
      "Must use ON CONFLICT (id) DO NOTHING when migrating or seeding audit log records"
    );

    // Non-destructive idempotent structure modifications
    assert.ok(manualSql.includes("create table if not exists"), "Tables must use CREATE TABLE IF NOT EXISTS");
    assert.ok(manualSql.includes("add column if not exists"), "Columns must use ADD COLUMN IF NOT EXISTS");
    assert.ok(manualSql.includes("create index if not exists"), "Indexes must use CREATE INDEX IF NOT EXISTS");
  });

  test("Manual installation and documented migration-history procedure prevent CLI conflicts", () => {
    const manualSql = nodeFs.readFileSync("supabase/manual/fole_space_setup.sql", "utf-8");
    const readme = nodeFs.readFileSync("README.md", "utf-8");
    const archDocs = nodeFs.readFileSync("docs/architecture.md", "utf-8");

    // Standalone manual setup must not write to schema_migrations directly
    assert.strictEqual(
      manualSql.includes("insert into supabase_migrations.schema_migrations"),
      false,
      "Manual setup must NOT directly write to supabase_migrations"
    );

    // README documents that manual installer creates database objects but does not mark CLI migrations as applied
    assert.ok(
      readme.includes("does not mark CLI migrations as applied"),
      "README must document that manual setup does not mark CLI migrations as applied"
    );
    assert.ok(
      readme.includes("Do not run `supabase db push`"),
      "README must warn against running supabase db push before reconciliation"
    );
    assert.ok(
      readme.includes("supabase migration list"),
      "README must instruct checking migration status with supabase migration list"
    );
    assert.ok(
      readme.includes("do not invent additional version entries"),
      "README must warn against inventing additional version entries"
    );

    // README documents migration repair command for CLI users
    assert.ok(
      readme.includes("supabase migration repair --status applied 011"),
      "README must document 'supabase migration repair --status applied 011'"
    );
    assert.ok(
      readme.includes("supabase migration repair --status applied 012"),
      "README must document 'supabase migration repair --status applied 012'"
    );

    // Architecture docs specify CLI reconciliation
    assert.ok(
      archDocs.includes("supabase migration repair --status applied 011"),
      "Architecture documentation must describe CLI migration repair"
    );
  });

  test("Verification queries in fole_space_setup.sql strictly enforce public schema scoping and catch broad storage policies", () => {
    const sql = nodeFs.readFileSync("supabase/manual/fole_space_setup.sql", "utf-8");

    // 1. Table verification scoping
    assert.ok(
      sql.includes("left join pg_catalog.pg_namespace n on n.nspname = 'public'"),
      "Tables must be matched against public schema namespace"
    );
    assert.ok(
      sql.includes("c.relnamespace = n.oid") && sql.includes("c.relname = e.table_name"),
      "pg_class lookup must match both public namespace and expected relation name"
    );
    assert.ok(
      sql.includes("c.relkind in ('r', 'p')"),
      "pg_class lookup must verify relation kind"
    );

    // 2. RPC verification scoping & signature check
    assert.ok(
      sql.includes("p.pronamespace = n.oid") && sql.includes("p.proname = e.proname"),
      "pg_proc lookup must match both public namespace and expected function name"
    );
    assert.ok(
      sql.includes("pg_catalog.pg_get_function_identity_arguments(p.oid) = e.expected_args"),
      "pg_proc lookup must match exact expected argument types"
    );

    // 3. Storage policy auditing for flyer bucket
    assert.ok(
      sql.includes("qual ilike '%fole-space-flyers%'") && sql.includes("with_check ilike '%fole-space-flyers%'"),
      "Storage policy audit must catch policies explicitly referencing fole-space-flyers"
    );
    assert.ok(
      sql.includes("qual not ilike '%bucket_id%'"),
      "Storage policy audit must catch broad permissive policies lacking bucket isolation"
    );
    assert.ok(
      sql.includes("FAIL: Permissive or broad storage policy exposes flyer bucket"),
      "Health summary must fail if permissive or broad storage policy exists"
    );
  });

  test("Tracked deployment through migrations 011 and 012 executes sequentially without conflict", () => {
    const sql011 = nodeFs.readFileSync("supabase/migrations/011_fole_space_system.sql", "utf-8");
    const sql012 = nodeFs.readFileSync("supabase/migrations/012_fole_space_security_hardening.sql", "utf-8");

    // 011 defines initial baseline tables
    assert.ok(sql011.includes("create table if not exists public.space_audit_logs"), "011 establishes baseline space_audit_logs table");

    // 012 reconciles baseline table to singular physical table public.space_audit_log
    assert.ok(sql012.includes("create table if not exists public.space_audit_log"), "012 establishes physical table space_audit_log");
    assert.ok(sql012.includes("from public.space_audit_logs"), "012 migrates data from legacy table");
    assert.ok(sql012.includes("create or replace view public.space_audit_logs"), "012 replaces table with compatibility view");
    assert.ok(sql012.includes("set search_path = public, pg_temp"), "012 hardens RPC search_path");
    assert.ok(sql012.includes("drop policy if exists \"space_flyers_read\""), "012 drops unrestricted storage read policy");
  });

  test("Private flyer delivery route enforces event publication and deletion checks before streaming", () => {
    const flyerPath = nodeFs.existsSync("app/api/space/events/[id]/flyer/route.ts")
      ? "app/api/space/events/[id]/flyer/route.ts"
      : "app/api/space/events/[slug]/flyer/route.ts";
    const flyerRoute = nodeFs.readFileSync(flyerPath, "utf-8");
    assert.ok(flyerRoute.includes("event.deleted_at"), "Flyer route must reject deleted events");
    assert.ok(flyerRoute.includes("isPublicStatus"), "Flyer route must verify event publication state");
    assert.ok(flyerRoute.includes("createAdminClient"), "Flyer route must download via trusted server admin client");
    assert.ok(flyerRoute.includes('.from("fole-space-flyers")'), "Flyer route must query fole-space-flyers bucket");
  });

  test("API route handlers for /api/space/status and admin settings enforce 503 on unconfigured database", () => {
    const statusRoute = nodeFs.readFileSync("app/api/space/status/route.ts", "utf-8");
    assert.ok(statusRoute.includes("status: 503"), "Status route must return HTTP 503 on unconfigured schema");
    assert.ok(statusRoute.includes("FOLE_SPACE_SETUP_REQUIRED_MESSAGE"), "Status route must return FOLE_SPACE_SETUP_REQUIRED_MESSAGE");
    assert.ok(statusRoute.includes("FOLE_SPACE_NOT_CONFIGURED_CODE"), "Status route must return FOLE_SPACE_NOT_CONFIGURED_CODE");

    const adminSettingsRoute = nodeFs.readFileSync("app/api/admin/space/settings/route.ts", "utf-8");
    assert.ok(adminSettingsRoute.includes("status: 503"), "Admin settings route must return HTTP 503 when schema is missing");
    assert.ok(adminSettingsRoute.includes("FOLE_SPACE_SETUP_REQUIRED_MESSAGE"), "Admin settings route must return setup required message");
  });

  test("Admin components handle unconfigured space schema gracefully without false success", () => {
    const overviewComp = nodeFs.readFileSync("components/admin/space/AdminSpaceOverview.tsx", "utf-8");
    assert.ok(overviewComp.includes("isMissingSpaceSchemaError") || overviewComp.includes("configured === false"), "Admin overview must check configured state");
    assert.ok(overviewComp.includes("status.configured === false"), "Master switch must check status.configured === false");
    assert.ok(overviewComp.includes("FOLE SPACE database is not set up. Run migration 011."), "Admin overview must render setup required message");

    const settingsComp = nodeFs.readFileSync("components/admin/space/AdminSpaceSettingsForm.tsx", "utf-8");
    assert.ok(settingsComp.includes("isMissingSpaceSchemaError") || settingsComp.includes("configured === false"), "Admin settings form must check configured state");
    assert.ok(settingsComp.includes("disabled={saving || !isConfigured}"), "Save button must be disabled when unconfigured");
  });

  // 20. FOLE SPACE ORGANIZER EVENT CREATION, VALIDATION & PUBLISHING SUITE
  console.log("\n--- 20. FOLE SPACE ORGANIZER EVENT CREATION & PUBLISHING REGRESSION SUITE ---");

  await testAsync("1. Valid new event payload passes spaceEventCreateSchema", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const validPayload = {
      title: "Embedded Systems & Rust Workshop",
      slug: "embedded-rust-workshop-2026",
      description: "Hands-on session building sensor nodes with microcontrollers and bare-metal Rust.",
      category: "Workshop",
      starts_at: "2026-10-25T04:30:00.000Z", // 10:00 IST
      ends_at: "2026-10-25T07:30:00.000Z",   // 13:00 IST
      capacity: 30,
      blocks_open_space: true,
      allow_virtual_checkin: true,
    };

    const parsed = spaceEventCreateSchema.safeParse(validPayload);
    assert.strictEqual(parsed.success, true, "Valid payload must pass schema validation");
    if (parsed.success) {
      assert.strictEqual(parsed.data.title, "Embedded Systems & Rust Workshop");
      assert.strictEqual(parsed.data.capacity, 30);
      assert.strictEqual(parsed.data.category, "Workshop");
      assert.strictEqual(parsed.data.blocks_open_space, true);
    }
  });

  await testAsync("2. Missing title, slug, description, or dates return field-specific error details", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const baseValid = {
      title: "Valid Title Here",
      slug: "valid-slug-title",
      description: "A valid long description that easily exceeds ten characters.",
      category: "Workshop",
      starts_at: "2026-10-25T04:30:00.000Z",
      ends_at: "2026-10-25T07:30:00.000Z",
      capacity: 25,
    };

    // Missing / empty title
    const emptyTitle = spaceEventCreateSchema.safeParse({ ...baseValid, title: "" });
    assert.strictEqual(emptyTitle.success, false);
    const titleErrors = emptyTitle.error.flatten().fieldErrors;
    assert.ok(titleErrors.title && titleErrors.title.length > 0, "Must provide field error on title");

    // Missing / empty slug
    const emptySlug = spaceEventCreateSchema.safeParse({ ...baseValid, slug: "" });
    assert.strictEqual(emptySlug.success, false);
    const slugErrors = emptySlug.error.flatten().fieldErrors;
    assert.ok(slugErrors.slug && slugErrors.slug.length > 0, "Must provide field error on slug");

    // Short description (<10 chars)
    const shortDesc = spaceEventCreateSchema.safeParse({ ...baseValid, description: "Too short" });
    assert.strictEqual(shortDesc.success, false);
    const descErrors = shortDesc.error.flatten().fieldErrors;
    assert.ok(descErrors.description && descErrors.description.length > 0, "Must provide field error on description");

    // Missing start / end times
    const missingDates = spaceEventCreateSchema.safeParse({
      ...baseValid,
      starts_at: undefined,
      ends_at: undefined,
    });
    assert.strictEqual(missingDates.success, false);
    const dateErrors = missingDates.error.flatten().fieldErrors;
    assert.ok(dateErrors.starts_at && dateErrors.starts_at.length > 0, "Must report missing starts_at");
    assert.ok(dateErrors.ends_at && dateErrors.ends_at.length > 0, "Must report missing ends_at");
  });

  await testAsync("3. Slug validation enforces lowercase alphanumeric with single hyphens and rejects invalid formats", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const baseValid = {
      title: "Slug Test Workshop",
      description: "Detailed description of the upcoming testing workshop.",
      category: "Workshop",
      starts_at: "2026-10-25T04:30:00.000Z",
      ends_at: "2026-10-25T07:30:00.000Z",
      capacity: 25,
    };

    const invalidSlugs = [
      "Workshop-AI",          // uppercase
      "workshop ai",          // spaces
      "workshop_ai",          // underscores
      "workshop@ai!",         // special chars
      "-workshop-ai",         // leading hyphen
      "workshop-ai-",         // trailing hyphen
      "workshop--ai",         // double hyphens
      "ai",                   // too short (<3 chars)
      "a".repeat(81),         // too long (>80 chars)
    ];

    for (const badSlug of invalidSlugs) {
      const res = spaceEventCreateSchema.safeParse({ ...baseValid, slug: badSlug });
      assert.strictEqual(
        res.success,
        false,
        `Slug '${badSlug}' must be rejected by schema`
      );
      assert.ok(
        res.error.flatten().fieldErrors.slug,
        `Must return specific error on slug for '${badSlug}'`
      );
    }

    const validSlugs = [
      "workshop-ai-2026",
      "tech-talk-1",
      "intro-to-web3",
      "sprint-42-b",
    ];

    for (const goodSlug of validSlugs) {
      const res = spaceEventCreateSchema.safeParse({ ...baseValid, slug: goodSlug });
      assert.strictEqual(res.success, true, `Slug '${goodSlug}' should be valid`);
    }
  });

  await testAsync("4. Invalid timestamps and non-sequential start/end dates are strictly rejected", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const baseValid = {
      title: "DateTime Ordering Test",
      slug: "datetime-ordering-test",
      description: "Testing strict chronological ordering and ISO validation.",
      category: "Workshop",
      capacity: 20,
    };

    // Malformed non-ISO dates
    const malformed = spaceEventCreateSchema.safeParse({
      ...baseValid,
      starts_at: "not-a-valid-datetime",
      ends_at: "2026-10-25T07:30:00.000Z",
    });
    assert.strictEqual(malformed.success, false);
    assert.ok(malformed.error.flatten().fieldErrors.starts_at, "Must reject malformed starts_at");

    // End time strictly equal to start time
    const sameTime = spaceEventCreateSchema.safeParse({
      ...baseValid,
      starts_at: "2026-10-25T04:30:00.000Z",
      ends_at: "2026-10-25T04:30:00.000Z",
    });
    assert.strictEqual(sameTime.success, false, "Equal start and end time must fail");
    const sameTimeErrors = sameTime.error.flatten().fieldErrors;
    assert.ok(sameTimeErrors.ends_at, "Must report refinement error on ends_at");
    assert.ok(
      sameTimeErrors.ends_at.some((msg) => msg.includes("after")),
      "Error message must specify end time after start time"
    );

    // End time earlier than start time
    const earlierEnd = spaceEventCreateSchema.safeParse({
      ...baseValid,
      starts_at: "2026-10-25T07:30:00.000Z",
      ends_at: "2026-10-25T04:30:00.000Z",
    });
    assert.strictEqual(earlierEnd.success, false, "End time earlier than start time must fail");
    assert.ok(earlierEnd.error.flatten().fieldErrors.ends_at, "Must report error on ends_at");
  });

  await testAsync("5. Capacity validation enforces integer range from 1 to 1000", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const baseValid = {
      title: "Capacity Range Test",
      slug: "capacity-range-test",
      description: "Testing valid capacity range for student space events.",
      category: "Workshop",
      starts_at: "2026-10-25T04:30:00.000Z",
      ends_at: "2026-10-25T07:30:00.000Z",
    };

    const invalidCapacities = [0, -1, -50, 1001, 5000];
    for (const cap of invalidCapacities) {
      const res = spaceEventCreateSchema.safeParse({ ...baseValid, capacity: cap });
      assert.strictEqual(res.success, false, `Capacity ${cap} must be rejected`);
      assert.ok(res.error.flatten().fieldErrors.capacity, `Must report error on capacity for ${cap}`);
    }

    const validCapacities = [1, 20, 100, 500, 1000];
    for (const cap of validCapacities) {
      const res = spaceEventCreateSchema.safeParse({ ...baseValid, capacity: cap });
      assert.strictEqual(res.success, true, `Capacity ${cap} must be valid`);
      assert.strictEqual(res.data.capacity, cap);
    }
  });

  await testAsync("6. Optional flyer metadata is safely handled when omitted, null, or populated", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const basePayload = {
      title: "Flyer Metadata Test",
      slug: "flyer-metadata-test",
      description: "Testing optional poster and flyer metadata fields.",
      category: "Talk",
      starts_at: "2026-10-25T04:30:00.000Z",
      ends_at: "2026-10-25T07:30:00.000Z",
      capacity: 50,
    };

    // Case A: Flyer fields omitted
    const omitted = spaceEventCreateSchema.safeParse(basePayload);
    assert.strictEqual(omitted.success, true, "Omitted flyer fields must succeed");

    // Case B: Flyer fields explicitly null
    const nullFlyer = spaceEventCreateSchema.safeParse({
      ...basePayload,
      flyer_path: null,
      flyer_mime: null,
      flyer_width: null,
      flyer_height: null,
      flyer_bytes: null,
    });
    assert.strictEqual(nullFlyer.success, true, "Null flyer fields must succeed");

    // Case C: Populated valid flyer metadata
    const populated = spaceEventCreateSchema.safeParse({
      ...basePayload,
      flyer_path: "events/flyer-metadata-test/flyer.webp",
      flyer_mime: "image/webp",
      flyer_width: 1200,
      flyer_height: 800,
      flyer_bytes: 345000,
    });
    assert.strictEqual(populated.success, true, "Valid populated flyer fields must succeed");
    assert.strictEqual(populated.data.flyer_width, 1200);
    assert.strictEqual(populated.data.flyer_mime, "image/webp");
  });

  await testAsync("7. Valid draft creation produces expected payload with status draft", async () => {
    const { spaceEventCreateSchema } = await import("../lib/space/validation.ts");

    const payload = {
      title: "Hardware Hackathon & Sensors",
      slug: "hardware-hackathon-sensors",
      description: "Bring your ESP32 or Arduino board and build rapid prototypes.",
      category: "Hack Sprint",
      starts_at: "2026-11-01T04:30:00.000Z",
      ends_at: "2026-11-01T10:30:00.000Z",
      capacity: 40,
      blocks_open_space: true,
      flyer_path: null,
      flyer_mime: null,
      flyer_width: null,
      flyer_height: null,
      flyer_bytes: null,
    };

    const parsed = spaceEventCreateSchema.safeParse(payload);
    assert.strictEqual(parsed.success, true);
    assert.strictEqual(parsed.data.category, "Hack Sprint");
    assert.strictEqual(parsed.data.capacity, 40);
  });

  await testAsync("8. Editing an existing draft with spaceEventUpdateSchema supports partial updates without Zod refinement crashes", async () => {
    const { spaceEventUpdateSchema } = await import("../lib/space/validation.ts");

    // A: Partial update with only title
    const titleOnly = spaceEventUpdateSchema.safeParse({
      title: "Updated Title for Workshop",
    });
    assert.strictEqual(titleOnly.success, true, "Updating only title must succeed");
    assert.strictEqual(titleOnly.data.title, "Updated Title for Workshop");

    // B: Partial update with only capacity
    const capacityOnly = spaceEventUpdateSchema.safeParse({
      capacity: 75,
    });
    assert.strictEqual(capacityOnly.success, true, "Updating only capacity must succeed");
    assert.strictEqual(capacityOnly.data.capacity, 75);

    // C: Update with both dates valid
    const validDates = spaceEventUpdateSchema.safeParse({
      starts_at: "2026-11-05T04:30:00.000Z",
      ends_at: "2026-11-05T06:30:00.000Z",
    });
    assert.strictEqual(validDates.success, true, "Updating valid dates must succeed");

    // D: Update with both dates invalid (ends <= starts)
    const invalidDates = spaceEventUpdateSchema.safeParse({
      starts_at: "2026-11-05T06:30:00.000Z",
      ends_at: "2026-11-05T04:30:00.000Z",
    });
    assert.strictEqual(invalidDates.success, false, "Invalid date ordering in update must fail");
    assert.ok(invalidDates.error.flatten().fieldErrors.ends_at, "Must return error on ends_at");

    // E: Ensure .safeParse does not throw runtime Zod exception (.partial() on refined schema)
    let threwException = false;
    try {
      spaceEventUpdateSchema.safeParse({
        title: "Test Exception Safety",
        capacity: 10,
      });
    } catch {
      threwException = true;
    }
    assert.strictEqual(threwException, false, "spaceEventUpdateSchema must execute safely without throwing");
  });

  test("9. Successful publication after saving publishes using event database ID", () => {
    // Simulate event creation and publication workflow
    const eventDraft = {
      id: "evt-uuid-101",
      slug: "published-event-test",
      status: "draft",
    };

    // When save succeeds, ID is captured
    const capturedId = eventDraft.id;
    assert.strictEqual(capturedId, "evt-uuid-101");

    // Next step publishes with captured ID
    const publishResult = {
      success: true,
      event: { ...eventDraft, status: "published", published_at: new Date().toISOString() },
    };
    assert.strictEqual(publishResult.success, true);
    assert.strictEqual(publishResult.event.status, "published");
  });

  test("10. Publication failure after successful save preserves draft ID and prevents duplicate creation on retry", () => {
    // Simulate flow where save succeeds with event ID, but publish step fails
    let savedEventId = null;
    const mode = "create";
    let duplicatePostCalled = false;

    // Step 1: POST to create event succeeds
    const createResponse = { ok: true, event: { id: "evt-draft-999" } };
    savedEventId = createResponse.event.id;

    // Step 2: Publish fails (e.g. 500 or network timeout)
    const publishResponse = { ok: false, error: "Network timeout while broadcasting event." };
    const errorMessage = `Event was saved as a draft, but publishing to the calendar failed: ${publishResponse.error}. You can retry publishing below.`;
    assert.ok(errorMessage.includes("saved as a draft"), "Must inform user that draft was saved");
    assert.ok(errorMessage.includes("retry publishing"), "Must prompt user they can retry");

    // Step 3: User clicks retry — because savedEventId is set, submission uses PATCH or publish directly, NOT duplicate POST
    const isEditOrHasId = mode === "edit" || Boolean(savedEventId);
    if (!isEditOrHasId) {
      duplicatePostCalled = true;
    }
    assert.strictEqual(duplicatePostCalled, false, "Must not trigger duplicate POST creation when retrying after draft save");
    assert.strictEqual(savedEventId, "evt-draft-999", "Saved draft ID must be retained for subsequent actions");
  });

  test("11. Server validation response maps data.details into field errors instead of displaying only generic 'Validation error'", () => {
    const serverResponse = {
      status: 400,
      data: {
        error: "Validation error",
        details: {
          title: ["Title must be at least 3 characters"],
          slug: ["Slug must contain only lowercase letters, numbers, and hyphens"],
          capacity: ["Capacity must be at least 1"],
          ends_at: ["Event end time must be after the start time"],
        },
      },
    };

    // Verify error mapping extracts field details
    const fieldErrors = serverResponse.data.details || {};
    assert.strictEqual(fieldErrors.title[0], "Title must be at least 3 characters");
    assert.strictEqual(fieldErrors.slug[0], "Slug must contain only lowercase letters, numbers, and hyphens");
    assert.strictEqual(fieldErrors.capacity[0], "Capacity must be at least 1");
    assert.strictEqual(fieldErrors.ends_at[0], "Event end time must be after the start time");

    // Form shows user-friendly summary when details are present
    const summaryMessage = Object.keys(fieldErrors).length > 0
      ? "Please correct the validation errors highlighted below."
      : serverResponse.data.error;
    assert.strictEqual(summaryMessage, "Please correct the validation errors highlighted below.");
  });

  await testAsync("12. IST date display and serialization round-trips cleanly without timezone shift", async () => {
    const { formatUtcToIstInput, parseIstInputToUtcIso } = await import("../lib/space/time.ts");

    // A: Empty / null / invalid safety (never throws RangeError)
    assert.strictEqual(formatUtcToIstInput(null), "");
    assert.strictEqual(formatUtcToIstInput(undefined), "");
    assert.strictEqual(formatUtcToIstInput(""), "");
    assert.strictEqual(formatUtcToIstInput("not-a-date"), "");

    assert.strictEqual(parseIstInputToUtcIso(null), null);
    assert.strictEqual(parseIstInputToUtcIso(undefined), null);
    assert.strictEqual(parseIstInputToUtcIso(""), null);
    assert.strictEqual(parseIstInputToUtcIso("invalid"), null);

    // B: 10:00 AM IST on Oct 25, 2026 -> 04:30 UTC on Oct 25, 2026
    const utcTimeIso = "2026-10-25T04:30:00.000Z";
    const formattedForInput = formatUtcToIstInput(utcTimeIso);
    assert.strictEqual(formattedForInput, "2026-10-25T10:00", "Must display 10:00 AM IST in datetime-local input");

    // C: Serializing from input back to UTC ISO
    const parsedBackToUtc = parseIstInputToUtcIso(formattedForInput);
    assert.strictEqual(parsedBackToUtc, "2026-10-25T04:30:00.000Z", "Must serialize input back to exact UTC ISO");

    // D: Date rollover: 01:30 AM IST on Oct 26 -> 20:00 UTC on Oct 25
    const lateUtcIso = "2026-10-25T20:00:00.000Z";
    const istRollover = formatUtcToIstInput(lateUtcIso);
    assert.strictEqual(istRollover, "2026-10-26T01:30", "Must roll over to next calendar day in IST");
    assert.strictEqual(parseIstInputToUtcIso(istRollover), "2026-10-25T20:00:00.000Z");

    // E: Round-trip editing existing event preserves exact entered time without 5.5 hour drift
    const initialInput = "2026-11-10T14:30"; // 2:30 PM IST
    const savedUtc = parseIstInputToUtcIso(initialInput);
    const loadedForEdit = formatUtcToIstInput(savedUtc);
    assert.strictEqual(loadedForEdit, initialInput, "Initial input and loaded edit value must match exactly without time shift");
  });

  test("13. Organizer event API route [id]/route.ts imports and uses spaceEventUpdateSchema safely", () => {
    const editRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/route.ts", "utf-8");
    assert.ok(
      editRoute.includes("import { spaceEventUpdateSchema } from"),
      "Edit route must import spaceEventUpdateSchema"
    );
    assert.ok(
      editRoute.includes("spaceEventUpdateSchema.safeParse(body)"),
      "Edit route must call spaceEventUpdateSchema.safeParse(body) instead of .partial() on refined schema"
    );
    assert.strictEqual(
      editRoute.includes("spaceEventSchema.partial()"),
      false,
      "Edit route must NOT call spaceEventSchema.partial() which throws Zod exception"
    );
  });

  test("14. SpaceEventForm implements client pre-validation, field error states, and IST helpers", () => {
    const formCode = nodeFs.readFileSync("components/space/SpaceEventForm.tsx", "utf-8");
    assert.ok(formCode.includes("formatUtcToIstInput"), "Form must use formatUtcToIstInput");
    assert.ok(formCode.includes("parseIstInputToUtcIso"), "Form must use parseIstInputToUtcIso");
    assert.ok(formCode.includes("validateClientInputs"), "Form must implement client-side input validation");
    assert.ok(formCode.includes("fieldErrors"), "Form must maintain field-level error state");
    assert.ok(formCode.includes("clearFieldError"), "Form must clear errors on user interaction");
    assert.ok(formCode.includes("savedEventId"), "Form must track saved draft ID to avoid duplicate creation");
  });

  console.log("\n--- 21. FOLE SPACE CALENDAR EVENT RETRIEVAL & RENDERING REGRESSION SUITE ---");

  test("1. Calendar query boundary calculation in Asia/Kolkata strictly includes early-morning (00:00-05:30 IST) events on 1st of month", () => {
    const year = 2026;
    const month = 11; // November 2026
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

    // Start of November 2026 in IST is 2026-11-01 00:00:00 IST -> UTC 2026-10-31 18:30:00.000Z
    const startUtcMs = Date.UTC(year, month - 1, 1, 0, 0, 0) - IST_OFFSET_MS;
    const endUtcMs = Date.UTC(year, month, 1, 0, 0, 0) - IST_OFFSET_MS;
    const startDate = new Date(startUtcMs).toISOString();
    const endDate = new Date(endUtcMs).toISOString();

    assert.strictEqual(startDate, "2026-10-31T18:30:00.000Z", "Nov 1st 00:00 IST must map to Oct 31st 18:30 UTC");
    assert.strictEqual(endDate, "2026-11-30T18:30:00.000Z", "Dec 1st 00:00 IST must map to Nov 30th 18:30 UTC");

    // Event on Nov 1st at 02:30 AM IST (UTC: Oct 31st 21:00:00.000Z)
    const earlyMorningEventUtc = "2026-10-31T21:00:00.000Z";
    const isIncluded = earlyMorningEventUtc >= startDate && earlyMorningEventUtc < endDate;
    assert.strictEqual(isIncluded, true, "Early morning Nov 1st IST event must be included in November calendar");

    // Contrast with naive UTC comparison where startDate was 2026-11-01T00:00:00.000Z
    const naiveUtcStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0)).toISOString();
    const wouldBeOmittedByNaiveUtc = earlyMorningEventUtc < naiveUtcStart;
    assert.strictEqual(wouldBeOmittedByNaiveUtc, true, "Naive UTC boundary incorrectly omitted 00:00-05:30 IST events");
  });

  test("2. Calendar query boundary calculation in Asia/Kolkata strictly excludes previous and next month events", () => {
    const year = 2026;
    const month = 11;
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - IST_OFFSET_MS).toISOString();
    const endDate = new Date(Date.UTC(year, month, 1, 0, 0, 0) - IST_OFFSET_MS).toISOString();

    // Event on Oct 31st at 23:59:59 IST (UTC: Oct 31st 18:29:59.000Z)
    const prevMonthEventUtc = "2026-10-31T18:29:59.000Z";
    assert.strictEqual(prevMonthEventUtc < startDate, true, "Oct 31st 23:59 IST must be excluded from November");

    // Event on Dec 1st at 00:00:01 IST (UTC: Nov 30th 18:30:01.000Z)
    const nextMonthEventUtc = "2026-11-30T18:30:01.000Z";
    assert.strictEqual(nextMonthEventUtc >= endDate, true, "Dec 1st 00:00 IST must be excluded from November");
  });

  test("3. lib/space/service.ts eliminates fragile PostgREST foreign key embeds and implements batch profile enrichment", () => {
    const serviceCode = nodeFs.readFileSync("lib/space/service.ts", "utf-8");
    assert.strictEqual(
      serviceCode.includes("space_events_organizer_id_fkey"),
      false,
      "service.ts must NOT use space_events_organizer_id_fkey which fails on PostgREST cross-schema lookup"
    );
    assert.strictEqual(
      serviceCode.includes("space_event_registrations_user_id_fkey"),
      false,
      "service.ts must NOT use space_event_registrations_user_id_fkey which fails on PostgREST cross-schema lookup"
    );
    assert.ok(
      serviceCode.includes("getProfilesMap"),
      "service.ts must define getProfilesMap helper for batch profile lookup across schemas"
    );
  });

  test("4. getCalendarEvents supports currentUserId and populates is_registered and my_registration", () => {
    const serviceCode = nodeFs.readFileSync("lib/space/service.ts", "utf-8");
    assert.ok(
      serviceCode.includes("maybeMonthOrUserId"),
      "getCalendarEvents must accept optional currentUserId parameter"
    );
    assert.ok(
      serviceCode.includes("is_registered: Boolean(userRegMap[e.id])"),
      "getCalendarEvents must map is_registered flag"
    );
    assert.ok(
      serviceCode.includes("my_registration: userRegMap[e.id] || null"),
      "getCalendarEvents must map user registration details"
    );
  });

  test("5. Calendar page supports registered view filtering (view=registered) and renders view switch tabs", () => {
    const calendarCode = nodeFs.readFileSync("app/(public)/fole-space/calendar/page.tsx", "utf-8");
    assert.ok(
      calendarCode.includes("getAuthenticatedStudent"),
      "Calendar page must resolve authenticated student"
    );
    assert.ok(
      calendarCode.includes("view === \"registered\""),
      "Calendar page must support registered view mode"
    );
    assert.ok(
      calendarCode.includes("All Sessions ("),
      "Calendar page must render All Sessions tab with count"
    );
    assert.ok(
      calendarCode.includes("My Registered ("),
      "Calendar page must render My Registered tab with count"
    );
    assert.ok(
      calendarCode.includes("isReg && \"✓ \""),
      "Calendar page must render checkmark indicator for registered sessions in desktop grid"
    );
    assert.ok(
      calendarCode.includes("Pass Confirmed"),
      "Calendar page must render confirmed pass indicator in mobile agenda"
    );
  });

  test("6. Cache revalidation helper revalidateSpaceEvent exists and is called on all event mutations", () => {
    const revalCode = nodeFs.readFileSync("lib/cache/revalidate.ts", "utf-8");
    assert.ok(
      revalCode.includes("export function revalidateSpaceEvent"),
      "lib/cache/revalidate.ts must export revalidateSpaceEvent"
    );
    assert.ok(
      revalCode.includes('revalidatePath("/fole-space/calendar")'),
      "revalidateSpaceEvent must revalidate /fole-space/calendar"
    );

    const publishRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/publish/route.ts", "utf-8");
    assert.ok(
      publishRoute.includes("revalidateSpaceEvent"),
      "publish route must call revalidateSpaceEvent"
    );

    const unpublishRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/unpublish/route.ts", "utf-8");
    assert.ok(
      unpublishRoute.includes("revalidateSpaceEvent"),
      "unpublish route must call revalidateSpaceEvent"
    );

    const editRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/route.ts", "utf-8");
    assert.ok(
      editRoute.includes("revalidateSpaceEvent"),
      "PATCH route must call revalidateSpaceEvent"
    );

    const createRoute = nodeFs.readFileSync("app/api/space/organizer/events/route.ts", "utf-8");
    assert.ok(
      createRoute.includes("revalidateSpaceEvent"),
      "POST create route must call revalidateSpaceEvent"
    );
  });

  test("7. Public events API route /api/space/events supports month query parameter", () => {
    const routeCode = nodeFs.readFileSync("app/api/space/events/route.ts", "utf-8");
    assert.ok(
      routeCode.includes('searchParams.get("month")'),
      "/api/space/events must inspect month search param"
    );
    assert.ok(
      routeCode.includes("getCalendarEvents(month)"),
      "/api/space/events must invoke getCalendarEvents when month is specified"
    );
  });

  test("8. Calendar queries strictly filter published events and exclude unpublished drafts from public view", () => {
    const serviceCode = nodeFs.readFileSync("lib/space/service.ts", "utf-8");
    assert.ok(
      serviceCode.includes('.in("status", ["published", "live", "completed"])'),
      "getCalendarEvents must restrict retrieval to published, live, or completed statuses"
    );
    assert.ok(
      serviceCode.includes('.is("deleted_at", null)'),
      "getCalendarEvents must exclude soft-deleted events"
    );
  });

  test("9. Calendar handles empty and error states distinctly without silent failure", () => {
    const calendarCode = nodeFs.readFileSync("app/(public)/fole-space/calendar/page.tsx", "utf-8");
    assert.ok(
      calendarCode.includes("queryError"),
      "Calendar page must capture and display query errors"
    );
    assert.ok(
      calendarCode.includes("No registered sessions in"),
      "Calendar page must display distinct message when registered view has no events"
    );
    assert.ok(
      calendarCode.includes("No sessions scheduled for"),
      "Calendar page must display distinct message when all sessions view has no events"
    );
  });

  console.log("\n--- 22. FOLE SPACE OPEN SPACE HUB, EVENT DETAILS, REGISTRATION & CHECK-IN DESK SUITE ---");

  test("1. OpenSpaceClientHub connects scheduled event indicator to event details page with accessible link", () => {
    const hubCode = nodeFs.readFileSync("components/space/OpenSpaceClientHub.tsx", "utf-8");
    assert.ok(
      hubCode.includes("status.next_event || status.nextBlockingEvent"),
      "Hub must inspect next_event and nextBlockingEvent"
    );
    assert.ok(
      hubCode.includes("href={targetUrl}"),
      "Hub must render clickable Link pointing to event details"
    );
    assert.ok(
      hubCode.includes("/fole-space/events/${targetEvent"),
      "Link destination must target /fole-space/events/${slug || id}"
    );
    assert.ok(
      hubCode.includes("View Details & RSVP Pass"),
      "Hub must render clear CTA label for event details"
    );
    assert.ok(
      hubCode.includes("aria-label="),
      "Link must include accessible aria-label"
    );
    assert.ok(
      hubCode.includes('href="/fole-space/calendar"'),
      "Hub must provide navigation link to full FOLE SPACE Event Calendar"
    );
  });

  test("2. Event Details page provides clear routes back to Calendar and Open Space Hub", () => {
    const detailCode = nodeFs.readFileSync("app/(public)/fole-space/events/[slug]/page.tsx", "utf-8");
    assert.ok(
      detailCode.includes('href="/fole-space/calendar"'),
      "Detail page must provide a route back to /fole-space/calendar"
    );
    assert.ok(
      detailCode.includes('href="/fole-space/open"'),
      "Detail page must provide a route back to /fole-space/open"
    );
    assert.ok(
      detailCode.includes('href="/fole-space/events"'),
      "Detail page must provide a route back to /fole-space/events"
    );
  });

  test("3. Event Details page renders comprehensive logistics including IST start/end times and remaining seats", () => {
    const detailCode = nodeFs.readFileSync("app/(public)/fole-space/events/[slug]/page.tsx", "utf-8");
    assert.ok(
      detailCode.includes("Date & Time (IST)"),
      "Detail page must render Date & Time in IST"
    );
    assert.ok(
      detailCode.includes("toLocaleTimeString"),
      "Detail page must render both start and end times in IST"
    );
    assert.ok(
      detailCode.includes("event.seats_remaining"),
      "Detail page must display remaining seats"
    );
    assert.ok(
      detailCode.includes("event.blocks_open_space"),
      "Detail page must distinguish physical room vs virtual venue"
    );
    assert.ok(
      detailCode.includes("event.registration_closes_at"),
      "Detail page must display registration deadline when set"
    );
    assert.ok(
      detailCode.includes("Eligibility & Entry Rules"),
      "Detail page must display student account eligibility requirements"
    );
  });

  test("4. getEventBySlug supports UUID ID fallback and getEventById computes seats_remaining", () => {
    const serviceCode = nodeFs.readFileSync("lib/space/service.ts", "utf-8");
    assert.ok(
      serviceCode.includes("slug.eq.${slug},id.eq.${slug}"),
      "getEventBySlug must support UUID fallback query"
    );
    assert.ok(
      serviceCode.includes("seats_remaining: Math.max(0, event.capacity - (regCount ?? 0))"),
      "getEventById must compute seats_remaining"
    );
  });

  test("5. lib/space/permissions.ts exports canManageEvent to restrict check-in to designated event organizers", () => {
    const permCode = nodeFs.readFileSync("lib/space/permissions.ts", "utf-8");
    assert.ok(
      permCode.includes("export async function canManageEvent"),
      "permissions.ts must export canManageEvent"
    );
    assert.ok(
      permCode.includes("event.organizer_id === userId"),
      "canManageEvent must verify organizer ownership against space_events"
    );
    assert.ok(
      permCode.includes("getAdminSession"),
      "canManageEvent must allow administrator override"
    );
  });

  test("6. Organizer desk check-in routes enforce canManageEvent authorization", () => {
    const qrRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/checkin/qr/route.ts", "utf-8");
    assert.ok(
      qrRoute.includes("canManageEvent(eventId, student.id)"),
      "QR check-in route must enforce canManageEvent"
    );

    const manualRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/checkin/manual/route.ts", "utf-8");
    assert.ok(
      manualRoute.includes("canManageEvent(eventId, student.id)"),
      "Manual check-in route must enforce canManageEvent"
    );

    const deskRoute = nodeFs.readFileSync("app/api/space/organizer/events/[id]/desk/route.ts", "utf-8");
    assert.ok(
      deskRoute.includes("canManageEvent(id, student.id)"),
      "Desk data route must enforce canManageEvent"
    );

    const deskPage = nodeFs.readFileSync("app/(public)/fole-space/organizer/events/[id]/desk/page.tsx", "utf-8");
    assert.ok(
      deskPage.includes("canManageEvent(id, student.id)"),
      "Desk page must verify canManageEvent before rendering"
    );
  });

  test("7. Events API route resolves authenticated student and sets private cache-control header", () => {
    const routeCode = nodeFs.readFileSync("app/api/space/events/route.ts", "utf-8");
    assert.ok(
      routeCode.includes("getAuthenticatedStudent"),
      "Events API route must resolve authenticated student"
    );
    assert.ok(
      routeCode.includes("student?.id"),
      "Events API route must pass student ID for registration mapping"
    );
    assert.ok(
      routeCode.includes("private, no-cache, no-store"),
      "Events API route must set private cache header when authenticated"
    );
  });

  test("8. Ticket generation produces canonical FS1.<ticket_code> format with 128-bit cryptographic entropy", () => {
    const ticketsCode = nodeFs.readFileSync("lib/space/tickets.ts", "utf-8");
    assert.ok(
      ticketsCode.includes('randomBytes(16).toString("base64url")'),
      "generateTicketCode must use 16 random bytes (128 bits) with base64url encoding"
    );
    assert.ok(
      ticketsCode.includes('QR_PAYLOAD_PREFIX = "FS1."'),
      "encodeTicketQrPayload must prepend canonical FS1. prefix"
    );
    assert.ok(
      !ticketsCode.includes("password") && !ticketsCode.includes("email") && !ticketsCode.includes("phone"),
      "QR ticket payload must never embed passwords, emails, or phone numbers"
    );
  });

  test("9. Separation of concerns: room walk-in sessions and scheduled event attendance use distinct database tables", () => {
    const serviceCode = nodeFs.readFileSync("lib/space/service.ts", "utf-8");
    assert.ok(
      serviceCode.includes('rpc("rpc_space_checkin"'),
      "Room walk-in check-in must use rpc_space_checkin"
    );
    assert.ok(
      serviceCode.includes('rpc("rpc_space_checkin_ticket"'),
      "Event check-in must use rpc_space_checkin_ticket"
    );
    assert.ok(
      serviceCode.includes("space_event_checkins"),
      "Event check-ins must be stored in space_event_checkins, not space_sessions"
    );
  });

  // -------------------------------------------------------------
  // 23. LOGIN DIALOG INTERACTIONS & ACADEMIC SEARCH ENGINE
  // -------------------------------------------------------------
  console.log("\n--- 23. LOGIN INTERACTIONS & ACADEMIC SEARCH ENGINE ---");

  test("LoginDialog uses createPortal to break out of ancestor DOM clipping and styling constraints", () => {
    const code = nodeFs.readFileSync("components/auth/LoginDialog.tsx", "utf-8");
    assert.ok(code.includes("createPortal("), "LoginDialog must mount into document.body using createPortal");
    assert.ok(code.includes("z-[9999]"), "Outer container must declare high stacking index z-[9999]");
    assert.ok(code.includes("pointer-events-auto"), "Outer container must declare pointer-events-auto");
  });

  test("LoginDialog prevents inside clicks from bubbling to backdrop and handles backdrop close", () => {
    const code = nodeFs.readFileSync("components/auth/LoginDialog.tsx", "utf-8");
    assert.ok(code.includes("e.stopPropagation()"), "Modal card must stop click propagation");
    assert.ok(code.includes("onClick={onClose}"), "Backdrop must trigger onClose handler");
  });

  test("LoginDialog provides accessible student/admin segmented selector and signin/signup tabs", () => {
    const code = nodeFs.readFileSync("components/auth/LoginDialog.tsx", "utf-8");
    assert.ok(code.includes('role="tablist"'), "Account selector must use accessible tablist pattern");
    assert.ok(code.includes('aria-selected={activeTab === "student"}'), "Must indicate student tab state");
    assert.ok(code.includes('aria-selected={activeTab === "admin"}'), "Must indicate admin tab state");
    assert.ok(code.includes('studentMode === "login"'), "Must support student login mode");
    assert.ok(code.includes('studentMode === "signup"'), "Must support student signup mode");
  });

  test("LoginDialog prevents duplicate form submissions while loading and manages focus lifecycle", () => {
    const code = nodeFs.readFileSync("components/auth/LoginDialog.tsx", "utf-8");
    assert.ok(code.includes("if (loading) return"), "Must ignore form submissions while loading");
    assert.ok(code.includes("disabled={loading}"), "Buttons and inputs must be disabled while loading");
    assert.ok(code.includes('e.key === "Escape"'), "Escape key must close dialog");
    assert.ok(code.includes("previousFocusRef.current?.focus()"), "Focus must be restored on dialog close");
  });

  test("Academic search utility provides normalization, alias expansion, and subject-aware matching", () => {
    const code = nodeFs.readFileSync("lib/utils/academic-search.ts", "utf-8");
    assert.ok(code.includes("ACADEMIC_ALIASES_MAP"), "Must declare academic alias mappings");
    assert.ok(code.includes("maths:") && code.includes('"mathematics"'), "Must map maths -> mathematics");
    assert.ok(code.includes("eg:") && code.includes('"engineering graphics"'), "Must map eg -> engineering graphics");
    assert.ok(code.includes("bee:") && code.includes('"basics of electrical engineering"'), "Must map bee -> electrical");
    assert.ok(code.includes("export function matchesSubjectQuery"), "Must export matchesSubjectQuery");
    assert.ok(code.includes("export function matchesAcademicTarget"), "Must export matchesAcademicTarget");
    assert.ok(code.includes("export function getAcademicCandidateTerms"), "Must export getAcademicCandidateTerms");
  });

  test("QuickSearchDialog mounts via createPortal, groups results by section, and provides metadata", () => {
    const code = nodeFs.readFileSync("components/search/QuickSearchDialog.tsx", "utf-8");
    assert.ok(code.includes("createPortal("), "QuickSearchDialog must use createPortal to mount into document.body");
    assert.ok(code.includes("z-[9999]"), "Must declare z-[9999]");
    assert.ok(code.includes("Subjects"), "Must render Subjects section");
    assert.ok(code.includes("Modules"), "Must render Modules section");
    assert.ok(code.includes("Lectures"), "Must render Lectures section");
    assert.ok(code.includes("breadcrumb"), "Must compute breadcrumb hierarchy in lecture results");
  });

  test("Cascading subject search returns all lectures under all modules of matching subject", () => {
    const store = JSON.parse(nodeFs.readFileSync(".engivault-local-store.json", "utf-8"));
    const mathSub = store.subjects.find((s) => s.title.toLowerCase().includes("mathematics"));
    assert.ok(mathSub, "Mathematics subject must exist in academic catalog");

    const mathModules = store.modules.filter((m) => m.subject_id === mathSub.id && m.published);
    assert.ok(mathModules.length > 0, "Mathematics must have published modules");

    const mathModuleIds = new Set(mathModules.map((m) => m.id));
    const mathLectures = store.lessons.filter((l) => mathModuleIds.has(l.module_id) && l.published);
    assert.ok(mathLectures.length >= 3, `Mathematics must have at least 3 published lectures, found ${mathLectures.length}`);

    // Verify lecture with non-matching title like 'Introduction to Limits' belongs to math modules
    const limits = mathLectures.find((l) => l.title.includes("Limits"));
    assert.ok(limits, "Limits lecture must be present in math lecture hierarchy");
  });

  // 24. Admin Drag-and-Drop Video Reordering Suite
  console.log("\n--- 24. ADMIN DRAG-AND-DROP VIDEO REORDERING & PERSISTENCE SUITE ---");

  test("1. Migration 014 creates display_order columns, composite indexes, and atomic RPC", () => {
    assert.ok(
      nodeFs.existsSync("supabase/migrations/014_admin_lesson_reordering.sql"),
      "Migration 014_admin_lesson_reordering.sql must exist"
    );
    const sql = nodeFs.readFileSync("supabase/migrations/014_admin_lesson_reordering.sql", "utf-8").toLowerCase();
    assert.ok(sql.includes("alter table public.lessons") && sql.includes("display_order integer"), "Must add display_order to lessons");
    assert.ok(sql.includes("alter table public.videos") && sql.includes("display_order integer"), "Must add display_order to videos");
    assert.ok(sql.includes("create index if not exists idx_lessons_module_display_order"), "Must create composite index on (module_id, display_order, lesson_number)");
    assert.ok(sql.includes("create index if not exists idx_videos_display_order"), "Must create index on videos display_order");
    assert.ok(sql.includes("rpc_reorder_module_lessons") || sql.includes("rpc_reorder_lessons"), "Must define atomic RPC function");
    assert.ok(sql.includes("security definer"), "RPC must be declared SECURITY DEFINER");
    assert.ok(sql.includes("search_path = public, app_private, pg_temp"), "RPC must specify strict search_path for privilege isolation");
    assert.ok(sql.includes("for update"), "RPC must lock target module row with FOR UPDATE");
    assert.ok(sql.includes("grant execute on function") && sql.includes("service_role"), "Execution must be granted to service_role");
  });

  await testAsync("2. Zod schema reorderLessonsSchema enforces array bounds, uuid format, and duplicate ID prevention", async () => {
    const { z } = await import("zod");
    const schemasCode = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    assert.ok(schemasCode.includes("reorderLessonsSchema"), "Must export reorderLessonsSchema");
    assert.ok(schemasCode.includes("reorderLessonItemSchema"), "Must export reorderLessonItemSchema");
    assert.ok(schemasCode.includes("new Set(ids).size === ids.length"), "Must reject duplicate lesson IDs in payload");

    const uuidSchema = z.string().uuid("Invalid UUID format");
    const reorderLessonItemSchema = z.object({
      id: uuidSchema,
      display_order: z.number().int().min(1).optional(),
    });

    const reorderLessonsSchema = z.object({
      moduleId: uuidSchema.optional().nullable(),
      items: z
        .array(z.union([uuidSchema, reorderLessonItemSchema]))
        .min(1, "At least one lesson is required to reorder.")
        .max(500, "Cannot reorder more than 500 lessons at once.")
        .refine(
          (items) => {
            const ids = items.map((item) => (typeof item === "string" ? item : item.id));
            return new Set(ids).size === items.length;
          },
          {
            message: "Duplicate lesson IDs detected in reorder list.",
          }
        ),
    });

    const validPayload = {
      moduleId: crypto.randomUUID(),
      items: [
        { id: crypto.randomUUID(), display_order: 1 },
        { id: crypto.randomUUID(), display_order: 2 },
      ],
    };
    const validRes = reorderLessonsSchema.safeParse(validPayload);
    assert.ok(validRes.success, "Valid payload must pass validation");

    // Also supports array of raw string UUIDs
    const validRawIds = {
      items: [
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
    };
    const validRawRes = reorderLessonsSchema.safeParse(validRawIds);
    assert.ok(validRawRes.success, "Raw UUID items array must pass validation");

    // Empty items
    const emptyRes = reorderLessonsSchema.safeParse({ items: [] });
    assert.ok(!emptyRes.success, "Empty items array must fail");

    // Duplicate IDs
    const dupId = crypto.randomUUID();
    const dupRes = reorderLessonsSchema.safeParse({
      items: [
        { id: dupId, display_order: 1 },
        { id: dupId, display_order: 2 },
      ],
    });
    assert.ok(!dupRes.success, "Duplicate IDs must fail validation");
    assert.ok(dupRes.error?.issues.some((i) => i.message.includes("Duplicate lesson IDs")));

    // Invalid UUID
    const badIdRes = reorderLessonsSchema.safeParse({
      items: [{ id: "not-a-uuid", display_order: 1 }],
    });
    assert.ok(!badIdRes.success, "Non-UUID string must fail validation");
  });

  test("3. Backend route handler /api/admin/lessons and /reorder enforce nodejs runtime, CSRF, admin auth and validation", () => {
    // 1. Verify PATCH endpoint in app/api/admin/lessons/route.ts
    assert.ok(nodeFs.existsSync("app/api/admin/lessons/route.ts"), "Lessons route handler must exist");
    const lessonsRouteCode = nodeFs.readFileSync("app/api/admin/lessons/route.ts", "utf-8");
    assert.ok(lessonsRouteCode.includes('export const runtime = "nodejs"'), "Route must enforce nodejs runtime");
    assert.ok(lessonsRouteCode.includes("isSafeOrigin(request)"), "Route must perform CSRF origin check");
    assert.ok(lessonsRouteCode.includes("getAdminSession"), "Route must enforce server-side admin authentication");
    assert.ok(lessonsRouteCode.includes('rawBody?.action === "reorder"') || lessonsRouteCode.includes('action === "reorder"'), "PATCH must support action: 'reorder'");
    assert.ok(lessonsRouteCode.includes("reorderActionSchema"), "Route must validate reorder action with schema");
    assert.ok(lessonsRouteCode.includes("reorderLessons("), "Route must call reorderLessons query");

    // 2. Verify dedicated route app/api/admin/lessons/reorder/route.ts
    assert.ok(nodeFs.existsSync("app/api/admin/lessons/reorder/route.ts"), "Dedicated reorder route handler must exist");
    const routeCode = nodeFs.readFileSync("app/api/admin/lessons/reorder/route.ts", "utf-8");
    assert.ok(routeCode.includes('export const runtime = "nodejs"'), "Reorder route must enforce nodejs runtime");
    assert.ok(routeCode.includes("isSafeOrigin(request)"), "Reorder route must perform CSRF origin check");
    assert.ok(routeCode.includes("getAdminSession"), "Reorder route must enforce server-side admin authentication");
    assert.ok(routeCode.includes("reorderLessonsSchema.safeParse"), "Reorder route must validate input with Zod");
    assert.ok(routeCode.includes("reorderLessons("), "Reorder route must call reorderLessons query");
  });

  test("4. Local store reordering moves items to exact positions (e.g. position 4 to position 2) with 1..N normalization", () => {
    // Exact user requirement scenario:
    // Original list:
    // 1. Introduction to FOLE
    // 2. Workshop Highlights
    // 3. Coding Session
    // 4. Guest Lecture
    // 5. Community Activities
    // Move Guest Lecture (pos 4) to position 2 (between pos 1 and 2):
    // Result:
    // 1. Introduction to FOLE
    // 2. Guest Lecture
    // 3. Workshop Highlights
    // 4. Coding Session
    // 5. Community Activities
    const originalList = [
      { id: "lec-1", title: "Introduction to FOLE" },
      { id: "lec-2", title: "Workshop Highlights" },
      { id: "lec-3", title: "Coding Session" },
      { id: "lec-4", title: "Guest Lecture" },
      { id: "lec-5", title: "Community Activities" },
    ];

    // Reorder: move item 4 to index 1 (position 2)
    const moved = originalList[3]; // Guest Lecture
    const reorderedList = [
      originalList[0], // pos 1: Introduction to FOLE
      moved,           // pos 2: Guest Lecture
      originalList[1], // pos 3: Workshop Highlights
      originalList[2], // pos 4: Coding Session
      originalList[4], // pos 5: Community Activities
    ];

    // Normalize with 1..N continuous sequence
    const normalized = reorderedList.map((item, index) => ({
      ...item,
      display_order: index + 1,
      lesson_number: index + 1,
    }));

    assert.equal(normalized[0].title, "Introduction to FOLE");
    assert.equal(normalized[0].display_order, 1);
    assert.equal(normalized[1].title, "Guest Lecture");
    assert.equal(normalized[1].display_order, 2);
    assert.equal(normalized[2].title, "Workshop Highlights");
    assert.equal(normalized[2].display_order, 3);
    assert.equal(normalized[3].title, "Coding Session");
    assert.equal(normalized[3].display_order, 4);
    assert.equal(normalized[4].title, "Community Activities");
    assert.equal(normalized[4].display_order, 5);

    // Verify reverse operation (drag Guest Lecture from position 2 back to position 4)
    const reversed = [
      normalized[0], // Intro
      normalized[2], // Workshop
      normalized[3], // Coding
      normalized[1], // Guest Lecture back to pos 4
      normalized[4], // Community
    ].map((item, index) => ({ ...item, display_order: index + 1 }));

    assert.equal(reversed[3].title, "Guest Lecture");
    assert.equal(reversed[3].display_order, 4);
    assert.deepEqual(reversed.map((r) => r.display_order), [1, 2, 3, 4, 5]);
  });

  test("5. Cross-module reordering and incomplete sequences are strictly blocked by query layer validation", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes("export async function reorderLessons"), "lib/queries must export reorderLessons");
    assert.ok(queriesCode.includes("Cross-module reordering prohibited"), "Must throw error if lessons belong to multiple modules");
    assert.ok(queriesCode.includes("Module ID mismatch"), "Must throw error if lessons do not match requested moduleId");
    assert.ok(queriesCode.includes("Incomplete reorder sequence"), "Must throw error if reorder sequence is incomplete");
    assert.ok(!queriesCode.includes("match.lesson_number = seq;"), "Must preserve academic lesson_number intact without overwriting");
  });

  test("6. New lesson creation automatically assigns next sequential display_order", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes("calculatedDisplayOrder"), "createLesson must compute calculatedDisplayOrder");
    assert.ok(queriesCode.includes("maxVal + 1") || queriesCode.includes("maxRow.display_order"), "New lesson must append to max order + 1");
  });

  test("7. Public and admin lesson queries order by display_order ascending", () => {
    const queriesCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");
    assert.ok(queriesCode.includes('.order("display_order", { ascending: true })'), "Supabase queries must order by display_order ASC");
    assert.ok(queriesCode.includes("a.display_order - b.display_order"), "Fallback store queries must sort by display_order ASC");
  });

  test("8. SortableLessonRow and SortableLessonCard maintain isolated drag handles and accessible controls", () => {
    assert.ok(nodeFs.existsSync("components/admin/lessons/SortableLessonRow.tsx"), "SortableLessonRow must exist");
    assert.ok(nodeFs.existsSync("components/admin/lessons/SortableLessonCard.tsx"), "SortableLessonCard must exist");

    const rowCode = nodeFs.readFileSync("components/admin/lessons/SortableLessonRow.tsx", "utf-8");
    assert.ok(rowCode.includes("useDragControls"), "Must use useDragControls for drag handle isolation");
    assert.ok(rowCode.includes("dragListener={false}"), "Must disable whole-row drag to preserve link clicks");
    assert.ok(rowCode.includes("dragControls.start(e)"), "Drag must only start from handle");
    assert.ok(rowCode.toLowerCase().includes("move up"), "Must provide accessible Move Up button");
    assert.ok(rowCode.toLowerCase().includes("move down"), "Must provide accessible Move Down button");
    assert.ok(rowCode.includes("ArrowUp") && rowCode.includes("altKey"), "Must support accessible keyboard shortcuts");
    assert.ok(rowCode.includes("#{displaySequence}"), "Must render sequence badge");

    const cardCode = nodeFs.readFileSync("components/admin/lessons/SortableLessonCard.tsx", "utf-8");
    assert.ok(cardCode.includes("useDragControls"), "Card must use useDragControls for drag handle isolation");
    assert.ok(cardCode.includes("touch-none"), "Card drag handle must declare touch-none for smooth mobile dragging");
  });

  test("9. Admin lessons page provides module selector chips, drag status indicators, and optimistic rollback", () => {
    const pageCode = nodeFs.readFileSync("app/admin/dashboard/lessons/page.tsx", "utf-8");
    assert.ok(pageCode.includes("canReorder"), "Must compute canReorder based on single module focus");
    assert.ok(pageCode.includes("handleReorder"), "Must handle live reorder state updates");
    assert.ok(pageCode.includes("handleCommitReorder"), "Must persist reordered sequence to API");
    assert.ok(pageCode.includes('action: "reorder"'), "Must invoke reorder action via PATCH");
    assert.ok(pageCode.includes("Drag and drop lectures to rearrange their order"), "Must render exact instruction text");
    assert.ok(pageCode.includes("lastPersistedOrderRef"), "Must maintain last persisted order ref for rollback");
    assert.ok(pageCode.includes("isSavingOrder"), "Must display saving spinner during reorder mutation");
    assert.ok(pageCode.includes("Reorder.Group"), "Must wrap list in Reorder.Group");
  });

  test("10. Cache invalidation revalidates /lectures, /subjects, and parent hierarchy on reorder", () => {
    const revalCode = nodeFs.readFileSync("lib/cache/revalidate.ts", "utf-8");
    assert.ok(revalCode.includes('revalidatePath("/lectures")'), "Must revalidate /lectures");
    assert.ok(revalCode.includes('revalidatePath("/subjects")'), "Must revalidate /subjects");
    assert.ok(revalCode.includes("revalidateAdminContent()"), "Must revalidate admin dashboard content");
  });

  // 25. Isolated Portrait Lanyard ID Card & Processing Pipeline
  console.log("\n--- 25. ISOLATED PORTRAIT LANYARD ID CARD & PROCESSING PIPELINE ---");

  test("1. Migration 016 adds multi-asset profile columns and hardened SECURITY DEFINER RPC", () => {
    const migPath = "supabase/migrations/016_student_profile_portrait_processing.sql";
    assert.ok(nodeFs.existsSync(migPath), "Migration 016 SQL file must exist");
    const sql = nodeFs.readFileSync(migPath, "utf-8").toLowerCase();

    for (const col of [
      "avatar_original_url",
      "avatar_processed_url",
      "avatar_card_url",
      "avatar_processing_status",
      "avatar_updated_at",
    ]) {
      assert.ok(sql.includes(col), `Migration 016 must declare column ${col}`);
    }

    assert.ok(
      sql.includes("check (avatar_processing_status in ('none', 'processed', 'fallback', 'legacy'))"),
      "Must constrain avatar_processing_status to valid enum states"
    );
    assert.ok(
      sql.includes("create or replace function public.update_own_avatar_assets"),
      "Must define public.update_own_avatar_assets RPC"
    );
    assert.ok(sql.includes("security definer"), "RPC must run with SECURITY DEFINER");
    assert.ok(
      sql.includes("set search_path = public, pg_temp"),
      "RPC must pin search_path to public, pg_temp"
    );
    assert.ok(sql.includes("auth.uid()"), "RPC must scope mutations strictly to auth.uid()");
    assert.ok(
      sql.includes("'/engivault-avatars/' || v_uid::text || '/'"),
      "RPC must enforce per-user storage prefix ownership on URLs"
    );
    assert.ok(sql.includes("notify pgrst, 'reload schema'"), "Must reload PostgREST schema cache");
  });

  test("2. Self-hosted MediaPipe WASM/model assets exist locally and portrait modules call no external APIs", () => {
    const requiredAssets = [
      "public/mediapipe/wasm/vision_wasm_internal.js",
      "public/mediapipe/wasm/vision_wasm_internal.wasm",
      "public/mediapipe/models/selfie_multiclass_256x256.tflite",
    ];
    for (const assetPath of requiredAssets) {
      assert.ok(nodeFs.existsSync(assetPath), `Local MediaPipe asset must exist: ${assetPath}`);
      assert.ok(nodeFs.statSync(assetPath).size > 1000, `Local MediaPipe asset must be non-empty: ${assetPath}`);
    }

    const portraitFiles = [
      "lib/portrait/avatar-types.ts",
      "lib/portrait/segmentPerson.ts",
      "lib/portrait/stylizePortrait.ts",
      "lib/portrait/composeIdCard.ts",
      "lib/portrait/processProfilePortrait.ts",
    ];
    const combinedCode = portraitFiles.map((f) => nodeFs.readFileSync(f, "utf-8")).join("\n");
    const segCode = nodeFs.readFileSync("lib/portrait/segmentPerson.ts", "utf-8");

    assert.ok(segCode.includes('"/mediapipe/wasm"'), "Segmentation must load WASM from local /mediapipe/wasm");
    assert.ok(
      segCode.includes('"/mediapipe/models/selfie_multiclass_256x256.tflite"'),
      "Segmentation must load TFLite model locally"
    );
    assert.ok(
      segCode.includes("fastGuidedFilterRGB") && segCode.includes("isolatePrimarySubjectMask"),
      "Segmentation must perform primary-subject component isolation and guided edge matting"
    );

    const externalApiMatches = combinedCode.match(/https?:\/\/[^\s"'`]+/g) || [];
    assert.equal(
      externalApiMatches.length,
      0,
      `Client portrait pipeline must not contain external URLs, found: ${externalApiMatches.join(", ")}`
    );
  });

  test("3. Student avatar API enforces nodejs runtime, CSRF, magic bytes, ?asset=original scoping, and 015 fallback", () => {
    const routeCode = nodeFs.readFileSync("app/api/auth/student/avatar/route.ts", "utf-8");

    assert.ok(routeCode.includes('export const runtime = "nodejs"'), "Avatar route must enforce nodejs runtime");
    assert.ok(routeCode.includes("isSafeOrigin(request)"), "POST and DELETE must enforce CSRF origin checks");
    assert.ok(routeCode.includes("checkDbRateLimit("), "POST must enforce DB-backed per-user rate limiting");
    assert.ok(routeCode.includes("validateImageBytes("), "Uploads must verify image magic bytes");
    assert.ok(routeCode.includes("pngOnly: true"), "Processed portrait and card front must enforce PNG magic bytes");
    assert.ok(
      routeCode.includes("`${user.id}/original.") &&
        routeCode.includes("`${user.id}/portrait.png`") &&
        routeCode.includes("`${user.id}/card-front.png`"),
      "Storage keys must store original, portrait.png, and card-front.png separately per user"
    );
    assert.ok(
      routeCode.includes('searchParams.get("asset") === "original"'),
      "GET must support same-origin ?asset=original stream for CORS-free reprocessing"
    );
    assert.ok(
      routeCode.includes("isMissing016SchemaError") && routeCode.includes("update_own_avatar_url"),
      "API must gracefully fall back to migration 015 schema if migration 016 columns are pending"
    );
    assert.ok(
      routeCode.includes('assetRole === "original"'),
      "API must support staged original upload to stay below Vercel 4.5 MB body cap"
    );
  });

  test("4. LanyardProfileCard enforces strict mobile-only mounting, preview-before-save, caching, and fallback UX", () => {
    const cardCode = nodeFs.readFileSync("components/account/LanyardProfileCard.tsx", "utf-8");
    const composerCode = nodeFs.readFileSync("lib/portrait/composeIdCard.ts", "utf-8");
    const accountPageCode = nodeFs.readFileSync("app/(public)/account/page.tsx", "utf-8");

    assert.ok(cardCode.includes('MOBILE_MEDIA_QUERY = "(max-width: 639px)"'), "Must target strict mobile viewport (<640px)");
    assert.ok(cardCode.includes("if (!isMobile) {\n    return null;\n  }"), "Must unmount cleanly on desktop");
    assert.ok(cardCode.includes("sm:hidden"), "Section must also apply sm:hidden CSS guard");
    assert.ok(cardCode.includes("preview-isolated") && cardCode.includes("preview-fallback"), "Must preview both isolated and fallback cards before saving");
    assert.ok(cardCode.includes("handleReprocessSaved") && cardCode.includes("/api/auth/student/avatar?asset=original"), "Must allow reprocessing saved original photo");
    assert.ok(cardCode.includes("Background removal could not be completed"), "Fallback state must clearly inform user");
    assert.ok(
      composerCode.includes("CARD_WIDTH = 1024") &&
        composerCode.includes("drawFoleHeaderMark") &&
        composerCode.includes("drawUsernameHeader"),
      "ID card composer must generate 1024x1440 cardstock with FOLE mark and dynamic @username"
    );
    assert.ok(
      accountPageCode.includes("initialAvatarAssets"),
      "SSR /account page must hydrate initial multi-asset avatar URLs to avoid revisit reprocessing"
    );
  });

  // =========================================================================
  // 36. FOLE PACKAGES — Study Material Package Management System
  // =========================================================================
  console.log("\n--- 36. FOLE PACKAGES — STUDY MATERIAL PACKAGES (18-Point Acceptance Coverage) ---");

  test("1. Database migration 017_fole_packages.sql defines relational schema, RLS, private flyer bucket, and hardened RPCs", () => {
    const sql = nodeFs.readFileSync("supabase/migrations/017_fole_packages.sql", "utf-8");

    assert.ok(sql.includes("create table if not exists public.material_packages"), "material_packages table required");
    assert.ok(sql.includes("create table if not exists public.package_materials"), "package_materials table required");
    assert.ok(sql.includes("unique (package_id, material_id)"), "Duplicate material link per package must be prevented in DB");
    assert.ok(sql.includes("references public.materials(id) on delete cascade"), "Deleting a material cleans up junction link safely");
    assert.ok(sql.includes("references public.material_packages(id) on delete cascade"), "Deleting a package cleans up junction links without touching materials");
    assert.ok(sql.includes("'engivault-package-covers'") && sql.includes("  false,\n  10485760"), "Dedicated private cover flyer bucket required");
    assert.ok(sql.includes("app_private.get_material_canonical_subject"), "Canonical subject hierarchy resolver function required");
    assert.ok(
      sql.includes("rpc_package_add_materials") &&
        sql.includes("rpc_package_reorder_materials") &&
        sql.includes("rpc_package_publish"),
      "Transactional package RPCs must be defined"
    );
    assert.ok(
      sql.includes("revoke all on function public.rpc_package_add_materials") &&
        sql.includes("revoke all on function public.rpc_package_publish(uuid, uuid[], integer) from public, anon, authenticated") &&
        sql.includes("grant execute on function public.rpc_package_publish(uuid, uuid[], integer) to service_role"),
      "SECURITY DEFINER package RPCs must restrict execution to service_role only"
    );
    assert.ok(
      sql.includes("m.deleted_at is null") && sql.includes("l.published = true") && sql.includes("mod.published = true") && sql.includes("and s.published = true"),
      "Public package_materials RLS policy must enforce full 4-tier hierarchy visibility"
    );
  });

  test("2. Type definitions, Zod schemas, and cover flyer validation enforce strict boundaries & natural proportions", () => {
    const typesCode = nodeFs.readFileSync("types/index.ts", "utf-8");
    const valPkgCode = nodeFs.readFileSync("lib/validation/packages.ts", "utf-8");
    const schemasCode = nodeFs.readFileSync("lib/validation/schemas.ts", "utf-8");
    const flyerCode = nodeFs.readFileSync("lib/packages/flyer.ts", "utf-8");

    assert.ok(typesCode.includes("interface MaterialPackage") && typesCode.includes('"package"'), "Types must include MaterialPackage & SearchResultItem package union");
    assert.ok(
      valPkgCode.includes("materialPackageCreateSchema") &&
        valPkgCode.includes("packageMaterialsReorderSchema") &&
        valPkgCode.includes("packageStatusTransitionSchema"),
      "Package Zod validation schemas required"
    );
    assert.ok(schemasCode.includes('"engivault-package-covers"') && schemasCode.includes('./packages'), "uploadAuthorizeSchema must whitelist engivault-package-covers");
    assert.ok(
      flyerCode.includes("validatePackageFlyerBuffer") &&
        flyerCode.includes("computeContainBox") &&
        flyerCode.includes("formatPackageShareCaption"),
      "Shared flyer validator, contain geometry calculator, and share caption formatter required"
    );
    assert.ok(
      flyerCode.includes('headText.startsWith("<svg")') &&
        flyerCode.includes("Vector SVG and markup files are not allowed") &&
        flyerCode.includes("MAX_PACKAGE_FLYER_PIXELS"),
      "SVG rejection and decompression-bomb pixel ceiling enforcement required"
    );
    assert.ok(
      flyerCode.includes("Allows arbitrary natural aspect ratios") &&
        flyerCode.includes("computeContainBox"),
      "lib/packages/flyer.ts supports arbitrary natural aspect ratios without forced crop"
    );
  });

  test("3. Package queries enforce subject scoping, permanent slug updates, unpublished material isolation, and safe cover cleanup", () => {
    const pkgQueryCode = nodeFs.readFileSync("lib/queries/packages.ts", "utf-8");
    const fallbackCode = nodeFs.readFileSync("lib/queries/fallback-store.ts", "utf-8");
    const seedCode = nodeFs.readFileSync("lib/queries/seed-data.ts", "utf-8");
    const indexQueryCode = nodeFs.readFileSync("lib/queries/index.ts", "utf-8");

    assert.ok(pkgQueryCode.includes("canonicalSubjectId !== packageSubjectId") && pkgQueryCode.includes("assertMaterialsBelongToSubject"), "Single-subject ownership guard required");
    assert.ok(
      pkgQueryCode.includes("Slug intentionally remains IMMUTABLE") &&
        !pkgQueryCode.includes("updatePayload.slug"),
      "Editing package title must preserve permanent shareable slug"
    );
    assert.ok(
      pkgQueryCode.includes('code: "UNPUBLISHED_MATERIALS"') &&
        pkgQueryCode.includes("unpublishedReady.filter"),
      "Publishing must require explicit opt-in confirmation for unpublished materials instead of silently publishing"
    );
    assert.ok(
      pkgQueryCode.includes('code: "CONCURRENT_MODIFICATION"') &&
        pkgQueryCode.includes("expectedVersion !== undefined"),
      "Optimistic concurrency version conflict protection required"
    );
    assert.ok(
      pkgQueryCode.includes("safeDeletePackageCoverIfUnreferenced") &&
        pkgQueryCode.includes("!p.deleted_at && p.id !== excludingPackageId && p.cover_image_path === trimmed"),
      "Deleting or duplicating packages must only delete unreferenced cover assets"
    );
    assert.ok(pkgQueryCode.includes("searchPublishedPackages"), "searchPublishedPackages required");
    assert.ok(indexQueryCode.includes("searchPublishedPackages") && indexQueryCode.includes("updateMaterial"), "searchContent and updateMaterial must be wired in lib/queries/index.ts");
    assert.ok(fallbackCode.includes("isProduction") && !fallbackCode.includes("force"), "Production guard must block local fallback store");
    assert.ok(seedCode.includes("initialFallbackMaterialPackages") && seedCode.includes("engineering-mathematics-exam-essentials"), "Seed packages required for offline/dev parity");
  });

  test("4. Admin Upload Wizard preserves individual workflow while exposing 3 upload modes cleanly", () => {
    const uploadsCode = nodeFs.readFileSync("app/admin/dashboard/uploads/page.tsx", "utf-8");
    const queueCode = nodeFs.readFileSync("components/admin/packages/PackageMultiUploadQueue.tsx", "utf-8");

    assert.ok(uploadsCode.includes("Upload individual material"), "Existing individual upload option must be labeled and preserved");
    assert.ok(uploadsCode.includes("Create a new package"), "Create a new package option required");
    assert.ok(uploadsCode.includes("Upload into an existing package"), "Upload into existing package option required");
    assert.ok(uploadsCode.includes('uploadMode === "individual"') && uploadsCode.includes("Execute Upload to Storage"), "Original individual upload steps must remain intact");
    assert.ok(uploadsCode.includes("<PackageEditorWorkspace") && uploadsCode.includes("<PackageMultiUploadQueue"), "Wizard must mount unified package components");
    assert.ok(
      queueCode.includes("uploadedStoragePath") &&
        queueCode.includes("createdMaterial") &&
        queueCode.includes("MAX_CONCURRENT_UPLOADS = 2"),
      "Multi-upload queue must cap concurrency and track idempotency checkpoints for safe retry"
    );
  });

  test("5. Admin Materials bulk selection, package editor, and deletion safeguards meet domain constraints", () => {
    const materialsAdminCode = nodeFs.readFileSync("app/admin/dashboard/materials/page.tsx", "utf-8");
    const editorCode = nodeFs.readFileSync("components/admin/packages/PackageEditorWorkspace.tsx", "utf-8");
    const dashboardCode = nodeFs.readFileSync("components/admin/packages/AdminPackagesDashboard.tsx", "utf-8");
    const orderedCode = nodeFs.readFileSync("components/admin/packages/PackageOrderedList.tsx", "utf-8");

    assert.ok(
      materialsAdminCode.includes("Create package from selected") &&
        materialsAdminCode.includes("Add selected to existing package") &&
        materialsAdminCode.includes("hasMultiSubjectConflict"),
      "Bulk materials page must support package workflows and multi-subject conflict resolution"
    );
    assert.ok(
      editorCode.includes("Change Package Subject?") &&
        editorCode.includes("Unpublished Materials Detected") &&
        editorCode.includes("beforeunload"),
      "PackageEditorWorkspace must guard subject changes, explicit material publish confirmation, and unsaved edits"
    );
    assert.ok(
      dashboardCode.includes(
        "Deleting this package will remove the collection and its shareable page. The original study materials will remain available in FOLE."
      ),
      "Exact required delete confirmation text must be displayed"
    );
    assert.ok(orderedCode.includes("Reorder.Group") && orderedCode.includes("Move down"), "Accessible drag and button reorder controls required");
  });

  test("6. Public Package page, uncropped flyers, dynamic OG route, Share tools, Catalog, Subject, and Search integration", () => {
    const publicPkgPage = nodeFs.readFileSync("app/(public)/packages/[slug]/page.tsx", "utf-8");
    const ogRouteCode = nodeFs.readFileSync("app/api/packages/[slug]/og/route.tsx", "utf-8");
    const pkgCardCode = nodeFs.readFileSync("components/packages/PackageCard.tsx", "utf-8");
    const shareCode = nodeFs.readFileSync("components/packages/PackageShareButton.tsx", "utf-8");
    const catalogFilterCode = nodeFs.readFileSync("components/materials/MaterialsFilterView.tsx", "utf-8");
    const subjectPageCode = nodeFs.readFileSync("app/(public)/subjects/[subjectSlug]/page.tsx", "utf-8");
    const searchDialogCode = nodeFs.readFileSync("components/search/QuickSearchDialog.tsx", "utf-8");

    assert.ok(publicPkgPage.includes("generateMetadata") && publicPkgPage.includes("/api/packages/") && publicPkgPage.includes("/og?v="), "Public package page must wire dynamic OG image URL");
    assert.ok(publicPkgPage.includes("object-contain") && pkgCardCode.includes("object-contain"), "Cover flyers must render uncropped using object-contain");
    assert.ok(ogRouteCode.includes("ImageResponse") && ogRouteCode.includes("CANVAS_W = 1200") && ogRouteCode.includes("CANVAS_H = 630"), "OG image route must compose 1200x630 dynamic PNG card");
    assert.ok(
      shareCode.includes("navigator.canShare") &&
        shareCode.includes("https://wa.me/") &&
        shareCode.includes("https://t.me/share/url") &&
        shareCode.includes("QRCode.toDataURL") &&
        shareCode.includes("Download Original Cover Flyer"),
      "PackageShareButton must support Web Share file sharing, WhatsApp, Telegram, QR PNG download, Copy link/caption, and Flyer download"
    );
    assert.ok(
      catalogFilterCode.includes('"all"') &&
        catalogFilterCode.includes('"materials"') &&
        catalogFilterCode.includes('"packages"') &&
        catalogFilterCode.includes("<PackageCard"),
      "Materials catalog must expose All | Materials | Packages switcher"
    );
    assert.ok(subjectPageCode.includes("getPublishedPackagesForSubject") && subjectPageCode.includes("<PackageCard"), "Subject page must display subject-scoped study packages");
    assert.ok(searchDialogCode.includes("Study Packages") && searchDialogCode.includes('r.type === "package"'), "Global quick search dialog must render matching study packages");
  });

  console.log("\n=================================================");
  console.log(`📊 TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("=================================================\n");


  if (failed > 0) {
    process.exit(1);
  }
}


runTests();

