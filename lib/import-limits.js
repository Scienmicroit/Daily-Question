export const BANK_PDF_BYTES = 40 * 1024 * 1024
export const BANK_TEXT_LIMIT = 6 * 1024 * 1024
export const BANK_LOCAL_TEXT_LIMIT = 4_000_000
export const isMarkdownFile = (name) => /\.(?:md|markdown)$/i.test(name)
