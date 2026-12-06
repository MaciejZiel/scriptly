import type { InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import api, {
  REQUEST_TIMEOUTS,
  exportTranscript,
  fetchHistory,
  fetchTranscriptBatch,
  resolveApiBaseUrl,
  summarizeTranscript,
  translateTranscript,
  uploadTranscriptFiles,
} from "@/lib/api";

const DEFAULT_URL = "http://localhost:8000";

describe("resolveApiBaseUrl", () => {
  afterEach(() => {
    window.localStorage.clear();
    delete window.__SCRIPTLY_API_URL__;
    delete window.__SCRIPTLY_DESKTOP_RUNTIME__;
    window.history.replaceState(null, "", "/");
  });

  it("ignores ?apiUrl= so a crafted link cannot send requests (and the Gemini key) elsewhere", () => {
    window.history.replaceState(null, "", "/?apiUrl=https://evil.example");

    expect(resolveApiBaseUrl()).toBe(DEFAULT_URL);
  });

  it("ignores a URL stored in localStorage", () => {
    window.localStorage.setItem("scriptly.apiUrl", "https://evil.example");

    expect(resolveApiBaseUrl()).toBe(DEFAULT_URL);
  });

  it("uses the port injected by the desktop shell", () => {
    window.__SCRIPTLY_DESKTOP_RUNTIME__ = { apiUrl: "http://127.0.0.1:51234" };

    expect(resolveApiBaseUrl()).toBe("http://127.0.0.1:51234");
  });

  it("refuses a desktop runtime URL that is not on this machine", () => {
    window.__SCRIPTLY_API_URL__ = "https://evil.example";

    expect(resolveApiBaseUrl()).toBe(DEFAULT_URL);
  });
});

describe("request timeouts", () => {
  const seen: InternalAxiosRequestConfig[] = [];
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    seen.length = 0;
    api.defaults.adapter = async (config) => {
      seen.push(config);
      const data = config.responseType === "blob" ? new Blob(["x"]) : config.url === "/history" ? [] : {};
      return { data, status: 200, statusText: "OK", headers: {}, config };
    };
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
  });

  it("gives slow operations more time than the 30 s default", async () => {
    await fetchHistory();
    await fetchTranscriptBatch(["https://youtu.be/abc"]);
    await uploadTranscriptFiles([new File(["x"], "a.mp3")]);
    await summarizeTranscript(1);
    await translateTranscript(1, "en_to_pl");
    await exportTranscript("pdf", 1);

    expect(seen.map((config) => [config.url, config.timeout])).toEqual([
      ["/history", REQUEST_TIMEOUTS.default],
      ["/transcript/batch", REQUEST_TIMEOUTS.batch],
      ["/transcript/upload", REQUEST_TIMEOUTS.upload],
      ["/summarize", REQUEST_TIMEOUTS.summarize],
      ["/translate", REQUEST_TIMEOUTS.translate],
      ["/export/pdf", REQUEST_TIMEOUTS.export],
    ]);
    expect(REQUEST_TIMEOUTS.summarize).toBeGreaterThan(REQUEST_TIMEOUTS.default);
  });
});
