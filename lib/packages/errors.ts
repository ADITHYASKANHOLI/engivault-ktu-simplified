export class PackageDomainError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = "PackageDomainError";
    this.status = options?.status ?? 400;
    this.code = options?.code ?? "PACKAGE_ERROR";
    this.details = options?.details;
  }
}

export function mapPackageErrorToResponse(err: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (err instanceof PackageDomainError) {
    return {
      status: err.status,
      body: {
        error: err.message,
        code: err.code,
        ...(err.details ? err.details : {}),
      },
    };
  }

  const message = err instanceof Error ? err.message : String(err || "Unexpected package error");

  if (message.startsWith("CONFLICT:") || message.toLowerCase().includes("version mismatch")) {
    return {
      status: 409,
      body: {
        error: message.replace(/^CONFLICT:\s*/, ""),
        code: "CONCURRENT_MODIFICATION",
      },
    };
  }

  if (message.startsWith("NOT_FOUND:")) {
    return {
      status: 404,
      body: {
        error: message.replace(/^NOT_FOUND:\s*/, ""),
        code: "NOT_FOUND",
      },
    };
  }

  if (message.startsWith("CROSS_SUBJECT:")) {
    return {
      status: 400,
      body: {
        error: message.replace(/^CROSS_SUBJECT:\s*/, ""),
        code: "CROSS_SUBJECT_CONFLICT",
      },
    };
  }

  if (message.startsWith("UNPUBLISHED_MATERIALS:")) {
    return {
      status: 400,
      body: {
        error: message.replace(/^UNPUBLISHED_MATERIALS:\s*/, ""),
        code: "UNPUBLISHED_MATERIALS",
      },
    };
  }

  if (message.startsWith("HIERARCHY_UNPUBLISHED:") || message.startsWith("VALIDATION:")) {
    return {
      status: 400,
      body: {
        error: message.replace(/^(HIERARCHY_UNPUBLISHED|VALIDATION):\s*/, ""),
        code: "VALIDATION_ERROR",
      },
    };
  }

  return {
    status: 500,
    body: {
      error: message || "Internal server error",
      code: "INTERNAL_ERROR",
    },
  };
}
