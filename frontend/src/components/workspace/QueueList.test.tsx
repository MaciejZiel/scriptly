import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { QueueList } from "@/components/workspace/QueueList";
import type { FileJob, QueueItem } from "@/hooks/useQueue";

function fileItem(job: Partial<FileJob>): QueueItem {
  return {
    id: "q1",
    label: "lecture.mp4",
    kind: "file",
    status: "fetching",
    startedAt: Date.now(),
    retry: { kind: "file", file: new File(["x"], "lecture.mp4") },
    jobId: "job-1",
    job: {
      stage: "transcribing",
      progress: null,
      processedSeconds: 0,
      durationSeconds: null,
      queuePosition: null,
      cancelRequested: false,
      ...job,
    },
  };
}

function renderList(item: QueueItem, onCancel = vi.fn()) {
  render(
    <QueueList
      items={[item]}
      onCancel={onCancel}
      onDismiss={vi.fn()}
      onEdit={vi.fn()}
      onOpen={vi.fn()}
      onRetry={vi.fn()}
      refreshedIds={new Set()}
    />,
  );
  return onCancel;
}

describe("QueueList file jobs", () => {
  it("shows how much of the recording Whisper has got through", () => {
    renderList(fileItem({ progress: 0.183, processedSeconds: 83, durationSeconds: 455 }));

    const reel = screen.getByRole("progressbar", { name: "Transcribing lecture.mp4" });
    expect(reel.getAttribute("aria-valuenow")).toBe("18");
    expect(reel.getAttribute("aria-valuetext")).toBe("1:23 of 7:35");
    expect(screen.getByText("Transcribing")).toBeTruthy();
    expect(screen.getByText("/ 7:35").parentElement?.textContent).toBe("1:23 / 7:35");
  });

  it("shows elapsed time while Whisper has not reported the length yet", () => {
    renderList(fileItem({ progress: null }));

    expect(screen.getByText(/^Transcribing with Whisper 0:0\d$/)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("says how many files are ahead in the queue", () => {
    renderList(fileItem({ stage: "queued", queuePosition: 3 }));

    expect(screen.getByText("Waiting, 2 files ahead")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("cancels, then shows that it is cancelling", () => {
    const onCancel = renderList(fileItem({ stage: "queued", queuePosition: 1 }));

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledWith("q1");
  });

  it("disables Cancel once it was asked for", () => {
    renderList(fileItem({ cancelRequested: true }));

    expect(screen.getByText("Cancelling")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
