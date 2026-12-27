import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewer } from '../src/version.js';

test('solo se ofrece una versión posterior', () => {
  assert.equal(isNewer('0.1.1', '0.1.0'), true);
  assert.equal(isNewer('v0.10.0', '0.9.9'), true);
  assert.equal(isNewer('1.0', '1.0.0'), false);
  assert.equal(isNewer('0.1.0', '0.2.0'), false);
  assert.equal(isNewer('0.1.0', '0.0.0-local'), true);
});
