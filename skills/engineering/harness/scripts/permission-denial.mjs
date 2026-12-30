export function permissionDenial(text) {
  const source = String(text ?? "");
  if (!source) {
    return null;
  }
  const denied = source.match(/denied_actions:\s*(\[[\s\S]*?\])/);
  if (denied) {
    let names = "";
    try {
      const parsed = JSON.parse(denied[1]);
      names = parsed
        .map((item) => item.display_name || item.action || "")
        .filter(Boolean)
        .join(", ");
    } catch {
      names = denied[1];
    }
    return `agent permission denied: ${names || denied[1]}`;
  }
  if (/permission denied/i.test(source) || /auto-denied/i.test(source)) {
    const line = source
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find((item) => /permission denied|auto-denied|denied_actions/i.test(item));
    return `agent permission denied: ${line || "permission denied"}`;
  }
  return null;
}
