import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unlinkSync } from "node:fs";
import path from "node:path";

const testDbPath = path.resolve("./data/test-startup.sqlite");

describe("database initialization", () => {
  it("allows repository modules to load once schema has been initialized", async () => {
    process.env.DB_PATH = testDbPath;

    try {
      unlinkSync(testDbPath);
    } catch {
      // Ignore if the file does not exist yet.
    }

    await import("../src/db/index.js");
    await assert.doesNotReject(async () => {
      await import("../src/modules/events/events.repository.js");
    });
  });
});
