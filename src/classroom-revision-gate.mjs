// Exact revision gate for offline classroom QA; not device identity attestation.
export function assessClassroomRevision(expected, revision, status, sameRoot) {
  const valid = x => typeof x === 'string' && /^[0-9a-f]{40}$/.test(x);
  const ok = run => run && run.status === 0 && !run.error && !run.signal && typeof run.stdout === 'string';
  if (!valid(expected)) return {result:'FAIL',reason:'Expected full lowercase 40-character SHA required'};
  if (!sameRoot || !ok(revision) || !ok(status)) return {result:'FAIL',reason:'Git workspace identity or status unavailable'};
  const actual = revision.stdout.trim();
  if (!valid(actual) || actual !== expected) return {result:'FAIL',reason:'Checked-out revision does not match expected SHA'};
  if (status.stdout !== '') return {result:'FAIL',reason:'Checkout is not clean'};
  return {result:'PASS',reason:null};
}
