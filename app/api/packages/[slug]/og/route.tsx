import { getPackageAccess, packageSignInRequired } from "@/lib/auth/package-access";
import React from "react";
import { ImageResponse } from "next/og";
import { NextRequest, NextResponse } from "next/server";
import { getPublishedPackageBySlug } from "@/lib/queries";
import { computeContainBox } from "@/lib/packages/flyer";
import { loadPackageCoverBytes } from "@/lib/packages/flyer-server";
import { formatFileSize } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

const CANVAS_W = 1200;
const CANVAS_H = 630;
const FLYER_BOX_W = 640;
const FLYER_BOX_H = 526;

function renderFallbackOgCard(input: {
  title: string;
  subjectLabel: string;
  countLabel: string;
  description: string;
}) {
  return new ImageResponse(
    (
      <div
        style={{
          width: CANVAS_W,
          height: CANVAS_H,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          backgroundColor: "#050908",
          color: "#FFFFFF",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: "rgba(0, 168, 107, 0.18)",
              border: "1px solid rgba(0, 229, 139, 0.45)",
              color: "#00E58B",
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: 1.5,
            }}
          >
            FOLE PACKAGES
          </div>
          {input.subjectLabel ? (
            <div
              style={{
                display: "flex",
                padding: "8px 16px",
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.08)",
                color: "#CBD5E1",
                fontSize: 20,
                fontWeight: 600,
              }}
            >
              {input.subjectLabel}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              lineHeight: 1.15,
              color: "#FFFFFF",
              maxWidth: 1020,
            }}
          >
            {input.title}
          </div>
          {input.description ? (
            <div
              style={{
                fontSize: 24,
                lineHeight: 1.4,
                color: "#94A3B8",
                maxWidth: 960,
              }}
            >
              {input.description}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 24,
            fontSize: 22,
            color: "#CBD5E1",
          }}
        >
          <span>{input.countLabel}</span>
          <span style={{ color: "#00E58B", fontWeight: 700 }}>
            FOLE — Free Open Learning &amp; Education
          </span>
        </div>
      </div>
    ),
    { width: CANVAS_W, height: CANVAS_H, headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * Generates a dynamic 1200x630 Open Graph social preview PNG for every published package.
 * Places the original arbitrary-ratio cover flyer inside a neutral FOLE-branded frame
 * using strict proportional contain-style scaling without cropping or distortion.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  if (!(await getPackageAccess())) return packageSignInRequired();

  const { slug } = await params;
  const pkg = await getPublishedPackageBySlug(slug);

  if (!pkg || pkg.status !== "published" || pkg.deleted_at) {
    return NextResponse.json({ error: "Package preview not available." }, { status: 404 });
  }

  const subjectLabel = [
    pkg.subject?.code,
    pkg.subject?.title,
    pkg.subject?.semester_number ? `Sem ${pkg.subject.semester_number}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const count = pkg.material_count ?? pkg.materials?.length ?? 0;
  const sizeStr = pkg.total_file_size > 0 ? ` • ${formatFileSize(pkg.total_file_size)}` : "";
  const countLabel = `${count} ${count === 1 ? "Study Material" : "Study Materials"}${sizeStr}`;
  const cleanDesc = (pkg.description || "Curated engineering notes and university resources.").slice(0, 140);

  const loaded = await loadPackageCoverBytes(pkg.cover_image_path);
  if (!loaded) {
    return renderFallbackOgCard({
      title: pkg.title,
      subjectLabel,
      countLabel,
      description: cleanDesc,
    });
  }

  const natW = pkg.cover_image_width || loaded.width || 1200;
  const natH = pkg.cover_image_height || loaded.height || 900;
  const fitted = computeContainBox(natW, natH, FLYER_BOX_W, FLYER_BOX_H);
  const dataUri = `data:${loaded.mimeType};base64,${loaded.buffer.toString("base64")}`;

  try {
    const res = new ImageResponse(
      (
        <div
          style={{
            width: CANVAS_W,
            height: CANVAS_H,
            display: "flex",
            flexDirection: "row",
            alignItems: "stretch",
            backgroundColor: "#050908",
            padding: 40,
            gap: 36,
          }}
        >
          {/* Left Metadata Column */}
          <div
            style={{
              width: 444,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "12px 4px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  padding: "7px 16px",
                  borderRadius: 999,
                  backgroundColor: "rgba(0, 168, 107, 0.16)",
                  border: "1px solid rgba(0, 229, 139, 0.4)",
                  color: "#00E58B",
                  fontSize: 17,
                  fontWeight: 800,
                  letterSpacing: 1.4,
                }}
              >
                FOLE PACKAGES
              </div>

              {subjectLabel ? (
                <div
                  style={{
                    fontSize: 19,
                    fontWeight: 700,
                    color: "#94A3B8",
                    lineHeight: 1.3,
                  }}
                >
                  {subjectLabel}
                </div>
              ) : null}

              <div
                style={{
                  fontSize: pkg.title.length > 48 ? 34 : 40,
                  fontWeight: 800,
                  color: "#FFFFFF",
                  lineHeight: 1.16,
                }}
              >
                {pkg.title}
              </div>

              {pkg.description ? (
                <div
                  style={{
                    fontSize: 19,
                    color: "#94A3B8",
                    lineHeight: 1.45,
                  }}
                >
                  {cleanDesc}
                </div>
              ) : null}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                borderTop: "1px solid rgba(255,255,255,0.12)",
                paddingTop: 18,
              }}
            >
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 700,
                  color: "#E2E8F0",
                }}
              >
                {countLabel}
              </div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 600,
                  color: "#00E58B",
                }}
              >
                FOLE — Learn together
              </div>
            </div>
          </div>

          {/* Right Contain-Scaled Flyer Container (Preserves Natural Ratio Cleanly) */}
          <div
            style={{
              width: FLYER_BOX_W + 24,
              height: FLYER_BOX_H + 24,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#0B131D",
              border: "1px solid rgba(0, 229, 139, 0.24)",
              borderRadius: 24,
              padding: 12,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dataUri}
              alt={pkg.cover_image_alt || pkg.title}
              width={fitted.width}
              height={fitted.height}
              style={{
                width: fitted.width,
                height: fitted.height,
                borderRadius: 14,
              }}
            />
          </div>
        </div>
      ),
      {
        width: CANVAS_W,
        height: CANVAS_H,
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
    return res;
  } catch (err) {
    console.warn("[PACKAGES OG] ImageResponse flyer composite fallback:", err);
    return renderFallbackOgCard({
      title: pkg.title,
      subjectLabel,
      countLabel,
      description: cleanDesc,
    });
  }
}
