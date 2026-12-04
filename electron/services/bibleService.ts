import fs from 'fs';
import path from 'path';
import { getDb } from '../db/database';
import type { BibleBook, BibleTranslation, BibleVerificationReport, BibleVerse } from '../types/jsview';

export const BIBLE_BOOK_METADATA: { number: number; en: string; te: string; testament: 'OT' | 'NT'; chapters: number }[] = [
  { number: 1, en: 'Genesis', te: 'ఆదికాండము', testament: 'OT', chapters: 50 },
  { number: 2, en: 'Exodus', te: 'నిర్గమకాండము', testament: 'OT', chapters: 40 },
  { number: 3, en: 'Leviticus', te: 'లేవీయకాండము', testament: 'OT', chapters: 27 },
  { number: 4, en: 'Numbers', te: 'సంఖ్యాకాండము', testament: 'OT', chapters: 36 },
  { number: 5, en: 'Deuteronomy', te: 'ద్వితీయోపదేశకాండము', testament: 'OT', chapters: 34 },
  { number: 6, en: 'Joshua', te: 'యెహోషువ', testament: 'OT', chapters: 24 },
  { number: 7, en: 'Judges', te: 'న్యాయాధిపతులు', testament: 'OT', chapters: 21 },
  { number: 8, en: 'Ruth', te: 'రూతు', testament: 'OT', chapters: 4 },
  { number: 9, en: '1 Samuel', te: '1 సమూయేలు', testament: 'OT', chapters: 31 },
  { number: 10, en: '2 Samuel', te: '2 సమూయేలు', testament: 'OT', chapters: 24 },
  { number: 11, en: '1 Kings', te: '1 రాజులు', testament: 'OT', chapters: 22 },
  { number: 12, en: '2 Kings', te: '2 రాజులు', testament: 'OT', chapters: 25 },
  { number: 13, en: '1 Chronicles', te: '1 దినవృత్తాంతములు', testament: 'OT', chapters: 29 },
  { number: 14, en: '2 Chronicles', te: '2 దినవృత్తాంతములు', testament: 'OT', chapters: 36 },
  { number: 15, en: 'Ezra', te: 'ఎజ్రా', testament: 'OT', chapters: 10 },
  { number: 16, en: 'Nehemiah', te: 'నెహెమ్యా', testament: 'OT', chapters: 13 },
  { number: 17, en: 'Esther', te: 'ఎస్తేరు', testament: 'OT', chapters: 10 },
  { number: 18, en: 'Job', te: 'యోబు', testament: 'OT', chapters: 42 },
  { number: 19, en: 'Psalms', te: 'కీర్తనలు', testament: 'OT', chapters: 150 },
  { number: 20, en: 'Proverbs', te: 'సామెతలు', testament: 'OT', chapters: 31 },
  { number: 21, en: 'Ecclesiastes', te: 'ప్రసంగి', testament: 'OT', chapters: 12 },
  { number: 22, en: 'Song of Solomon', te: 'పరమగీతము', testament: 'OT', chapters: 8 },
  { number: 23, en: 'Isaiah', te: 'యెషయా', testament: 'OT', chapters: 66 },
  { number: 24, en: 'Jeremiah', te: 'యిర్మీయా', testament: 'OT', chapters: 52 },
  { number: 25, en: 'Lamentations', te: 'విలాపవాక్యములు', testament: 'OT', chapters: 5 },
  { number: 26, en: 'Ezekiel', te: 'యెహెజ్కేలు', testament: 'OT', chapters: 48 },
  { number: 27, en: 'Daniel', te: 'దానియేలు', testament: 'OT', chapters: 12 },
  { number: 28, en: 'Hosea', te: 'హోషేయ', testament: 'OT', chapters: 14 },
  { number: 29, en: 'Joel', te: 'యోవేలు', testament: 'OT', chapters: 3 },
  { number: 30, en: 'Amos', te: 'ఆమోసు', testament: 'OT', chapters: 9 },
  { number: 31, en: 'Obadiah', te: 'ఓబద్యా', testament: 'OT', chapters: 1 },
  { number: 32, en: 'Jonah', te: 'యోనా', testament: 'OT', chapters: 4 },
  { number: 33, en: 'Micah', te: 'మీకా', testament: 'OT', chapters: 7 },
  { number: 34, en: 'Nahum', te: 'నహూము', testament: 'OT', chapters: 3 },
  { number: 35, en: 'Habakkuk', te: 'హబక్కూకు', testament: 'OT', chapters: 3 },
  { number: 36, en: 'Zephaniah', te: 'జెఫన్యా', testament: 'OT', chapters: 3 },
  { number: 37, en: 'Haggai', te: 'హగ్గయి', testament: 'OT', chapters: 2 },
  { number: 38, en: 'Zechariah', te: 'జెకర్యా', testament: 'OT', chapters: 14 },
  { number: 39, en: 'Malachi', te: 'మలాకీ', testament: 'OT', chapters: 4 },
  { number: 40, en: 'Matthew', te: 'మత్తయి', testament: 'NT', chapters: 28 },
  { number: 41, en: 'Mark', te: 'మార్కు', testament: 'NT', chapters: 16 },
  { number: 42, en: 'Luke', te: 'లూకా', testament: 'NT', chapters: 24 },
  { number: 43, en: 'John', te: 'యోహాను', testament: 'NT', chapters: 21 },
  { number: 44, en: 'Acts', te: 'అపొస్తలుల కార్యములు', testament: 'NT', chapters: 28 },
  { number: 45, en: 'Romans', te: 'రోమీయులకు', testament: 'NT', chapters: 16 },
  { number: 46, en: '1 Corinthians', te: '1 కొరింథీయులకు', testament: 'NT', chapters: 16 },
  { number: 47, en: '2 Corinthians', te: '2 కొరింథీయులకు', testament: 'NT', chapters: 13 },
  { number: 48, en: 'Galatians', te: 'గలతీయులకు', testament: 'NT', chapters: 6 },
  { number: 49, en: 'Ephesians', te: 'ఎఫెసీయులకు', testament: 'NT', chapters: 6 },
  { number: 50, en: 'Philippians', te: 'ఫిలిప్పీయులకు', testament: 'NT', chapters: 4 },
  { number: 51, en: 'Colossians', te: 'కొలొస్సయులకు', testament: 'NT', chapters: 4 },
  { number: 52, en: '1 Thessalonians', te: '1 థెస్సలొనీకయులకు', testament: 'NT', chapters: 5 },
  { number: 53, en: '2 Thessalonians', te: '2 థెస్సలొనీకయులకు', testament: 'NT', chapters: 3 },
  { number: 54, en: '1 Timothy', te: '1 తిమోతికి', testament: 'NT', chapters: 6 },
  { number: 55, en: '2 Timothy', te: '2 తిమోతికి', testament: 'NT', chapters: 4 },
  { number: 56, en: 'Titus', te: 'తీతుకు', testament: 'NT', chapters: 3 },
  { number: 57, en: 'Philemon', te: 'ఫిలేమోనుకు', testament: 'NT', chapters: 1 },
  { number: 58, en: 'Hebrews', te: 'హెబ్రీయులకు', testament: 'NT', chapters: 13 },
  { number: 59, en: 'James', te: 'యాకోబు', testament: 'NT', chapters: 5 },
  { number: 60, en: '1 Peter', te: '1 పేతురు', testament: 'NT', chapters: 5 },
  { number: 61, en: '2 Peter', te: '2 పేతురు', testament: 'NT', chapters: 3 },
  { number: 62, en: '1 John', te: '1 యోహాను', testament: 'NT', chapters: 5 },
  { number: 63, en: '2 John', te: '2 యోహాను', testament: 'NT', chapters: 1 },
  { number: 64, en: '3 John', te: '3 యోహాను', testament: 'NT', chapters: 1 },
  { number: 65, en: 'Jude', te: 'యూదా', testament: 'NT', chapters: 1 },
  { number: 66, en: 'Revelation', te: 'ప్రకటన గ్రంథము', testament: 'NT', chapters: 22 },
];

