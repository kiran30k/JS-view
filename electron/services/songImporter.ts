import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { parse as parseCsv } from 'csv-parse/sync';
import * as XLSX from 'xlsx';
import pdfParse from 'pdf-parse';
import { createWorker } from 'tesseract.js';
import { getDb } from '../db/database';
import type { CollectionStatus, SongCompletenessReport, SongStanza } from '../types/jsview';

export interface ImportedSongRow {
  song_number: string;
  title: string;
  lyrics: string;
  language?: string;
  page_reference?: string;
  needs_ocr_review?: boolean;
  ocr_notes?: string;
}

export interface ImportSummary {
  imported: number;
  skipped: number;
  duplicatesSkipped: number;
  flaggedForOcr: number;
  errors: string[];
}

const SECTION_PATTERNS: Array<{
  type: SongStanza['stanza_type'];
  label: string;
  regex: RegExp;
}> = [
  {
    type: 'chorus',
    label: 'Chorus (పల్లవి)',
    regex: /^(?:chorus|పల్లవి|pallavi|refrain)(?:\s*\d+)?(?:\s*\([^)]*\))?(?:\s*[:\-\u2013]\s*(.*)|\s*)$/i,
  },
  {
    type: 'bridge',
    label: 'Bridge',
    regex: /^(?:bridge|బ్రిడ్జ్)(?:\s*\d+)?(?:\s*\([^)]*\))?(?:\s*[:\-\u2013]\s*(.*)|\s*)$/i,
  },
  {
    type: 'ending',
    label: 'Ending',
    regex: /^(?:ending|outro|ముగింపు)(?:\s*\d+)?(?:\s*\([^)]*\))?(?:\s*[:\-\u2013]\s*(.*)|\s*)$/i,
  },
];

export function parseLyricsIntoStanzas(rawLyrics: string, needsOcrReview = false): SongStanza[] {
  const normalized = rawLyrics.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const stanzas: SongStanza[] = [];
  let stanzaNum = 1;

  blocks.forEach((block, idx) => {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const firstLine = lines[0]?.trim() || '';
    let stanzaType: SongStanza['stanza_type'] = 'stanza';
    let label = `Stanza ${stanzaNum}`;
    let body = block.trim();

    let matchedSection: { type: SongStanza['stanza_type']; label: string; trailing: string } | null = null;
    for (const sec of SECTION_PATTERNS) {
      const m = firstLine.match(sec.regex);
      if (m) {
        matchedSection = { type: sec.type, label: sec.label, trailing: (m[1] || '').trim() };
        break;
      }
    }

    if (matchedSection) {
      stanzaType = matchedSection.type;
      label = matchedSection.label;
      const rest = lines.slice(1).join('\n').trim();
      body = [matchedSection.trailing, rest].filter(Boolean).join('\n').trim() || firstLine;
    } else {
      const numMatch = firstLine.match(/^(\d+)[.)\s]+(.*)$/);
      if (numMatch) {
        stanzaNum = Number(numMatch[1]);
        label = `Stanza ${stanzaNum}`;
        body = [numMatch[2], ...lines.slice(1)].filter(Boolean).join('\n').trim();
      } else {
        label = `Stanza ${stanzaNum}`;
      }
      stanzaNum++;
    }

    stanzas.push({
      stanza_type: stanzaType,
      stanza_number: stanzaType === 'stanza' ? stanzaNum - 1 : 0,
      label,
      lyrics: body,
      sort_order: idx,
      needs_ocr_review: needsOcrReview ? 1 : 0,
      ocr_notes: needsOcrReview ? 'Extracted via OCR — verify Telugu/English spelling and line breaks' : '',
    });
  });

  return stanzas;
}

function resolveTessdataDir(): string {
  const devDir = path.join(process.cwd(), 'assets', 'tessdata');
  if (fs.existsSync(devDir)) return devDir;
  if (process.resourcesPath) {
    const prodDir = path.join(process.resourcesPath, 'assets', 'tessdata');
    if (fs.existsSync(prodDir)) return prodDir;
  }
  return devDir;
}

