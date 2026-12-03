import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';
import {hasAttendanceText} from '../dawamkom-native/src/card-image.mjs';

const {encode} = createRequire(new URL('../dawamkom-native/package.json', import.meta.url))('fast-png');
const dark = {background: [51, 51, 61], ink: [232, 244, 244], colors: ['#e8f4f4', '#acc4c8']};
const light = {background: [255, 255, 255], ink: [23, 47, 50], colors: ['#172f32', '#506661']};

function cardPng(palette, {header, footer, height = 107, scale = 1, alpha = 255} = {}) {
  const width = 369 * scale;
  const imageHeight = height * scale;
  const data = new Uint8Array(width * imageHeight * 4);
  for (let y = 0; y < imageHeight; y++) {
    for (let x = 0; x < width; x++) {
      const edge = x < scale || y < scale || x >= width - scale || y >= imageHeight - scale;
      const textColumn = x >= 90 * scale && x < 115 * scale;
      const printed = textColumn && ((header && y >= 15 * scale && y < 24 * scale) ||
        (footer && y >= imageHeight - 28 * scale && y < imageHeight - 17 * scale));
      const pixel = (y * width + x) * 4;
      data.set(printed || edge ? palette.ink : palette.background, pixel);
      data[pixel + 3] = printed ? alpha : 255;
    }
  }
  return encode({width, height: imageHeight, channels: 4, data});
}

test('a card-shaped PNG with only a border, missing content, or transparent text cannot be shared', () => {
  for (const options of [{}, {header: true}, {footer: true}, {header: true, footer: true, alpha: 0}]) {
    assert.equal(hasAttendanceText(cardPng(dark, options), 369, dark.colors), false);
  }
});

test('a complete dark, light, tall or high-density card has visible header and time rows', () => {
  for (const palette of [dark, light]) {
    for (const options of [{}, {scale: 3}, {height: 290}]) {
      assert.equal(hasAttendanceText(cardPng(palette, {...options, header: true, footer: true}), 369, palette.colors), true);
    }
  }
});
