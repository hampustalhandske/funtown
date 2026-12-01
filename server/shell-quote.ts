/**
 * `word` as one single-quoted shell word: a shell reads it back as exactly `word`, whatever
 * it holds (spaces, quotes, `$(...)`, `;`).
 */
export const shellQuote = (word: string) => `'${word.replaceAll("'", "'\\''")}'`;
