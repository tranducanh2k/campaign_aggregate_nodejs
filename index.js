'use strict';

const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');
const { pipeline } = require('stream/promises');
const { Writable } = require('stream');

const HEADER = 'campaign_id,total_impressions,total_clicks,total_spend,total_conversions,CTR,CPA';

async function processCSV(inputFile) {
  if (!fs.existsSync(inputFile)) {
    throw new Error(`File not found: ${inputFile}`);
  }

  const campaigns = new Map();
  let lineCount = 0;

  const parser = parse({
    columns: true,
    cast: true,
    skip_empty_lines: true,
    trim: true,
  });

  parser.on('error', (err) => {
    console.warn(`CSV parse error: ${err.message}`);
  });

  const aggregator = new Writable({
    objectMode: true,
    highWaterMark: 1000,
    writev(rows, done) {
      for (const { chunk: r } of rows) {
        if (
          !r.campaign_id ||
          !isFinite(r.impressions) ||
          !isFinite(r.clicks) ||
          !isFinite(r.spend) ||
          !isFinite(r.conversions)
        ) {
          continue;
        }

        let c = campaigns.get(r.campaign_id);
        if (!c) {
          c = { campaign_id: r.campaign_id, total_impressions: 0, total_clicks: 0, total_spend: 0, total_conversions: 0 };
          campaigns.set(r.campaign_id, c);
        }
        c.total_impressions += r.impressions;
        c.total_clicks      += r.clicks;
        c.total_spend       += r.spend;
        c.total_conversions += r.conversions;
        lineCount++;
      }
      done();
    },
  });

  await pipeline(
    fs.createReadStream(inputFile, { highWaterMark: 1024 * 1024 }), // 1 MB read chunks
    parser,
    aggregator,
  );

  return { campaigns, lineCount };
}

function buildResults(campaigns) {
  const results = [];
  for (const c of campaigns.values()) {
    results.push({
      ...c,
      total_spend: Math.round(c.total_spend * 100) / 100,
      CTR: c.total_impressions > 0 ? c.total_clicks / c.total_impressions : 0,
      CPA: c.total_conversions > 0 ? c.total_spend / c.total_conversions : null,
    });
  }
  return results;
}

function toRow(c) {
  const cpa = c.CPA !== null ? c.CPA.toFixed(2) : '';
  return `${c.campaign_id},${c.total_impressions},${c.total_clicks},${c.total_spend.toFixed(2)},${c.total_conversions},${c.CTR.toFixed(4)},${cpa}`;
}

function writeCsv(filename, rows) {
  const lines = [HEADER, ...rows.map(toRow)].join('\n') + '\n';
  fs.writeFileSync(filename, lines, 'utf8');
  console.log(`  -> ${filename}`);
}

async function main() {
  const inputFile = process.argv[2];
  if (!inputFile) {
    console.error('Usage: node index.js <input.csv>');
    process.exit(1);
  }

  const t0 = process.hrtime.bigint();

  const { campaigns, lineCount } = await processCSV(path.resolve(inputFile));
  const results = buildResults(campaigns);

  const top10CTR = [...results]
    .sort((a, b) => b.CTR - a.CTR || a.campaign_id.localeCompare(b.campaign_id))
    .slice(0, 10);

  const top10CPA = results
    .filter(c => c.CPA !== null)
    .sort((a, b) => a.CPA - b.CPA || a.campaign_id.localeCompare(b.campaign_id))
    .slice(0, 10);

  writeCsv('top10_ctr.csv', top10CTR);
  writeCsv('top10_cpa.csv', top10CPA);

  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const mem = process.memoryUsage();

  console.log('');
  console.log(`rows processed : ${lineCount.toLocaleString()}`);
  console.log(`processing time: ${(elapsedMs / 1000).toFixed(2)} s`);
  console.log(`peak memory    : ${(mem.heapUsed / 1024 / 1024).toFixed(1)} MB`);
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
