// Token launch radar: a sealed snapshot in, a ranked board and a dashboard out.
//
// The program scores the frozen DefiLlama snapshot with the house model in
// lib/model.ts and writes the four things the grader reads: board.json, the
// dashboard's data.js, the dashboard and screenshots, and the dossier the
// scorer rebuilds. It never reaches for the network, never edits its input,
// and writes the same bytes on every run over the same input.
//
//   node main.ts [--input snapshot.json] [--output dir] [--limit N] [--top N] [--format text|json] [--self-test]
//
// The snapshot defaults to /input/snapshot.json and the output directory to
// $MAKEFUN_OUTPUT_DIR, else /output: the two paths the grader mounts.

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, modelSelfTest, parseSnapshot, summarizeBoard } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** How many bytes of dashboard source the dossier carries. */
const TEXT_MAX_BYTES = 65_536;

/** The snapshot path when --input is not given. */
const DEFAULT_INPUT = '/input/snapshot.json';

/** The output directory when --output is not given and the environment is silent. */
const DEFAULT_OUTPUT = '/output';

/** How many top rows the text summary lists when --limit is not given. */
const DEFAULT_LIMIT = 5;

/** The flags this program accepts, read out of process.argv. */
interface Flags {
  input: string;
  output: string;
  limit: number;
  top: number;
  format: 'text' | 'json';
  help: boolean;
  selfTest: boolean;
}

/** The usage text --help prints. */
const USAGE = `token launch radar
usage: node main.ts [--input snapshot.json] [--output dir] [--limit N] [--top N] [--format text|json] [--self-test]
  --input   snapshot to score (default /input/snapshot.json)
  --output  directory to write (default $MAKEFUN_OUTPUT_DIR or /output)
  --limit   top rows the summary lists (default 5)
  --top     detail for the top N rows, with the model breakdown (default off)
  --format  summary as text or json (default text)
  --self-test  run the model's self-test and stop
  --help    print this and stop`;

/** Read the flags out of argv, failing loudly on a flag the program does not know. */
function readFlags(argv: string[]): Flags {
  const flags: Flags = {
    input: DEFAULT_INPUT,
    output: process.env.MAKEFUN_OUTPUT_DIR ?? DEFAULT_OUTPUT,
    limit: DEFAULT_LIMIT,
    top: 0,
    format: 'text',
    help: false,
    selfTest: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--help') {
      flags.help = true;
    } else if (arg === '--self-test') {
      flags.selfTest = true;
    } else if (arg === '--input' || arg === '--output' || arg === '--limit' || arg === '--top' || arg === '--format') {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      if (arg === '--input') flags.input = value;
      else if (arg === '--output') flags.output = value;
      else if (arg === '--limit') {
        const n = Number(value);
        if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--limit needs a whole number of at least 1, got ${value}`);
        flags.limit = n;
      } else if (arg === '--top') {
        const n = Number(value);
        if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--top needs a whole number of at least 1, got ${value}`);
        flags.top = n;
      } else {
        if (value !== 'text' && value !== 'json') throw new Error(`--format needs text or json, got ${value}`);
        flags.format = value;
      }
    } else {
      throw new Error(`unknown flag ${arg}; run with --help`);
    }
  }
  return flags;
}

/** A dollar figure in the short form the summary prints: $543.6M, $3.13B. */
function shortUsd(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value}`;
}

/** Score the snapshot and write the radar: the board, the data, the page, the dossier. */
function main(): void {
  const flags = readFlags(process.argv.slice(2));
  if (flags.help) {
    console.log(USAGE);
    return;
  }
  if (flags.selfTest) {
    const failures = modelSelfTest();
    if (failures.length === 0) {
      console.log('self-test: all model checks passed');
    } else {
      for (const failure of failures) console.log(`self-test: FAIL ${failure}`);
      throw new Error(`self-test failed with ${failures.length} failure${failures.length === 1 ? '' : 's'}`);
    }
    return;
  }

  const root = dirname(fileURLToPath(import.meta.url));
  const inputPath = resolve(flags.input);
  const outDir = resolve(flags.output);

  const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) throw new Error(`board refused: ${issue}`);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board }, null, 2)}\n`);
  writeFileSync(join(outDir, 'data.js'), dataScript(radar));
  for (const dir of ['dashboard', 'screenshots']) {
    const source = join(root, dir);
    if (!existsSync(source)) throw new Error(`entry is missing its ${dir}/ directory`);
    cpSync(source, join(outDir, dir), { recursive: true });
  }
  const dossier = buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  // Verify what was written, by reading it back off disk: the board must still
  // pass the gate's own check, and the dossier must sit inside its size cap.
  const written = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8')) as { rows: typeof board };
  const writtenIssue = boardIssue(written.rows, snapshot);
  if (writtenIssue !== null) throw new Error(`written board refused: ${writtenIssue}`);
  if (dossier.length > 1_500_000) throw new Error(`dossier is ${dossier.length} bytes, past the 1.5 MiB cap`);
  const verifiedRows = written.rows.length;

  const stats = summarizeBoard(board);
  const total = stats.total_implied_usd;
  const top = board[0]!;
  const growers = stats.growers;
  const listed = board.slice(0, Math.min(flags.limit, board.length)).map((row) => ({
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    implied_value_usd: row.implied_value_usd,
  }));

  if (flags.format === 'json') {
    console.log(JSON.stringify({
      as_of: snapshot.as_of,
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      board_rows: board.length,
      live_rows: radar.live.length,
      total_implied_usd: total,
      median_implied_usd: stats.median_implied_usd,
      growers,
      top: { rank: top.rank, slug: top.slug, name: top.name, implied_value_usd: top.implied_value_usd },
      listed,
    }, null, 2));
    return;
  }

  console.log(`token launch radar — snapshot ${snapshot.as_of} (${snapshot.protocols.length} protocols, watchlist ${snapshot.watchlist.length})`);
  console.log(`board: ${board.length} rows, ${radar.live.length} live, total implied ${shortUsd(total)}, median ${shortUsd(stats.median_implied_usd)}, ${growers} growing, largest category ${stats.top_category} (${stats.top_category_rows})`);
  console.log(`top: #${top.rank} ${top.name} at ${shortUsd(top.implied_value_usd)}`);
  for (const row of listed) {
    console.log(`  #${row.rank} ${row.name} — ${shortUsd(row.implied_value_usd)}`);
  }
  console.log(`verified: ${verifiedRows} rows re-read from disk, dossier ${dossier.length} bytes`);
  if (flags.top > 0) {
    for (const row of board.slice(0, Math.min(flags.top, board.length))) {
      console.log(`  #${row.rank} ${row.name} [${row.category ?? 'uncategorised'}] TVL ${shortUsd(row.tvl_usd)} — implied ${shortUsd(row.implied_value_usd)} (growth ${row.model.growth_pct}% x${row.model.growth_multiplier}, maturity x${row.model.maturity_multiplier})`);
    }
  }
  console.log(`wrote ${outDir} (board.json, data.js, dashboard/, screenshots/, dossier.json)`);
}

main();
