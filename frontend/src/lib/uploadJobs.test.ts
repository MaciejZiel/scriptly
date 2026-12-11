import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UploadJobStatus } from "@/types";

vi.mock("@/lib/api", () => ({
  getUploadJob: vi.fn(),
  uploadJobEventsUrl: (jobId: string) => `http://localhost:8000/transcript/jobs/${jobId}/events`,
}));

import { getUploadJob } from "@/lib/api";
import { followUploadJob, JOB_GONE, MAX_POLL_FAILURES, MAX_STREAM_ERRORS, POLL_INTERVAL_MS } from "@/lib/uploadJobs";

const mockedGet = vi.mocked(getUploadJob);

function status(state: UploadJobStatus["state"], progress: number | null = null): UploadJobStatus {
  return {
    job_id: "j",
    filename: "a.mp3",
    state,
    stage: state === "done" ? "done" : "transcribing",
    progress,
    processed_seconds: 0,
    duration_seconds: null,
    queue_position: null,
    cached: false,
    cancel_requested: false,
    error: null,
    result: null,
  };
}

class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static last: FakeEventSource | null = null;
  readyState = FakeEventSource.OPEN;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, () => void>();
  closed = false;

  constructor(public url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(name: string, listener: () => void) {
    this.listeners.set(name, listener);
  }
  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
  emit(data: UploadJobStatus) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

describe("followUploadJob without EventSource", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedGet.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("polls once a second until the job finishes", async () => {
    mockedGet
      .mockResolvedValueOnce(status("queued"))
      .mockResolvedValueOnce(status("processing", 0.4))
      .mockResolvedValueOnce(status("done", 1));
    const updates: (number | null)[] = [];

    const done = followUploadJob("j", (update) => updates.push(update.progress));
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);

    await expect(done).resolves.toMatchObject({ state: "done" });
    expect(updates).toEqual([null, 0.4, 1]);
    expect(mockedGet).toHaveBeenCalledTimes(3);
  });

  it("gives up after a run of failed requests", async () => {
    mockedGet.mockRejectedValue({ isAxiosError: true, code: "ERR_NETWORK" });

    const done = followUploadJob("j", () => {});
    const outcome = expect(done).rejects.toMatchObject({ error_type: "BackendUnreachable" });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * MAX_POLL_FAILURES);

    await outcome;
    expect(mockedGet).toHaveBeenCalledTimes(MAX_POLL_FAILURES);
  });

  it("stops at once when the backend no longer knows the job", async () => {
    mockedGet.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { error_type: "NotFoundError", message: "gone", details: "" } },
    });

    await expect(followUploadJob("j", () => {})).rejects.toEqual(JOB_GONE);
  });
});

describe("followUploadJob with EventSource", () => {
  beforeEach(() => {
    vi.stubGlobal("EventSource", FakeEventSource);
    mockedGet.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("resolves on the event that finishes the job and closes the stream", async () => {
    const updates: string[] = [];
    const done = followUploadJob("j", (update) => updates.push(update.state));
    const source = FakeEventSource.last!;

    source.emit(status("processing", 0.2));
    source.onerror?.(); // the backend ended this stream; the browser reconnects
    source.emit(status("done", 1));

    await expect(done).resolves.toMatchObject({ state: "done" });
    expect(updates).toEqual(["processing", "done"]);
    expect(source.url).toBe("http://localhost:8000/transcript/jobs/j/events");
    expect(source.closed).toBe(true);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("switches to polling when the stream keeps failing", async () => {
    mockedGet.mockResolvedValue(status("done", 1));
    const done = followUploadJob("j", () => {});
    const source = FakeEventSource.last!;

    for (let attempt = 0; attempt < MAX_STREAM_ERRORS; attempt += 1) source.onerror?.();

    await expect(done).resolves.toMatchObject({ state: "done" });
    expect(source.closed).toBe(true);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("rejects when the backend says the job does not exist", async () => {
    const done = followUploadJob("j", () => {});

    FakeEventSource.last!.listeners.get("not_found")?.();

    await expect(done).rejects.toEqual(JOB_GONE);
  });
});