export function ensureBibleBooksSeeded(): void {
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) as c FROM bible_books').get() as { c: number }).c;
  if (count >= 132) return;

  const ins = db.prepare(`
    INSERT OR IGNORE INTO bible_books (translation, book_number, name, testament, chapters_count)
    VALUES (?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const b of BIBLE_BOOK_METADATA) {
      ins.run('KJV', b.number, b.en, b.testament, b.chapters);
      ins.run('TE_OV', b.number, b.te, b.testament, b.chapters);
    }
  });
  tx();
}

export function getBibleBooks(translation: BibleTranslation): BibleBook[] {
  ensureBibleBooksSeeded();
  const db = getDb();
  return db
    .prepare('SELECT * FROM bible_books WHERE translation = ? ORDER BY book_number ASC')
    .all(translation) as BibleBook[];
}

export function getBibleChapter(translation: BibleTranslation, bookNumber: number, chapter: number): BibleVerse[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT v.*, b.name as book_name
       FROM bible_verses v
       JOIN bible_books b ON b.translation = v.translation AND b.book_number = v.book_number
       WHERE v.translation = ? AND v.book_number = ? AND v.chapter = ?
       ORDER BY v.verse ASC`
    )
    .all(translation, bookNumber, chapter) as BibleVerse[];
}

