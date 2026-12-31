/** Shared helpers for harness tests that write features.json contracts. */

export function invariant(id, featureIds, test = "true", description = `fixture ${id}`) {
  return { id, description, features: featureIds, test };
}

/** Wrap features for verify-contract: object form whenever 2+ features. */
export function contract(features, invariants) {
  if (!Array.isArray(features)) throw new Error("features must be an array");
  if (features.length < 2 && (!invariants || invariants.length === 0)) {
    return features;
  }
  const ids = features.map((feature) => feature.id);
  const ensured = invariants && invariants.length
    ? invariants
    : [invariant("fixture-ok", ids.slice(0, Math.max(2, ids.length)), "true")];
  return { features, invariants: ensured };
}

/** Normalize contract JSON (array or {features}) to a features array. */
export function featuresOf(data) {
  return Array.isArray(data) ? data : data.features;
}
