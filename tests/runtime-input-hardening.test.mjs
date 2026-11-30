import test from 'node:test';
import assert from 'node:assert/strict';
import { isPatchedNodeRuntime } from '../src/runtime-security.mjs';

test('reject malformed version inputs at the local runtime security boundary', () => {
  for (const version of ['24.22.3\n', '24.022.3', '024.22.3', '24.22.03',
    '24.9007199254740992.3', '24.22.9007199254740992', '24.22.3-beta',
    '24.22.2', '25.0.0', '', null, 24]) {
    assert.equal(isPatchedNodeRuntime(version), false, String(version));
  }
});

test('accept canonical supported patched versions', () => {
  for (const version of ['22.23.5','v24.22.3','26.13.1','24.23.0']) {
    assert.equal(isPatchedNodeRuntime(version), true, version);
  }
});
