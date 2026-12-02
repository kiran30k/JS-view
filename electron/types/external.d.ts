declare module 'sql.js' {
  const initSqlJs: any;
  export default initSqlJs;
  export type Database = any;
  export type SqlValue = any;
}

declare module 'pdf-parse' {
  const pdfParse: (dataBuffer: Buffer) => Promise<{ text: string; numpages: number }>;
  export default pdfParse;
}
