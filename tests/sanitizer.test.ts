import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeText } from '../src/core/sanitizer.js';

// All credentials below are synthetic fixtures, not real secrets.

test('bare username/password line (the 2026-12-10 leak form)', () => {
  assert.equal(sanitizeText('admin_demo/FakePass123!'), 'admin_demo/[REDACTED]');
  assert.equal(
    sanitizeText('login with:\noperator_x/Synth3tic#pw\nthen open the UI'),
    'login with:\noperator_x/[REDACTED]\nthen open the UI',
  );
});

test('bare-pair guards keep dates, fractions and prose readable', () => {
  assert.equal(sanitizeText('2026/12/13'), '2026/12/13');
  assert.equal(sanitizeText('and/or'), 'and/or');
  assert.equal(sanitizeText('src/core'), 'src/core');
  assert.equal(sanitizeText('read/write'), 'read/write');
});

test('password fields: JSON, env, YAML, Chinese label', () => {
  assert.equal(
    sanitizeText('{"username":"demo","password":"FakePass123!"}'),
    '{"username":"demo","password":"[REDACTED]"}',
  );
  assert.equal(sanitizeText('DB_PASSWORD=FakePass123!'), 'DB_PASSWORD=[REDACTED]');
  assert.equal(sanitizeText('password: FakePass123!'), 'password: [REDACTED]');
  assert.equal(sanitizeText('密碼：FakePass123!'), '密碼：[REDACTED]');
  assert.equal(sanitizeText('密碼是 FakePass123!，記得改'), '密碼是 [REDACTED]，記得改');
});

test('placeholders stay readable', () => {
  assert.equal(sanitizeText('password: "your-password-here"'), 'password: "your-password-here"');
  assert.equal(sanitizeText('"password": "<password>"'), '"password": "<password>"');
});

test('URL userinfo masked, host kept', () => {
  assert.equal(
    sanitizeText('postgres://demo:FakePass123@db.example.internal:5432/app'),
    'postgres://[REDACTED]@db.example.internal:5432/app',
  );
  assert.equal(
    sanitizeText('see https://example.com/docs/page'),
    'see https://example.com/docs/page',
  );
});

test('generic secret assignments', () => {
  assert.equal(
    sanitizeText('api_key = "Synth3ticKeyValue0123456789"'),
    'api_key = "[REDACTED]"',
  );
  assert.equal(
    sanitizeText('MEM0_API_KEY=m0-Synth3ticKeyValue0123456789abcd'),
    'MEM0_API_KEY=[REDACTED_MEM0_KEY]',
  );
  // ordinary code stays readable
  assert.equal(sanitizeText('const token = getToken();'), 'const token = getToken();');
});

test('known key formats, including Mem0 and Anthropic precedence', () => {
  assert.equal(
    sanitizeText('key m0-Synth3ticKeyValue0123456789abcd end'),
    'key [REDACTED_MEM0_KEY] end',
  );
  assert.equal(
    sanitizeText('sk-ant-Synth3ticKeyValue0123456789'),
    '[REDACTED_ANTHROPIC_KEY]',
  );
  assert.equal(sanitizeText('sk-Synth3ticKeyValue0123456789'), '[REDACTED_API_KEY]');
});

test('auth headers and CLI forms', () => {
  const basicToken = Buffer.from('demo@example.invalid:fake-pw').toString('base64');
  assert.equal(
    sanitizeText(['Authorization:', 'Basic', basicToken].join(' ')),
    'Authorization: Basic [REDACTED_BASIC_AUTH]',
  );
  const bearerToken = ['tok', 'example.invalid', '0123456789abcdef'].join('_');
  assert.equal(
    sanitizeText(['Authorization:', 'Bearer', bearerToken].join(' ')),
    'Authorization: Bearer [REDACTED_BEARER_TOKEN]',
  );
  assert.equal(
    sanitizeText('sshpass -p FakePass123! ssh demo@host'),
    'sshpass -p [REDACTED] ssh demo@host',
  );
  assert.equal(
    sanitizeText('curl -u demo:FakePass123 https://device.local/api'),
    'curl -u demo:[REDACTED] https://device.local/api',
  );
});

test('private key block', () => {
  const pem =
    '-----BEGIN PRIVATE KEY-----\nSyntheticBase64Line0123456789\n-----END PRIVATE KEY-----';
  assert.equal(sanitizeText(pem), '[REDACTED_PRIVATE_KEY]');
});

test('empty input', () => {
  assert.equal(sanitizeText(''), '');
});
