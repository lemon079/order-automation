export function formatToWhatsApp(text: string): string {
  if (!text) return text;

  let formatted = text;

  // Preserve fenced code blocks and inline code with delimiter-free PUA markers.
  const codeBlocks: string[] = [];
  formatted = formatted.replace(/(```[\s\S]*?```|`[^`]+`)/g, (match) => {
    const idx = codeBlocks.length;
    codeBlocks.push(match);
    return `\uE000CB${idx}\uE001`;
  });

  // Markdown links: [label](url) -> label (url)
  formatted = formatted.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)");

  // Markdown italics (*text* -> _text_) before bold conversion so single * isn't confused with **
  formatted = formatted.replace(
    /(?<!\*)\*(?!\*|\s)([^*\n]+?)(?<!\s)\*(?!\*)/g,
    "_$1_",
  );

  // Bold: **text** or __text__ -> *text*
  formatted = formatted.replace(/(\*\*|__)(.+?)\1/g, "*$2*");

  // Headers: strip any inner bold asterisks so ### **Summary** -> *Summary*
  formatted = formatted.replace(
    /^#{1,6}\s+(.+)$/gm,
    (_, heading: string) => `*${heading.trim().replace(/\*/g, "")}*`,
  );

  // Strikethrough: ~~text~~ -> ~text~
  formatted = formatted.replace(/~~(.*?)~~/g, "~$1~");

  // Restore preserved code segments
  formatted = formatted.replace(
    /\uE000CB(\d+)\uE001/g,
    (_, index: string) => codeBlocks[Number(index)] ?? "",
  );

  return formatted;
}
