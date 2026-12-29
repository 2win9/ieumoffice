import { isUtf32Bom } from '../fs'
import { CliError, EXIT } from '../result'

const UTF16_LABELS = new Set([
  'csunicode',
  'iso-10646-ucs-2',
  'ucs-2',
  'unicode',
  'unicodefeff',
  'utf-16',
  'utf-16le',
  'unicodefffe',
  'utf-16be',
])

/**
 * An HTML file's bytes as text: a byte order mark first, then the charset the page declares in its
 * head (`<meta charset>`, the http-equiv Content-Type form, or an XML encoding declaration, as
 * legacy Korean pages declare euc-kr), then UTF-8.
 * An unknown charset name reads as UTF-8; broken bytes become replacement characters.
 */
export function decodeHtmlBytes(bytes: Uint8Array): string {
  if (isUtf32Bom(bytes)) {
    throw new CliError(
      EXIT.usage,
      'Unsupported text encoding: BOM-declared UTF-32 cannot be decoded (UTF-8 and UTF-16 are supported)',
      undefined,
      { reason: 'unsupported' },
    )
  }
  const label = bomCharset(bytes) ?? declaredCharset(bytes) ?? 'utf-8'
  try {
    return new TextDecoder(label.toLowerCase()).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

function bomCharset(bytes: Uint8Array): string | undefined {
  if (isUtf32Bom(bytes)) return undefined
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'
  return undefined
}

function declaredCharset(bytes: Uint8Array): string | undefined {
  // the declaration is ASCII; any single-byte reading finds it in the first kilobytes
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096))
  return normalizeDeclaredCharset(htmlMetaCharset(head) ?? xmlEncoding(head))
}

function normalizeDeclaredCharset(label: string | undefined): string | undefined {
  if (!label) return undefined
  const lower = label.toLowerCase()
  // A meta-declared UTF-16 without a BOM is treated as UTF-8, matching the HTML prescan.
  if (UTF16_LABELS.has(lower)) return 'utf-8'
  // x-user-defined maps bytes into the Private Use Area; windows-1252 is the safer fallback.
  if (lower === 'x-user-defined') return 'windows-1252'
  return label
}

/** Charset from a real <meta> declaration, not from the word "charset=" inside another attribute. */
function htmlMetaCharset(head: string): string | undefined {
  const re = /<meta\b([^>]*?)\/?>/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(head))) {
    const attrs = parseHtmlAttributes(match[1]!)
    if (attrs.charset) return attrs.charset
    if (/^content-type$/i.test(attrs['http-equiv'] ?? '') && attrs.content) {
      const enc = /charset\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"';]+))/i.exec(attrs.content)
      const value = enc?.[1] ?? enc?.[2] ?? enc?.[3]
      if (value) return value
    }
  }
  return undefined
}

function xmlEncoding(head: string): string | undefined {
  return /^\s*<\?xml\b[^>]*\bencoding\s*=\s*["']?\s*([a-z0-9_:.-]+)/i.exec(head)?.[1]
}

function parseHtmlAttributes(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
  let match: RegExpExecArray | null
  while ((match = re.exec(raw))) {
    out[match[1]!.toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? ''
  }
  return out
}