function seedTessdataCache(langPath: string, cachePath: string, langs: string[]): void {
  fs.mkdirSync(cachePath, { recursive: true });
  for (const lang of langs) {
    const src = path.join(langPath, `${lang}.traineddata`);
    const dst = path.join(cachePath, `${lang}.traineddata`);
    if (fs.existsSync(src)) {
      const srcSize = fs.statSync(src).size;
      if (!fs.existsSync(dst) || fs.statSync(dst).size !== srcSize) {
        fs.copyFileSync(src, dst);
      }
    }
  }
}

export type OcrLanguageMode = 'eng+tel' | 'tel';

export async function importSongsFromFile(
  filePath: string,
  songbookId: number,
  sourceName: string,
  useOcrIfEmpty = true,
  ocrLanguage: OcrLanguageMode = 'eng+tel'
): Promise<ImportSummary> {
  const ext = path.extname(filePath).toLowerCase();
  let rows: ImportedSongRow[] = [];
  const errors: string[] = [];

  if (ext === '.json') {
    const content = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
    const raw = JSON.parse(content);
    const list = Array.isArray(raw) ? raw : raw.songs || [];
    rows = list.map((item: Record<string, unknown>) => ({
      song_number: String(item.song_number ?? item.number ?? item.no ?? '').trim(),
      title: String(item.title ?? item.name ?? '').trim(),
      lyrics: String(item.lyrics ?? item.full_lyrics ?? item.text ?? '').trim(),
      language: item.language ? String(item.language) : undefined,
      page_reference: item.page_reference ? String(item.page_reference) : undefined,
    }));
  } else if (ext === '.csv') {
    const content = fs.readFileSync(filePath, 'utf-8');
    const records = parseCsv(content, { columns: true, skip_empty_lines: true, bom: true }) as Record<string, string>[];
    rows = records.map((r) => ({
      song_number: (r.song_number || r.number || r.no || r.SongNumber || '').trim(),
      title: (r.title || r.Title || r.name || '').trim(),
      lyrics: (r.lyrics || r.Lyrics || r.full_lyrics || '').trim(),
      language: r.language || r.Language,
      page_reference: r.page_reference || r.Page,
    }));
  } else if (ext === '.xlsx' || ext === '.xls') {
    const wb = XLSX.readFile(filePath);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    rows = records.map((r) => ({
      song_number: String(r.song_number ?? r.number ?? r.no ?? r.SongNumber ?? '').trim(),
      title: String(r.title ?? r.Title ?? r.name ?? '').trim(),
      lyrics: String(r.lyrics ?? r.Lyrics ?? r.full_lyrics ?? '').trim(),
      language: r.language ? String(r.language) : undefined,
      page_reference: r.page_reference ? String(r.page_reference) : undefined,
    }));
  } else if (ext === '.txt') {
    const content = fs.readFileSync(filePath, 'utf-8');
    rows = parsePlainTextSongbook(content);
  } else if (ext === '.pdf') {
    const dataBuffer = fs.readFileSync(filePath);
    const pdfData = await pdfParse(dataBuffer);
    const extracted = (pdfData.text || '').trim();
    if (extracted.length > 40) {
      rows = parsePlainTextSongbook(extracted, 'PDF Text');
    } else if (useOcrIfEmpty) {
      errors.push('PDF appears to be scanned (no embedded text layer). For scanned PDFs, import rendered page images (.png/.jpg) for Tesseract OCR or provide a text-layer PDF.');
    } else {
      errors.push('PDF has no embedded text layer and OCR fallback is disabled.');
    }
  } else if (['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'].includes(ext)) {
    const langPath = resolveTessdataDir();
    const cachePath = path.join(app.getPath('userData'), 'tessdata-cache');
    const langs = ocrLanguage === 'tel' ? ['tel'] : ['eng', 'tel'];
    // tesseract.js v5 treats env==='electron' as non-node and tries node-fetch on langPath;
    // pre-seeding cachePath lets it read local .traineddata files via fs.readFile offline.
    seedTessdataCache(langPath, cachePath, langs);
    const worker = await createWorker(langs, 1, {
      langPath,
      cachePath,
      gzip: false,
    });
    let data: Awaited<ReturnType<typeof worker.recognize>>['data'];
    try {
      const result = await worker.recognize(filePath);
      data = result.data;
    } finally {
      await worker.terminate();
    }
    const ocrText = (data.text || '').trim();
    if (ocrText) {
      rows = parsePlainTextSongbook(ocrText, path.basename(filePath), true, data.confidence);
    } else {
      errors.push('OCR returned no readable text from image.');
    }
  } else {
    errors.push(`Unsupported file format: ${ext}`);
  }

  const db = getDb();
  const book = db.prepare('SELECT * FROM songbooks WHERE id = ?').get(songbookId) as { id: number; language: string } | undefined;
  if (!book) {
    throw new Error('Selected songbook not found');
  }

  let imported = 0;
  let skipped = 0;
  let duplicatesSkipped = 0;
  let flaggedForOcr = 0;

  const findDuplicate = db.prepare(
    'SELECT id FROM songs WHERE songbook_id = ? AND song_number = ? AND title = ? LIMIT 1'
  );
  const insertSong = db.prepare(`
    INSERT INTO songs (songbook_id, song_number, title, language, full_lyrics, source_info, page_reference, verification_status, needs_ocr_review)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertStanza = db.prepare(`
    INSERT INTO song_stanzas (song_id, stanza_type, stanza_number, label, lyrics, sort_order, needs_ocr_review, ocr_notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO song_sources (songbook_id, source_name, source_type, file_path, authorization_status)
       VALUES (?, ?, ?, ?, ?)`
    ).run(songbookId, sourceName || path.basename(filePath), ext.replace('.', '').toUpperCase(), filePath, 'Authorized Import');

    for (const row of rows) {
      if (!row.song_number && !row.title && !row.lyrics) {
        skipped++;
        continue;
      }
      const songNumber = row.song_number || 'UNNUMBERED';
      const title = row.title || 'Untitled (Verify)';
      if (findDuplicate.get(songbookId, songNumber, title)) {
        skipped++;
        duplicatesSkipped++;
        continue;
      }

      const needsReview = row.needs_ocr_review ? 1 : 0;
      if (needsReview) flaggedForOcr++;
      const status: CollectionStatus = needsReview ? 'Awaiting OCR Review' : 'Awaiting Verification';

      const info = insertSong.run(
        songbookId,
        songNumber,
        title,
        row.language || book.language,
        row.lyrics,
        sourceName || path.basename(filePath),
        row.page_reference || '',
        status,
        needsReview
      );
      const songId = Number(info.lastInsertRowid);
      const stanzas = parseLyricsIntoStanzas(row.lyrics, Boolean(needsReview));
      for (const st of stanzas) {
        insertStanza.run(
          songId,
          st.stanza_type,
          st.stanza_number,
          st.label,
          st.lyrics,
          st.sort_order,
          st.needs_ocr_review || 0,
          st.ocr_notes || row.ocr_notes || ''
        );
      }
      imported++;
    }

    const totalInBook = (db.prepare('SELECT COUNT(*) as c FROM songs WHERE songbook_id = ?').get(songbookId) as { c: number }).c;
    const newBookStatus: CollectionStatus =
      flaggedForOcr > 0 ? 'Awaiting OCR Review' : totalInBook > 0 ? 'Partially Imported' : 'Awaiting Authorization';
    db.prepare('UPDATE songbooks SET imported_count = ?, authorization_status = ? WHERE id = ?').run(
      totalInBook,
      newBookStatus,
      songbookId
    );
  });

  tx();
  return { imported, skipped, duplicatesSkipped, flaggedForOcr, errors };
}

export function parsePlainTextSongbook(
  text: string,
  pageRef = '',
  isOcr = false,
  confidence?: number
): ImportedSongRow[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const explicitHeaderRe = /^(?:#|Song\s+|పాట\s*)(\d{1,4})[.:\s-]*(.*)$/i;
  const bareHeaderRe = /^(\d{1,4})[.:\-)]\s+(.+)$/;

  // Limitation: if a plain-text songbook uses bare "N. Title" headers (without # / Song / పాట)
  // starting at song #1, a numbered stanza like "2. ..." after a blank line has number > 1
  // and cannot be distinguished from song #2 without explicit markers.
  const songs: { songNumber: string; title: string; bodyLines: string[] }[] = [];
  let current: { songNumber: string; title: string; bodyLines: string[] } | null = null;
  let lastSongNum = 0;
  let prevBlank = true;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const explicitMatch = trimmed.match(explicitHeaderRe);
    const bareMatch = !explicitMatch && prevBlank ? trimmed.match(bareHeaderRe) : null;

    if (explicitMatch) {
      const num = Number(explicitMatch[1]);
      if (current) songs.push(current);
      current = {
        songNumber: explicitMatch[1],
        title: explicitMatch[2].trim(),
        bodyLines: [],
      };
      if (num > lastSongNum) lastSongNum = num;
      prevBlank = false;
      continue;
    }

    if (bareMatch) {
      const num = Number(bareMatch[1]);
      if (num > lastSongNum) {
        if (current) songs.push(current);
        current = {
          songNumber: bareMatch[1],
          title: bareMatch[2].trim(),
          bodyLines: [],
        };
        lastSongNum = num;
        prevBlank = false;
        continue;
      }
    }

    if (current) {
      current.bodyLines.push(rawLine);
    }
    prevBlank = trimmed.length === 0;
  }

  if (current) songs.push(current);

  if (songs.length === 0 && text.trim()) {
    return [
      {
        song_number: '',
        title: 'OCR Extracted Song (Needs Review)',
        lyrics: text.trim(),
        page_reference: pageRef,
        needs_ocr_review: isOcr,
        ocr_notes: confidence !== undefined ? `OCR confidence: ${confidence.toFixed(1)}%` : undefined,
      },
    ];
  }

  return songs.map((s) => {
    const lyrics = s.bodyLines.join('\n').trim();
    const lowConfidence = isOcr && (confidence === undefined || confidence < 85 || !lyrics);
    return {
      song_number: s.songNumber,
      title: s.title,
      lyrics,
      page_reference: pageRef,
      needs_ocr_review: isOcr || lowConfidence,
      ocr_notes: confidence !== undefined ? `OCR confidence: ${confidence.toFixed(1)}%` : undefined,
    };
  });
}

export function generateCompletenessReports(): SongCompletenessReport[] {
  const db = getDb();
  const books = db.prepare('SELECT * FROM songbooks ORDER BY id ASC').all() as {
    id: number;
    name: string;
    language: string;
    expected_count: number | null;
    imported_count: number;
    authorization_status: CollectionStatus;
  }[];

  return books.map((book) => {
    const songs = db
      .prepare('SELECT song_number, title, full_lyrics, needs_ocr_review FROM songs WHERE songbook_id = ?')
      .all(book.id) as {
      song_number: string;
      title: string;
      full_lyrics: string;
      needs_ocr_review: number;
    }[];

    const seen = new Set<string>();
    const duplicates = new Set<string>();
    const numericSet = new Set<number>();
    let missingTitles = 0;
    let incompleteLyrics = 0;
    let ocrReview = 0;

    for (const s of songs) {
      const num = s.song_number.trim();
      if (num) {
        if (seen.has(num)) duplicates.add(num);
        seen.add(num);
        const parsed = parseInt(num, 10);
        if (!Number.isNaN(parsed)) numericSet.add(parsed);
      }
      if (!s.title || s.title.includes('Untitled')) missingTitles++;
      if (!s.full_lyrics || s.full_lyrics.trim().length < 15) incompleteLyrics++;
      if (s.needs_ocr_review) ocrReview++;
    }

    const missingNumbers: string[] = [];
    if (book.expected_count && book.expected_count > 0) {
      for (let i = 1; i <= book.expected_count && missingNumbers.length < 100; i++) {
        if (!numericSet.has(i)) missingNumbers.push(String(i));
      }
    }

    return {
      songbook_id: book.id,
      songbook_name: book.name,
      language: book.language,
      expected_count: book.expected_count,
      found_in_source: songs.length,
      imported_count: songs.length,
      missing_numbers: missingNumbers,
      duplicate_numbers: Array.from(duplicates),
      missing_titles: missingTitles,
      incomplete_lyrics: incompleteLyrics,
      ocr_awaiting_review: ocrReview,
      authorization_status: book.authorization_status,
    };
  });
}
