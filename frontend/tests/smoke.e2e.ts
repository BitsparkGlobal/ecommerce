import assert from 'node:assert/strict';
import test from 'node:test';

const targetUrl = process.env.TEST_FRONTEND_URL || 'http://localhost:3000';

test('frontend homepage responds with status dashboard markup', async () => {
  const response = await fetch(targetUrl, {
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Bitspark Global/);
  assert.match(html, /Service status/);
});
