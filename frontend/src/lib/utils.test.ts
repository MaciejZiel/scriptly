import { describe, expect, it } from "vitest";

import { BACKEND_UNREACHABLE, cn, normalizeApiError } from "@/lib/utils";

describe("normalizeApiError", () => {
  it("normalizes axios-style response errors", () => {
    const error = {
      response: {
        data: {
          error_type: "InvalidURLError",
          message: "Invalid URL",
          details: "bad input",
        },
      },
    };

    expect(normalizeApiError(error)).toEqual({
      error_type: "InvalidURLError",
      message: "Invalid URL",
      details: "bad input",
    });
  });

  it("explains the server's body-size 413, which has no app error shape", () => {
    const error = { isAxiosError: true, response: { status: 413, data: { detail: "Request Entity Too Large" } } };

    expect(normalizeApiError(error).error_type).toBe("UnsupportedMediaError");
  });

  it("normalizes plain ApiError-like objects", () => {
    const error = {
      error_type: "NetworkError",
      message: "Service unavailable",
      details: "",
    };

    expect(normalizeApiError(error)).toEqual(error);
  });

  it("says the backend is unreachable when the request got no response", () => {
    const error = Object.assign(new Error("Network Error"), { isAxiosError: true, code: "ERR_NETWORK", request: {} });

    expect(normalizeApiError(error).error_type).toBe(BACKEND_UNREACHABLE);
  });

  it("reports a timeout instead of a raw axios message", () => {
    const error = Object.assign(new Error("timeout of 30000ms exceeded"), { isAxiosError: true, code: "ECONNABORTED" });

    expect(normalizeApiError(error)).toMatchObject({ error_type: "TimeoutError" });
    expect(normalizeApiError(error).message).not.toContain("30000ms");
  });

  it("falls back to unknown error shape", () => {
    const error = new Error("Boom");

    expect(normalizeApiError(error)).toEqual({
      error_type: "UnknownError",
      message: "Boom",
      details: "",
    });
  });
});

describe("cn", () => {
  it("merges tailwind classes with precedence", () => {
    expect(cn("p-2", "p-4", "text-sm")).toBe("p-4 text-sm");
  });
});
