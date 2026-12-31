import assert from 'node:assert/strict';
import test from 'node:test';
import { getApiEndpoint } from '../src/config/env';

test('getApiEndpoint constructs /api/v1 URL without double slashes', () => {
  const endpoint = getApiEndpoint('/health');
  assert.match(endpoint, /\/api\/v1\/health$/);
});

test('getApiEndpoint normalizes paths missing a leading slash', () => {
  const endpoint = getApiEndpoint('health/database');
  assert.match(endpoint, /\/api\/v1\/health\/database$/);
});
