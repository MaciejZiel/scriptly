import { describe, expect, it } from "vitest";

import { BACKEND_UNREACHABLE, cn, formatDuration, normalizeApiError, readingTime } from "@/lib/utils";

describe("formatDuration", () => {
  it("returns Unknown for null", () => {
    expect(formatDuration(null)).toBe("Unknown");
  });

  it("formats minutes and seconds for short values", () => {
    expect(formatDuration(65)).toBe("01:05");
  });

  it("formats hours when duration exceeds one hour", () => {
    expect(formatDuration(3661)).toBe("01:01:01");
  });

  it("clamps negative duration to zero", () => {
    expect(formatDuration(-10)).toBe("00:00");
  });
});

describe("readingTime", () => {
  it("returns at least one minute", () => {
    expect(readingTime("")).toBe(1);
  });

  it("counts words and rounds up", () => {
    const text = Array.from({ length: 201 }, (_, index) => `word${index}`).join(" ");
    expect(readingTime(text)).toBe(2);
  });
});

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
