import assert from "node:assert/strict";
import { samePath, toComparablePath } from "./path-normalize.mjs";

const forms = ["/c/Users/x", "C:\\Users\\x", "c:/users/x"];
const canonical = toComparablePath(forms[0]);

for (const form of forms) {
  assert.equal(toComparablePath(form), canonical, form);
}

assert.equal(samePath("/c/Users/x", "C:\\Users\\x"), true);
assert.equal(samePath("C:\\Users\\x", "c:/users/x"), true);
assert.equal(samePath("/c/Users/x", "c:/users/x"), true);
assert.equal(samePath("/c/Users/x", "/c/Users/y"), false);

console.log("OK: path normalize tests passed");
