import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const addon = createRequire(import.meta.url)("../native/sori-node.node");
const directory = await mkdtemp(join(tmpdir(), "sori-thumbnail-smoke-"));
const started = join(directory, "started");
const release = join(directory, "release");
const pending = [];
const invoke = async (command, payload = {}) =>
  JSON.parse(await addon.invoke(command, JSON.stringify(payload)));
async function call(command, payload) {
  const reply = await invoke(command, payload);
  assert.equal(reply.ok, true, `${command}: ${reply.error}`);
  return reply.data;
}
async function waitForProbe() {
  for (let attempt = 0; attempt < 500; attempt++) {
    if (
      await readFile(started).then(
        () => true,
        () => false,
      )
    )
      return;
    await delay(20);
  }
  throw new Error("Thumbnail probe did not start.");
}
async function responsive(operation) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Thumbnail work blocked a library operation.")),
          3000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
try {
  // Controlled executables hold the probe until library reads/writes have completed.
  const stub = join(directory, "tool.cjs");
  await writeFile(
    stub,
    `
const fs = require("node:fs");
const path = require("node:path");
if (process.argv[2] === "frame") {
  process.stdout.write(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
} else {
  fs.writeFileSync(path.join(__dirname, "started"), "");
  const deadline = Date.now() + 15000;
  const timer = setInterval(() => {
    if (fs.existsSync(path.join(__dirname, "release"))) {
      clearInterval(timer);
      process.stdout.write("10");
    } else if (Date.now() > deadline) process.exit(1);
  }, 10);
}
`,
  );
  for (const [name, mode] of [
    ["ffprobe", "probe"],
    ["ffmpeg", "frame"],
  ]) {
    const wrapper = join(directory, process.platform === "win32" ? `${name}.cmd` : name);
    const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
    await writeFile(
      wrapper,
      process.platform === "win32"
        ? `@"${process.execPath}" "${stub}" ${mode} %*\r\n`
        : `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(stub)} ${mode} "$@"\n`,
    );
    await chmod(wrapper, 0o755);
    process.env[`SORI_${name.toUpperCase()}_PATH`] = wrapper;
  }
  addon.initLibrary(directory);
  const video = join(directory, "sample.mkv");
  await writeFile(video, "fixture");
  const { id } = await call("video:import", { path: video });
  const thumbnail = invoke("video:thumbnail", { id });
  pending.push(thumbnail);
  await waitForProbe();
  const duplicate = invoke("video:thumbnail", { id });
  pending.push(duplicate);
  await responsive(call("library:state"));
  await responsive(call("video:saveProgress", { id, seconds: 7, duration: 70 }));
  await responsive(call("document:add", { title: "While probing", content: "학교" }));
  await writeFile(release, "");
  for (const job of [thumbnail, duplicate]) {
    const reply = await job;
    assert.equal(reply.ok, true, reply.error);
    assert.equal(reply.data.seconds, 7);
    assert.equal(reply.data.duration, 70);
    assert.ok(reply.data.thumbnailUrl);
  }
  assert.equal((await call("library:state")).documents.length, 1);

  // Removing an item during capture must neither resurrect it nor leave artwork.
  await rm(started);
  await rm(release);
  const removedPath = join(directory, "removed.mkv");
  await writeFile(removedPath, "fixture");
  const removed = await call("video:import", { path: removedPath });
  const removalJob = invoke("video:thumbnail", { id: removed.id });
  pending.push(removalJob);
  await waitForProbe();
  await responsive(call("video:remove", { id: removed.id }));
  await writeFile(release, "");
  assert.equal((await removalJob).ok, false);
  assert.ok(!(await call("library:state")).videos.some((item) => item.id === removed.id));
  await assert.rejects(readFile(join(directory, "thumbnails", `${removed.id}.jpg`)), {
    code: "ENOENT",
  });
  console.log(
    "Thumbnail smoke: responsive library, preserved progress, serialized jobs and removal cleanup passed.",
  );
} finally {
  await writeFile(release, "");
  await Promise.allSettled(pending);
  await rm(directory, { recursive: true, force: true });
}