export function searchBible(translation: BibleTranslation, query: string): BibleVerse[] {
  const db = getDb();
  const q = query.trim();
  if (!q) return [];

  // Check reference pattern like "Matthew 17:8" or "John 3:16"
  const refMatch = q.match(/^(\d?\s*[A-Za-z\u0C00-\u0C7F]+)\s+(\d+)(?::(\d+))?$/i);
  if (refMatch) {
    const bookQuery = refMatch[1].trim().toLowerCase();
    const chapter = parseInt(refMatch[2], 10);
    const verse = refMatch[3] ? parseInt(refMatch[3], 10) : null;
    const book = db
      .prepare(
        `SELECT book_number FROM bible_books
         WHERE (LOWER(name) = ? OR LOWER(name) LIKE ? OR LOWER(name) LIKE ?)
         ORDER BY
           CASE WHEN translation = ? THEN 0 ELSE 1 END,
           CASE
             WHEN LOWER(name) = ? THEN 0
             WHEN LOWER(name) LIKE ? THEN 1
             ELSE 2
           END,
           book_number ASC
         LIMIT 1`
      )
      .get(
        bookQuery,
        `${bookQuery}%`,
        `% ${bookQuery}%`,
        translation,
        bookQuery,
        `${bookQuery}%`
      ) as { book_number: number } | undefined;

    if (book) {
      if (verse !== null) {
        return db
          .prepare(
            `SELECT v.*, b.name as book_name FROM bible_verses v
             JOIN bible_books b ON b.translation = v.translation AND b.book_number = v.book_number
             WHERE v.translation = ? AND v.book_number = ? AND v.chapter = ? AND v.verse = ?`
          )
          .all(translation, book.book_number, chapter, verse) as BibleVerse[];
      }
      return getBibleChapter(translation, book.book_number, chapter);
    }
  }

  return db
    .prepare(
      `SELECT v.*, b.name as book_name FROM bible_verses v
       JOIN bible_books b ON b.translation = v.translation AND b.book_number = v.book_number
       WHERE v.translation = ? AND v.text LIKE ?
       ORDER BY v.book_number, v.chapter, v.verse LIMIT 100`
    )
    .all(translation, `%${q}%`) as BibleVerse[];
}

function cleanVerseText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u200B/g, '')
    .replace(/>+\s*$/, '')
    .trim();
}

