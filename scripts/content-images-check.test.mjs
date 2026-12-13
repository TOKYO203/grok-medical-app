import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateImage, isAllowedImageSrc, isAllowedLicense } from './content-images-check.mjs';

const goodCredit = {
  author: 'A. Auteur',
  license: 'CC BY 4.0',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
  verifiedAt: '2026-12-12',
};

test('image licences: the closed list accepts only CC0, public domain and CC BY', () => {
  for (const license of ['CC0', 'CC0 1.0', 'Public Domain', 'CC BY', 'CC BY 2.0', 'CC BY 4.0', 'cc-by-4.0']) {
    assert.equal(isAllowedLicense(license), true, license);
  }
  for (const license of ['CC BY-SA 4.0', 'CC BY-NC', 'CC BY-ND', 'All rights reserved', '', undefined]) {
    assert.equal(isAllowedLicense(license), false, String(license));
  }
});

test('image credits: a complete, allowed credit passes', () => {
  assert.deepEqual(evaluateImage({ src: '/x.jpg', credit: goodCredit }), []);
});

test('image credits: share-alike, non-commercial and no-derivatives are refused', () => {
  const codes = (license) => evaluateImage({ src: '/x.jpg', credit: { ...goodCredit, license } }).map((p) => p.code);
  assert.deepEqual(codes('CC BY-SA 4.0'), ['IMAGE_LICENSE_SHARE_ALIKE']);
  assert.deepEqual(codes('CC BY-NC 4.0'), ['IMAGE_LICENSE_NONCOMMERCIAL']);
  assert.deepEqual(codes('CC BY-ND 4.0'), ['IMAGE_LICENSE_NODERIV']);
  assert.deepEqual(codes('Licence maison'), ['IMAGE_LICENSE_UNKNOWN']);
});

test('image credits: missing author, source and verification date are refused', () => {
  const codes = (credit) => evaluateImage({ src: '/x.jpg', credit }).map((p) => p.code);
  assert.deepEqual(codes({ ...goodCredit, author: '' }), ['IMAGE_AUTHOR_MISSING']);
  assert.deepEqual(codes({ ...goodCredit, sourceUrl: 'http://example.org/x.jpg' }), ['IMAGE_SOURCE_INVALID']);
  assert.deepEqual(codes({ ...goodCredit, verifiedAt: undefined }), ['IMAGE_VERIFIED_AT_MISSING']);
  assert.deepEqual(evaluateImage({ src: '/x.jpg' }), [{ code: 'IMAGE_CREDIT_MISSING', detail: 'credit object is missing' }]);
});

test('image src: local assets and the hotlink hosts are allowed, everything else is refused', () => {
  for (const src of [
    '/imagerie/signes/x.jpg',
    'https://wwwn.cdc.gov/phil/123.jpg',
    'https://phil.cdc.gov/x.jpg',
    'https://commons.wikimedia.org/x.jpg',
    'https://upload.wikimedia.org/x.jpg',
  ]) {
    assert.equal(isAllowedImageSrc(src), true, src);
  }
  for (const src of ['https://evil.example/x.jpg', 'http://wwwn.cdc.gov/x.jpg', '//evil.example/x.jpg', '', undefined]) {
    assert.equal(isAllowedImageSrc(src), false, String(src));
  }
  assert.ok(
    evaluateImage({ src: 'https://evil.example/x.jpg', credit: goodCredit }).some((p) => p.code === 'IMAGE_SRC_HOST_NOT_ALLOWED'),
  );
});
