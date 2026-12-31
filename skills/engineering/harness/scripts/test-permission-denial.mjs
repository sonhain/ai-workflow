import assert from "node:assert/strict";
import { permissionDenial } from "./permission-denial.mjs";

assert.equal(
  permissionDenial("npm ERR! Error: EACCES: permission denied, open '/tmp/x'"),
  null,
);
assert.equal(
  permissionDenial("User said: the server returned permission denied for the API route"),
  null,
);
assert.equal(permissionDenial("Everything fine"), null);

assert.match(
  permissionDenial('denied_actions: [{"display_name":"Shell"}]'),
  /Shell/,
);
assert.match(permissionDenial("tool call auto-denied by policy"), /auto-denied/i);

console.log("permission denial: OK");
