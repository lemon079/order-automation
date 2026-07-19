/**
 * Converts standard Markdown syntax to WhatsApp formatting syntax.
 *
 * WhatsApp Syntax:
 * - Bold: *text*
 * - Italic: _text_
 * - Strikethrough: ~text~
 * - Monospace: ```text```
 */
export function formatToWhatsApp(text: string): string {
  if (!text) return text;

  let formatted = text;

  // 1. Preserve code blocks and inline code so formatting rules inside them aren't altered
  const codeBlocks: string[] = [];
  formatted = formatted.replace(/(```[\s\S]*?```|`[^`]+`)/g, (match) => {
    codeBlocks.push(match);
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
  });

  // 2. Bold: **text** or __text__ -> *text*
  formatted = formatted.replace(/(\*\*|__)(.*?)\1/g, "*$2*");

  // 3. Strikethrough: ~~text~~ -> ~text~
  formatted = formatted.replace(/~~(.*?)~~/g, "~$1~");

  // 4. Headers: # Header -> *Header*
  formatted = formatted.replace(/^#{1,6}\s+(.+)$/gm, "*$1*");

  // 5. Restore code blocks
  formatted = formatted.replace(/__CODE_BLOCK_(\d+)__/g, (_, index) => {
    return codeBlocks[parseInt(index, 10)] ?? "";
  });

  return formatted;
}