export function importBibleJson(filePath: string, translation: BibleTranslation): { imported: number } {
  ensureBibleBooksSeeded();
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, ''));
  const db = getDb();
  const ins = db.prepare(`
    INSERT OR REPLACE INTO bible_verses (translation, book_number, chapter, verse, text)
    VALUES (?, ?, ?, ?, ?)
  `);

  let count = 0;
  const tx = db.transaction(() => {
    if (Array.isArray(raw)) {
      // Flat array [{ book_number/book, chapter, verse, text }] OR array of books [{ chapters: [[...]] }]
      for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (item.chapters && Array.isArray(item.chapters)) {
          const bookNum = item.book_number || i + 1;
          item.chapters.forEach((verses: string[], chIdx: number) => {
            verses.forEach((vText: string, vIdx: number) => {
              ins.run(translation, bookNum, chIdx + 1, vIdx + 1, cleanVerseText(vText));
              count++;
            });
          });
        } else if (item.text !== undefined) {
          ins.run(translation, Number(item.book_number || item.book), Number(item.chapter), Number(item.verse), cleanVerseText(item.text));
          count++;
        }
      }
    } else if (raw.verses && Array.isArray(raw.verses)) {
      for (const v of raw.verses) {
        ins.run(translation, Number(v.book_number || v.book), Number(v.chapter), Number(v.verse), cleanVerseText(v.text));
        count++;
      }
    }
  });

  tx();
  return { imported: count };
}

export function getBibleStats(): { translation: string; versesCount: number }[] {
  const db = getDb();
  return db
    .prepare('SELECT translation, COUNT(*) as versesCount FROM bible_verses GROUP BY translation')
    .all() as { translation: string; versesCount: number }[];
}

export function getBibleVerificationReport(): BibleVerificationReport[] {
  const db = getDb();
  const configs: {
    translation: BibleTranslation;
    name: string;
    source: string;
    auth: 'Authorized' | 'Awaiting Authorization';
  }[] = [
    {
      translation: 'KJV',
      name: 'English Bible — King James Version (KJV)',
      source: 'Public Domain KJV Dataset (en_kjv.json)',
      auth: 'Authorized',
    },
    {
      translation: 'TE_OV',
      name: 'Telugu Bible — Old Version (O.V.)',
      source: 'Open-Source Unicode Telugu O.V. Dataset (te_ov.json)',
      auth: 'Authorized',
    },
  ];

  return configs.map((c) => {
    const row = db
      .prepare(
        `SELECT COUNT(DISTINCT book_number) as books,
                COUNT(DISTINCT (book_number || '-' || chapter)) as chapters,
                COUNT(*) as verses
         FROM bible_verses WHERE translation = ?`
      )
      .get(c.translation) as { books: number; chapters: number; verses: number };

    const booksImported = row?.books || 0;
    const chaptersImported = row?.chapters || 0;
    const versesImported = row?.verses || 0;
    const isVerified = booksImported === 66 && chaptersImported === 1189 && versesImported > 31000;
    return {
      translation: c.translation,
      translationName: c.name,
      source: c.source,
      authorizationStatus: c.auth,
      booksImported,
      chaptersImported,
      versesImported,
      missingBooks: Math.max(0, 66 - booksImported),
      verificationStatus: isVerified ? 'Verified' : 'Awaiting Verification',
    };
  });
}

function resolveBibleAsset(filename: string): string | null {
  const devPath = path.join(process.cwd(), 'assets', 'bibles', filename);
  if (fs.existsSync(devPath)) return devPath;
  const prodPath = path.join(process.resourcesPath, 'assets', 'bibles', filename);
  if (fs.existsSync(prodPath)) return prodPath;
  return null;
}

export function seedBuiltinBiblesIfEmpty(): void {
  ensureBibleBooksSeeded();
  const db = getDb();
  const kjvCount = (db.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'KJV'").get() as { c: number }).c;
  if (kjvCount === 0) {
    const kjvPath = resolveBibleAsset('en_kjv.json');
    if (kjvPath) importBibleJson(kjvPath, 'KJV');
  }
  const ovCount = (db.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'TE_OV'").get() as { c: number }).c;
  if (ovCount === 0) {
    const ovPath = resolveBibleAsset('te_ov.json');
    if (ovPath) importBibleJson(ovPath, 'TE_OV');
  }
}
