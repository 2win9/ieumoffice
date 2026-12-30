/** A four-column indent cannot interrupt a paragraph or list continuation. */
export function indentedCodeFilter(): (line: string) => boolean {
  let paragraph = false
  return (line) => {
    if (!line.trim()) {
      paragraph = false
      return false
    }
    if (/^(?: {4}| {0,3}\t)/.test(line)) return !paragraph
    paragraph = !/^ {0,3}(?:#{1,6}(?:\s|$)|`{3,}|~{3,}|(?:[-*_][ \t]*){3,}$)/.test(line)
    return false
  }
}
