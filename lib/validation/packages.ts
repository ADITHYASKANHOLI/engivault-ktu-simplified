import { z } from "zod";

const packageIdSchema = z
  .string()
  .min(1, "Identifier is required")
  .max(128, "Identifier is too long");

export const packageStatusEnum = z.enum(["draft", "published", "archived"]);

export const materialPackageCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Package title must be at least 2 characters.")
    .max(200, "Package title cannot exceed 200 characters."),
  subject_id: packageIdSchema,
  description: z.string().trim().max(3000, "Description cannot exceed 3000 characters.").optional().nullable(),
  cover_image_path: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => !val || (!val.includes("..") && !val.includes("\\")),
      "Invalid cover storage path."
    )
    .optional()
    .nullable(),
  cover_image_alt: z.string().trim().max(300, "Cover alt text cannot exceed 300 characters.").optional().nullable(),
  cover_image_width: z.number().int().positive().max(16384).optional().nullable(),
  cover_image_height: z.number().int().positive().max(16384).optional().nullable(),
  status: packageStatusEnum.optional().default("draft"),
  material_ids: z
    .array(packageIdSchema)
    .max(250, "Cannot attach more than 250 materials when creating a package.")
    .refine((ids) => new Set(ids).size === ids.length, "Duplicate material IDs are not permitted.")
    .optional()
    .default([]),
  publish_material_ids: z.array(packageIdSchema).max(250).optional().default([]),
});

export const materialPackageUpdateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Package title must be at least 2 characters.")
    .max(200, "Package title cannot exceed 200 characters.")
    .optional(),
  subject_id: packageIdSchema.optional(),
  description: z.string().trim().max(3000, "Description cannot exceed 3000 characters.").optional().nullable(),
  cover_image_path: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => !val || (!val.includes("..") && !val.includes("\\")),
      "Invalid cover storage path."
    )
    .optional()
    .nullable(),
  cover_image_alt: z.string().trim().max(300).optional().nullable(),
  cover_image_width: z.number().int().positive().max(16384).optional().nullable(),
  cover_image_height: z.number().int().positive().max(16384).optional().nullable(),
  expected_version: z.number().int().min(1).optional(),
  clear_incompatible_materials: z.boolean().optional().default(false),
});

export const packageMaterialsAttachSchema = z.object({
  material_ids: z
    .array(packageIdSchema)
    .min(1, "Select at least one material to attach.")
    .max(250, "Cannot attach more than 250 materials in a single request.")
    .refine((ids) => new Set(ids).size === ids.length, "Duplicate material IDs are not permitted."),
  expected_version: z.number().int().min(1).optional(),
});

export const packageMaterialsRemoveSchema = z.object({
  material_id: packageIdSchema.optional(),
  material_ids: z.array(packageIdSchema).min(1).max(250).optional(),
  expected_version: z.number().int().min(1).optional(),
}).refine(
  (d) => Boolean(d.material_id || (d.material_ids && d.material_ids.length > 0)),
  { message: "Specify material_id or material_ids to remove." }
);

export const packageMaterialsReorderSchema = z.object({
  ordered_material_ids: z
    .array(packageIdSchema)
    .min(1, "At least one material ID is required to reorder.")
    .max(250, "Cannot reorder more than 250 materials at once.")
    .refine((ids) => new Set(ids).size === ids.length, "Duplicate material IDs are prohibited in reorder sequence."),
  expected_version: z.number().int().min(1).optional(),
});

export const packageStatusTransitionSchema = z.object({
  status: packageStatusEnum,
  publish_material_ids: z.array(packageIdSchema).max(250).optional().default([]),
  expected_version: z.number().int().min(1).optional(),
});

export function validatePackagePublicationReadinessClient(pkg: {
  title?: string | null;
  subject_id?: string | null;
  cover_image_path?: string | null;
  materials_count?: number;
}): { isReady: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!pkg.title || pkg.title.trim().length < 2) {
    missing.push("Package title (minimum 2 characters)");
  }
  if (!pkg.subject_id || !pkg.subject_id.trim()) {
    missing.push("Academic subject selection");
  }
  if (!pkg.cover_image_path || !pkg.cover_image_path.trim()) {
    missing.push("Cover flyer image");
  }
  if (!pkg.materials_count || pkg.materials_count < 1) {
    missing.push("At least one study material");
  }
  return {
    isReady: missing.length === 0,
    missing,
  };
}
