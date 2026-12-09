import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../../platform", () => ({ platform: { invoke: vi.fn() } }));
import { platform } from "../../platform";
import type { Response } from "../../envelope";
import type { VideoSummary } from "./commands";
import { loadVideoThumbnail, managedThumbnailUrl, ThumbnailQueue } from "./thumbnails";

// The mocked bridge is a function property, not a method that needs a receiver.
// eslint-disable-next-line @typescript-eslint/unbound-method
const invoke = vi.mocked(platform.invoke);

function summary(id: number): VideoSummary {
  return {
    id,
    title: `Video ${id}`,
    seconds: 0,
    duration: 60,
    thumbnailUrl: "file:///managed/1.jpg",
    watchedAt: null,
  };
}

function reply(id: number): Response<VideoSummary> {
  return { ok: true, data: summary(id), error: "" };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  invoke.mockReset();
});

it("builds managed thumbnail URLs from the file basename", () => {
  expect(managedThumbnailUrl("file:///managed/2.jpg", "video")).toBe("sori-thumbnail://video/2.jpg");
  expect(managedThumbnailUrl("file:///managed/custom-video-2.png", "video")).toBe(
    "sori-thumbnail://video/custom-video-2.png",
  );
  expect(managedThumbnailUrl("file:///managed/custom-document-3.webp", "document")).toBe(
    "sori-thumbnail://document/custom-document-3.webp",
  );
  expect(managedThumbnailUrl(null, "video")).toBe("");
  expect(managedThumbnailUrl(undefined, "video")).toBe("");
  expect(managedThumbnailUrl("", "video")).toBe("");
});

it("returns metadata only for a successful reply about the requested video", async () => {
  invoke.mockResolvedValueOnce(reply(1));
  expect(await loadVideoThumbnail(1)).toEqual(summary(1));

  invoke.mockResolvedValueOnce(reply(2));
  expect(await loadVideoThumbnail(1)).toBeNull();

  invoke.mockResolvedValueOnce({ ok: false, data: null, error: "No thumbnail" });
  expect(await loadVideoThumbnail(1)).toBeNull();
});

it("runs one job at a time in request order", async () => {
  const first = deferred<Response<VideoSummary>>();
  const second = deferred<Response<VideoSummary>>();
  invoke.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
  const done: number[] = [];
  const queue = new ThumbnailQueue((id) => done.push(id));

  queue.request(1);
  queue.request(2);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenNthCalledWith(1, "video:thumbnail", { id: 1 });

  first.resolve(reply(1));
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  second.resolve(reply(2));
  await vi.waitFor(() => expect(done).toEqual([1, 2]));
});

it("drops duplicate requests while an id is waiting", async () => {
  const first = deferred<Response<VideoSummary>>();
  const second = deferred<Response<VideoSummary>>();
  invoke.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
  const done: number[] = [];
  const queue = new ThumbnailQueue((id) => done.push(id));

  queue.request(1);
  queue.request(2);
  queue.request(2);

  first.resolve(reply(1));
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  second.resolve(reply(2));
  await vi.waitFor(() => expect(done).toEqual([1, 2]));
});

it("queues a repeat request while the original job is still running", async () => {
  const first = deferred<Response<VideoSummary>>();
  const second = deferred<Response<VideoSummary>>();
  invoke.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
  const done: number[] = [];
  const queue = new ThumbnailQueue((id) => done.push(id));

  queue.request(1);
  queue.request(1);
  expect(invoke).toHaveBeenCalledTimes(1);

  first.resolve(reply(1));
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  second.resolve(reply(1));
  await vi.waitFor(() => expect(done).toEqual([1, 1]));
});

it("skips ids that no longer pass the caller check", async () => {
  const done: number[] = [];
  const queue = new ThumbnailQueue(
    (id) => done.push(id),
    (id) => id !== 2,
  );
  invoke.mockImplementation((_command, payload) =>
    Promise.resolve(reply((payload as { id: number }).id)),
  );

  queue.request(1);
  queue.request(2);
  await vi.waitFor(() => expect(done).toEqual([1]));
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("allows a forced retry to queue while the same id is waiting", async () => {
  const blocker = deferred<Response<VideoSummary>>();
  const first = deferred<Response<VideoSummary>>();
  const retry = deferred<Response<VideoSummary>>();
  invoke
    .mockImplementationOnce(() => blocker.promise)
    .mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(() => retry.promise);
  const done: number[] = [];
  const queue = new ThumbnailQueue((id) => done.push(id));

  queue.request(0);
  queue.request(1);
  queue.request(1, true);
  blocker.resolve(reply(0));
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  first.resolve(reply(1));
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
  retry.resolve(reply(1));
  await vi.waitFor(() => expect(done).toEqual([0, 1, 1]));
});

it("drops queued work and the in-flight result after cancellation", async () => {
  const first = deferred<Response<VideoSummary>>();
  invoke.mockImplementationOnce(() => first.promise);
  const done: number[] = [];
  const queue = new ThumbnailQueue((id) => done.push(id));

  queue.request(1);
  queue.request(2);
  queue.cancel();
  first.resolve(reply(1));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(done).toEqual([]);
  expect(invoke).toHaveBeenCalledTimes(1);
});
