import test from "node:test";
import assert from "node:assert/strict";
import { createBot } from "../src/app.js";

test("registers the student bot and its menu handlers", () => {
  const bot = createBot("123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno");
  assert.equal(typeof bot.handleUpdate, "function");
  assert.equal(typeof bot.telegram.sendMessage, "function");
});
