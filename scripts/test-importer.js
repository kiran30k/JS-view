const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-importer-test-'));

// Stub electron.app.getPath('userData') so database.ts runs under plain Node
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, getDb, closeDatabase } = require('../dist-electron/db/database');
const {
  importSongsFromFile,
  parseLyricsIntoStanzas,
  parsePlainTextSongbook,
} = require('../dist-electron/services/songImporter');

const fixture = `12. Amazing Grace
1. Amazing grace how sweet the sound
That saved a wretch like me

2. Twas grace that taught my heart to fear
And grace my fears relieved

Chorus: Praise the Lord
Praise Him always

13. How Great Thou Art
1. O Lord my God when I in awesome wonder
Consider all the worlds`;

(async () => {
  try {
    // 1. Unit check on parsePlainTextSongbook & parseLyricsIntoStanzas
    const parsed = parsePlainTextSongbook(fixture);
    assert.strictEqual(parsed.length, 2, `Expected 2 songs, got ${parsed.length}`);
    assert.strictEqual(parsed[0].song_number, '12');
    assert.strictEqual(parsed[0].title, 'Amazing Grace');
    assert.strictEqual(parsed[1].song_number, '13');
    assert.strictEqual(parsed[1].title, 'How Great Thou Art');

    const stanzas12 = parseLyricsIntoStanzas(parsed[0].lyrics);
    assert.strictEqual(stanzas12.length, 3, `Expected 3 stanzas for song 12, got ${stanzas12.length}`);
    assert.strictEqual(stanzas12[0].stanza_type, 'stanza');
    assert.strictEqual(stanzas12[1].stanza_type, 'stanza');
    assert.strictEqual(stanzas12[2].stanza_type, 'chorus');
    assert.strictEqual(stanzas12[2].lyrics, 'Praise the Lord\nPraise Him always');

    // 1b. Section header boundary & trailing-text preservation tests
    const headerCases = [
      {
        input: 'Chorus of angels sing His praise\nAll the heavens join',
        type: 'stanza',
        expectedLyrics: 'Chorus of angels sing His praise\nAll the heavens join',
      },
      {
        input: 'Bridge over troubled water\nI will lay me down',
        type: 'stanza',
        expectedLyrics: 'Bridge over troubled water\nI will lay me down',
      },
      {
        input: 'Refrain from sin\nHe leads home',
        type: 'stanza',
        expectedLyrics: 'Refrain from sin\nHe leads home',
      },
      {
        input: 'Chorus:\nHallelujah',
        type: 'chorus',
        expectedLyrics: 'Hallelujah',
      },
      {
        input: 'Chorus: Praise the Lord\nPraise Him always',
        type: 'chorus',
        expectedLyrics: 'Praise the Lord\nPraise Him always',
      },
      {
        input: 'పల్లవి: దేవుని స్తుతించుడి\nహల్లెలూయా',
        type: 'chorus',
        expectedLyrics: 'దేవుని స్తుతించుడి\nహల్లెలూయా',
      },
      {
        input: 'Chorus 2:\nSing His praise forever',
        type: 'chorus',
        expectedLyrics: 'Sing His praise forever',
      },
    ];
    for (const tc of headerCases) {
      const res = parseLyricsIntoStanzas(tc.input);
      assert.strictEqual(res.length, 1, `Expected 1 stanza for "${tc.input}"`);
      assert.strictEqual(res[0].stanza_type, tc.type, `Wrong stanza_type for "${tc.input}"`);
      assert.strictEqual(res[0].lyrics, tc.expectedLyrics, `Lost or altered lyrics for "${tc.input}"`);
    }

    const stanzas13 = parseLyricsIntoStanzas(parsed[1].lyrics);
    assert.strictEqual(stanzas13.length, 1, `Expected 1 stanza for song 13, got ${stanzas13.length}`);

    // 2. Integration check with SQLite DB
    await initDatabase();
    const db = getDb();
    const book = db.prepare('SELECT id FROM songbooks LIMIT 1').get();
    assert.ok(book && book.id, 'Expected seeded songbook');

    const txtPath = path.join(tmpDir, 'fixture.txt');
    fs.writeFileSync(txtPath, fixture, 'utf-8');

    const res1 = await importSongsFromFile(txtPath, book.id, 'Test Fixture');
    assert.strictEqual(res1.imported, 2);
    assert.strictEqual(res1.skipped, 0);
    assert.strictEqual(res1.duplicatesSkipped, 0);

    const res2 = await importSongsFromFile(txtPath, book.id, 'Test Fixture');
    assert.strictEqual(res2.imported, 0);
    assert.strictEqual(res2.skipped, 2);
    assert.strictEqual(res2.duplicatesSkipped, 2);

    // 3. CSV and JSON imports still work
    const csvPath = path.join(tmpDir, 'songs.csv');
    fs.writeFileSync(
      csvPath,
      'song_number,title,lyrics\n100,Blessed Assurance,"Blessed assurance, Jesus is mine"\n',
      'utf-8'
    );
    const csvRes = await importSongsFromFile(csvPath, book.id, 'CSV Test');
    assert.strictEqual(csvRes.imported, 1);

    const jsonPath = path.join(tmpDir, 'songs.json');
    fs.writeFileSync(
      jsonPath,
      JSON.stringify([{ song_number: '101', title: 'Holy Holy Holy', lyrics: 'Holy, holy, holy! Lord God Almighty!' }]),
      'utf-8'
    );
    const jsonRes = await importSongsFromFile(jsonPath, book.id, 'JSON Test');
    assert.strictEqual(jsonRes.imported, 1);

    const bomJsonPath = path.join(tmpDir, 'songs-bom.json');
    fs.writeFileSync(
      bomJsonPath,
      '\uFEFF' + JSON.stringify([{ song_number: '102', title: 'Great Is Thy Faithfulness', lyrics: 'Great is Thy faithfulness, O God my Father' }]),
      'utf-8'
    );
    const bomJsonRes = await importSongsFromFile(bomJsonPath, book.id, 'JSON BOM Test');
    assert.strictEqual(bomJsonRes.imported, 1);

    console.log('Task 3 importer tests PASSED:', { res1, res2, csvRes, jsonRes });
    closeDatabase();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
