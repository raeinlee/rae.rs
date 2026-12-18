// What the private preview sends (R-PUB-04, ADR-0113). The build's pages and stylesheets give
// addresses from the site's root (/posts/, /_astro/…, /fonts/…), as production publishes them.
// Served under the base path, each such address gains the base path, so a page's styles, fonts
// and links stay under it, where everything else answers an empty 404. Only addresses in real tags
// (href, src, srcset, action, poster, a style attribute), style elements and stylesheets change:
// text, code samples, scripts and absolute addresses never do. The files themselves are not touched.

/** An attribute holding an address from the root: its name, `=`, and an optional quote. */
const ADDRESS = /(\s(?:href|src|srcset|action|poster)\s*=\s*)(["']?)\/(?!\/)/gi;
const STYLE_ATTRIBUTE = /(\sstyle\s*=\s*)("[^"]*"|'[^']*')/gi;
const CSS_URL = /(url\(\s*)(["']?)\/(?!\/)/gi;
/** A style element, a script element (its contents are never read), or any other tag. */
const MARKUP =
  /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)|(<script\b[^>]*>)[\s\S]*?<\/script\s*>|<[A-Za-z][^<>]*>/gi;

/** A stylesheet with the base path added to each url() from the root. */
export function rebaseCss(css: string, base: string): string {
  return css.replace(CSS_URL, (_, open: string, quote: string) => `${open}${quote}${base}`);
}

function rebaseTag(tag: string, base: string): string {
  return tag
    .replace(ADDRESS, (_, name: string, quote: string) => `${name}${quote}${base}`)
    .replace(
      STYLE_ATTRIBUTE,
      (_, name: string, value: string) => `${name}${rebaseCss(value, base)}`,
    );
}

/** A page with the base path added to each address from the root in its tags and styles. */
export function rebaseHtml(html: string, base: string): string {
  return html.replace(
    MARKUP,
    (match: string, styleOpen?: string, css?: string, styleClose?: string, scriptOpen?: string) => {
      if (styleOpen !== undefined) {
        return `${rebaseTag(styleOpen, base)}${rebaseCss(css as string, base)}${styleClose}`;
      }
      if (scriptOpen !== undefined) {
        return `${rebaseTag(scriptOpen, base)}${match.slice(scriptOpen.length)}`;
      }
      return rebaseTag(match, base);
    },
  );
}

/** The bytes to send for a build's file: pages and stylesheets rebased, anything else as it is. */
export function servedBody(file: string, bytes: Buffer, base: string): Buffer {
  if (file.endsWith('.html')) return Buffer.from(rebaseHtml(bytes.toString('utf8'), base));
  if (file.endsWith('.css')) return Buffer.from(rebaseCss(bytes.toString('utf8'), base));
  return bytes;
}
