import assert from "node:assert/strict";
import test from "node:test";
import { decideSync, normalizeAccountEmail } from "../src/syncDecision.ts";

test("a device with a schedule and no account copy uploads", () => {
  assert.equal(
    decideSync({ localActive: true, localLessons: 2, localUpdatedAt: null, remote: null }),
    "push",
  );
});

test("an empty device takes the account copy", () => {
  assert.equal(
    decideSync({
      localActive: false,
      localLessons: 0,
      localUpdatedAt: null,
      remote: { lessons: 2, updatedAt: "2026-12-01T00:00:00.000Z" },
    }),
    "pull",
  );
});

test("a schedule with entries is not replaced by an empty account copy", () => {
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 3,
      localUpdatedAt: "2026-12-01T00:00:00.000Z",
      remote: { lessons: 0, updatedAt: "2026-12-02T00:00:00.000Z" },
    }),
    "push",
  );
});

test("an empty device takes entries from the account", () => {
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 0,
      localUpdatedAt: "2026-12-03T00:00:00.000Z",
      remote: { lessons: 4, updatedAt: "2026-12-01T00:00:00.000Z" },
    }),
    "pull",
  );
});

test("the later edit wins when both devices have entries", () => {
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 1,
      localUpdatedAt: "2026-12-02T00:00:00.000Z",
      remote: { lessons: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
    }),
    "pull",
  );
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 1,
      localUpdatedAt: "2026-12-04T00:00:00.000Z",
      remote: { lessons: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
    }),
    "push",
  );
});

test("the first sign-in of an existing schedule uploads it", () => {
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 1,
      localUpdatedAt: null,
      remote: { lessons: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
    }),
    "push",
  );
});

test("equal edits stay put", () => {
  assert.equal(
    decideSync({
      localActive: true,
      localLessons: 1,
      localUpdatedAt: "2026-12-03T00:00:00.000Z",
      remote: { lessons: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
    }),
    "same",
  );
});

test("the account email is one trimmed lowercase address", () => {
  assert.equal(normalizeAccountEmail("  TrayE@Example.com "), "traye@example.com");
  assert.equal(normalizeAccountEmail("not-an-email"), null);
  assert.equal(normalizeAccountEmail("a@b"), null);
  assert.equal(normalizeAccountEmail("one two@example.com"), null);
});
