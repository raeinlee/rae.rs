// A post's OG image (R-CNT-06, ADR-0134): 1200×630, the title alone in the site's heading face
// and light colours. It takes nothing but the title and its language, so no block, date or build
// changes it (D-20). The title is also written into the PNG's metadata, where G-REDACT, which
// can't read pixels, searches it (R-CNT-08).

import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { Renderer } from '@takumi-rs/core';
import { readThemes } from '../design/tokens.ts';
import { type CardFont, fontsFor, isRightToLeft, OG_HEIGHT, OG_WIDTH, titleSize } from './card.ts';

const MARGIN = 80;

const renderer = new Renderer();
const registered = new Map<string, Promise<unknown>>();

/** Loads a font once per build, when a title first needs it. */
function register({ name, file }: CardFont): Promise<unknown> {
  const loading =
    registered.get(name) ?? readFile(file).then((data) => renderer.registerFont({ name, data }));
  registered.set(name, loading);
  return loading;
}

function card(title: string) {
  const { bg, fg } = readThemes(readFileSync('src/styles/tokens.css', 'utf8')).light;
  return {
    type: 'container' as const,
    style: {
      display: 'flex',
      alignItems: 'center',
      width: OG_WIDTH,
      height: OG_HEIGHT,
      padding: MARGIN,
      backgroundColor: bg,
      direction: isRightToLeft(title) ? ('rtl' as const) : ('ltr' as const),
    },
    children: [
      {
        type: 'text' as const,
        text: title,
        style: {
          ...titleSize(title),
          width: OG_WIDTH - 2 * MARGIN,
          lineHeight: 1.25,
          overflowWrap: 'anywhere' as const,
          color: fg,
        },
      },
    ],
  };
}

const PNG_SIGNATURE_AND_IHDR = 8 + 25;

/** The PNG with `text` as its Title, in an uncompressed UTF-8 iTXt chunk after the header. */
function withTitle(png: Buffer, text: string): Buffer {
  const body = Buffer.from(`iTXtTitle\0\0\0\0\0${text}`, 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([
    png.subarray(0, PNG_SIGNATURE_AND_IHDR),
    length,
    body,
    checksum,
    png.subarray(PNG_SIGNATURE_AND_IHDR),
  ]);
}

/** The PNG for a post's title. */
export async function ogImage(title: string, lang: string): Promise<Buffer> {
  const fonts = fontsFor(title, lang);
  await Promise.all(fonts.map(register));
  const png = await renderer.render(card(title), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    format: 'png',
    lang,
    fontFamilies: fonts.map((font) => font.name),
  });
  return withTitle(png, title);
}
