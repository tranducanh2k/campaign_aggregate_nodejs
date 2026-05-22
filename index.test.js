'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ── helpers ──────────────────────────────────────────────────────────────────

function run(csvContent) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-test-'));
  const input = path.join(dir, 'input.csv');
  fs.writeFileSync(input, csvContent.trim() + '\n');
  execSync(`node "${path.join(__dirname, 'index.js')}" "${input}"`, { cwd: dir });
  return {
    ctr: readCsv(path.join(dir, 'top10_ctr.csv')),
    cpa: readCsv(path.join(dir, 'top10_cpa.csv')),
  };
}

function readCsv(file) {
  const [header, ...lines] = fs.readFileSync(file, 'utf8').trim().split('\n');
  const keys = header.split(',');
  return lines.map(line => {
    const vals = line.split(',');
    return Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  });
}

function num(v) { return parseFloat(v); }

// ── tests ─────────────────────────────────────────────────────────────────────

describe('aggregation', () => {
  test('sums impressions, clicks, spend, conversions across multiple rows for same campaign', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,1000,100,50.00,5
CMP001,2025-01-02,2000,200,100.00,10
    `);
    const row = ctr.find(r => r.campaign_id === 'CMP001');
    assert.equal(num(row.total_impressions), 3000);
    assert.equal(num(row.total_clicks), 300);
    assert.equal(num(row.total_spend), 150.00);
    assert.equal(num(row.total_conversions), 15);
  });

  test('keeps separate totals for different campaigns', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,1000,50,20.00,2
CMP002,2025-01-01,500,25,10.00,1
    `);
    const a = ctr.find(r => r.campaign_id === 'CMP001');
    const b = ctr.find(r => r.campaign_id === 'CMP002');
    assert.equal(num(a.total_impressions), 1000);
    assert.equal(num(b.total_impressions), 500);
  });
});

describe('CTR calculation', () => {
  test('CTR = total_clicks / total_impressions, rounded to 4 decimals', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,10000,250,100.00,5
    `);
    assert.equal(num(ctr[0].CTR), 0.0250);
  });

  test('CTR = 0 when impressions = 0', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,0,0,0.00,0
    `);
    assert.equal(num(ctr[0].CTR), 0);
  });
});

describe('CPA calculation', () => {
  test('CPA = total_spend / total_conversions, rounded to 2 decimals', () => {
    const { cpa } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,10000,300,150.00,6
    `);
    assert.equal(num(cpa[0].CPA), 25.00);
  });

  test('campaign with 0 conversions has blank CPA in CTR file', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,5000,100,50.00,0
    `);
    assert.equal(ctr[0].CPA, '');
  });

  test('campaign with 0 conversions is excluded from CPA file', () => {
    const { cpa } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,5000,100,50.00,0
CMP002,2025-01-01,5000,100,50.00,5
    `);
    assert.equal(cpa.length, 1);
    assert.equal(cpa[0].campaign_id, 'CMP002');
  });
});

describe('top 10 CTR ordering', () => {
  test('returns at most 10 rows', () => {
    const rows = Array.from({ length: 15 }, (_, i) => {
      const id = `CMP${String(i + 1).padStart(3, '0')}`;
      return `${id},2025-01-01,${1000 + i * 100},${10 + i},${5 + i}.00,1`;
    });
    const csv = ['campaign_id,date,impressions,clicks,spend,conversions', ...rows].join('\n');
    const { ctr } = run(csv);
    assert.equal(ctr.length, 10);
  });

  test('sorted by CTR descending', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
LOW,2025-01-01,10000,100,10.00,1
HIGH,2025-01-01,10000,500,10.00,1
MID,2025-01-01,10000,300,10.00,1
    `);
    assert.equal(ctr[0].campaign_id, 'HIGH');
    assert.equal(ctr[1].campaign_id, 'MID');
    assert.equal(ctr[2].campaign_id, 'LOW');
  });

  test('ties in CTR broken alphabetically by campaign_id', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP_B,2025-01-01,1000,100,10.00,1
CMP_A,2025-01-01,1000,100,10.00,1
CMP_C,2025-01-01,1000,100,10.00,1
    `);
    assert.equal(ctr[0].campaign_id, 'CMP_A');
    assert.equal(ctr[1].campaign_id, 'CMP_B');
    assert.equal(ctr[2].campaign_id, 'CMP_C');
  });
});

describe('top 10 CPA ordering', () => {
  test('returns at most 10 rows', () => {
    const rows = Array.from({ length: 15 }, (_, i) => {
      const id = `CMP${String(i + 1).padStart(3, '0')}`;
      return `${id},2025-01-01,1000,50,${(i + 1) * 10}.00,${i + 1}`;
    });
    const csv = ['campaign_id,date,impressions,clicks,spend,conversions', ...rows].join('\n');
    const { cpa } = run(csv);
    assert.equal(cpa.length, 10);
  });

  test('sorted by CPA ascending (lowest cost per conversion first)', () => {
    const { cpa } = run(`
campaign_id,date,impressions,clicks,spend,conversions
EXP,2025-01-01,1000,50,300.00,3
CHEAP,2025-01-01,1000,50,10.00,5
MID,2025-01-01,1000,50,60.00,4
    `);
    assert.equal(cpa[0].campaign_id, 'CHEAP');
    assert.equal(cpa[1].campaign_id, 'MID');
    assert.equal(cpa[2].campaign_id, 'EXP');
  });

  test('ties in CPA broken alphabetically by campaign_id', () => {
    const { cpa } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP_B,2025-01-01,1000,50,50.00,5
CMP_A,2025-01-01,1000,50,50.00,5
    `);
    assert.equal(cpa[0].campaign_id, 'CMP_A');
    assert.equal(cpa[1].campaign_id, 'CMP_B');
  });
});

describe('output format', () => {
  test('CTR file has correct header columns', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,1000,50,20.00,2
    `);
    const keys = Object.keys(ctr[0]);
    assert.deepEqual(keys, ['campaign_id','total_impressions','total_clicks','total_spend','total_conversions','CTR','CPA']);
  });

  test('spend is formatted to 2 decimal places', () => {
    const { ctr } = run(`
campaign_id,date,impressions,clicks,spend,conversions
CMP001,2025-01-01,1000,50,20.10,2
    `);
    assert.match(ctr[0].total_spend, /^\d+\.\d{2}$/);
  });
});
