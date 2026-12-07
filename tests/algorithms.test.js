const test = require('node:test');
const assert = require('node:assert/strict');
const algo = require('../js/algorithms.js');

test('computeGoalProgress tracks total income, expense, current saved, and % delta', () => {
  const goal = {
    targetAmount: 10000000,
    initialSaved: 2000000,
    startDate: '2026-12-01',
    targetDate: '2027-03-01'
  };
  const entries = [
    { date: '2026-12-05', income: 500000, expense: 200000, period: 'day' }, // +300k (+3%)
    { date: '2026-12-06', income: 300000, expense: 500000, period: 'day' }  // -200k (-2%)
  ];

  const prog = algo.computeGoalProgress(goal, entries);
  assert.equal(prog.totalIncome, 800000);
  assert.equal(prog.totalExpense, 700000);
  assert.equal(prog.currentSaved, 2100000);
  assert.equal(prog.currentPercent, 21);
  assert.equal(prog.deltaPercent, -2);
  assert.equal(prog.latestNet, -200000);
});

test('calculateSavingsPlan computes baseline and adaptive rates properly', () => {
  const goal = {
    targetAmount: 60000000,
    initialSaved: 10000000,
    startDate: '2026-01-01',
    targetDate: '2026-11-01'
  };
  const plan = algo.calculateSavingsPlan(goal, 15000000, '2026-04-15');
  assert.equal(plan.remainingAmount, 45000000);
  assert.equal(plan.daysRemaining, 200);
  assert.equal(Math.round(plan.adaptive.day), 225000);
  assert.equal(Math.round(plan.adaptive.week), 225000 * 7);
});

test('evaluateEntry flags deficit when expense > income and exceeded when net >= required', () => {
  const goal = {
    targetAmount: 10000000,
    initialSaved: 0,
    startDate: '2026-12-01',
    targetDate: '2027-01-20' // 50 days => 200k/day
  };
  const plan = algo.calculateSavingsPlan(goal, 0, '2026-12-01');

  const deficitEval = algo.evaluateEntry({ date: '2026-12-01', income: 200000, expense: 350000, period: 'day' }, plan, 'day');
  assert.equal(deficitEval.status, 'deficit');
  assert.equal(deficitEval.deficit, 150000);

  const okEval = algo.evaluateEntry({ date: '2026-12-02', income: 500000, expense: 250000, period: 'day' }, plan, 'day');
  assert.equal(okEval.status, 'exceeded');
  assert.equal(okEval.net, 250000);
});

test('predictNextPeriodRecovery computes next-day Thu & Chi when Chi > Thu', () => {
  const goal = {
    targetAmount: 10000000,
    initialSaved: 0,
    startDate: '2026-12-01',
    targetDate: '2027-01-20' // 50 days => 200k/day
  };
  const plan = algo.calculateSavingsPlan(goal, 0, '2026-12-01');
  const entries = [
    { date: '2026-12-01', income: 400000, expense: 250000, period: 'day' },
    { date: '2026-12-02', income: 300000, expense: 450000, period: 'day' } // deficit 150k!
  ];
  const cf = algo.analyzeCashflow(entries, 'day');
  const rec = algo.predictNextPeriodRecovery(plan, cf, 'day');

  assert.equal(rec.hasAlert, true);
  assert.equal(rec.isLatestDeficit, true);
  assert.equal(rec.deficitAmount, 150000);
  // Next day needs 200k base + 150k deficit = 350k net savings!
  assert.equal(Math.round(rec.nextRequiredSavings), 350000);
  assert.ok(rec.predictedMaxExpense >= 100000, 'Should respect 100k minimum acceptable daily expense');
  assert.ok(rec.predictedMaxExpense <= 450000, 'Should never suggest increasing expense');
  assert.ok(Math.abs((rec.predictedIncome - rec.predictedMaxExpense) - rec.nextRequiredSavings) < 2);

  // Maintain case: never suggest increasing expense above current spending
  const goodEntries = [
    { date: '2026-12-01', income: 580000, expense: 270000, period: 'day' }
  ];
  const goodCf = algo.analyzeCashflow(goodEntries, 'day');
  const goodRec = algo.predictNextPeriodRecovery(plan, goodCf, 'day');
  assert.equal(goodRec.mode, 'maintain');
  assert.ok(goodRec.predictedMaxExpense <= 270000, 'Maintain mode must never suggest raising expense');
  assert.ok(goodRec.predictedIncome >= 100000, 'Minimum income must be >= 100k');
});

test('optimizeIncomeExpense predicts target income and minimum expense (50k-100k floor)', () => {
  const goal = {
    targetAmount: 10000000,
    initialSaved: 0,
    startDate: '2026-12-01',
    targetDate: '2027-01-20' // 50 days => 200k/day
  };
  const plan = algo.calculateSavingsPlan(goal, 0, '2026-12-01');
  const entries = [
    { date: '2026-12-01', income: 350000, expense: 250000, period: 'day' }
  ];
  const cf = algo.analyzeCashflow(entries, 'day');
  const opt = algo.optimizeIncomeExpense(plan, cf, 'day');

  assert.ok(opt.recommended.minExpense >= 50000, 'Min expense must respect >= 50k/day floor');
  assert.ok(opt.recommended.minExpense <= 250000, 'Must encourage reducing expense, not increasing');
  assert.ok((opt.recommended.targetIncome - opt.recommended.minExpense) >= opt.requiredSavings - 1);
});

test('analyzeWeeklyExpenseTags ranks expense categories by frequency over the last 7 days', () => {
  const entries = [
    { date: '2026-12-01', income: 500000, expense: 200000, tags: ['food', 'drink'] },
    { date: '2026-12-03', income: 500000, expense: 300000, tags: ['food', 'shopping'] },
    { date: '2026-12-05', income: 500000, expense: 250000, tags: ['food', 'drink'] },
    { date: '2026-12-07', income: 500000, expense: 150000, tags: ['food'] },
    // Outside 7-day window (should be excluded)
    { date: '2026-11-20', income: 500000, expense: 400000, tags: ['shopping', 'other'] }
  ];

  const weekly = algo.analyzeWeeklyExpenseTags(entries, '2026-12-07');
  assert.equal(weekly.weeklyEntryCount, 4);
  assert.equal(weekly.topItem.id, 'food');
  assert.equal(weekly.topItem.count, 4);
  assert.equal(weekly.ranking[1].id, 'drink');
  assert.equal(weekly.ranking[1].count, 2);
  assert.equal(weekly.ranking[2].id, 'shopping');
  assert.equal(weekly.ranking[2].count, 1);
});

test('all DOM element IDs referenced in js/app.js exist in index.html', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const matches = [...app.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]);
  const uniqueIds = [...new Set(matches)];
  const missing = uniqueIds.filter((id) => !html.includes(`id="${id}"`));
  assert.ok(uniqueIds.length > 30, 'Expected to audit > 30 DOM IDs');
  assert.deepEqual(missing, [], `Missing DOM IDs in index.html: ${missing.join(', ')}`);
});

test('calculateSavingsStreak lights flame at >= 2 consecutive saved days and resets to 0 when broken', () => {
  // 1 day saved -> warming, flame NOT lit yet!
  const entriesOneDay = [
    { date: '2026-12-07', income: 450000, expense: 200000 }
  ];
  const s0 = algo.calculateSavingsStreak(entriesOneDay, '2026-12-07');
  assert.equal(s0.isLit, false);
  assert.equal(s0.status, 'warming');
  assert.equal(s0.currentStreak, 1);

  // 2 consecutive days -> flame lights up!
  const entriesTwoDays = [
    { date: '2026-12-06', income: 500000, expense: 300000 },
    { date: '2026-12-07', income: 450000, expense: 200000 }
  ];
  const sTwo = algo.calculateSavingsStreak(entriesTwoDays, '2026-12-07');
  assert.equal(sTwo.isLit, true);
  assert.equal(sTwo.status, 'lit');
  assert.equal(sTwo.currentStreak, 2);

  // 3 consecutive days ending today -> lit, increments to 3
  const entriesActive = [
    { date: '2026-12-05', income: 400000, expense: 200000 },
    { date: '2026-12-06', income: 500000, expense: 300000 },
    { date: '2026-12-07', income: 450000, expense: 200000 }
  ];
  const s1 = algo.calculateSavingsStreak(entriesActive, '2026-12-07');
  assert.equal(s1.isLit, true);
  assert.equal(s1.status, 'lit');
  assert.equal(s1.currentStreak, 3);
  assert.equal(s1.longestStreak, 3);

  // Missed yesterday (last saved was 2 days ago) -> flame extinguished & resets to 0!
  const entriesMissed = [
    { date: '2026-12-04', income: 400000, expense: 200000 },
    { date: '2026-12-05', income: 500000, expense: 250000 }
  ];
  const s2 = algo.calculateSavingsStreak(entriesMissed, '2026-12-07');
  assert.equal(s2.isLit, false);
  assert.equal(s2.status, 'extinguished');
  assert.equal(s2.currentStreak, 0);
  assert.equal(s2.longestStreak, 2);

  // Saved 2 consecutive days ending yesterday, today not entered yet -> still lit (at_risk) until day ends
  const s3 = algo.calculateSavingsStreak(entriesMissed, '2026-12-06');
  assert.equal(s3.isLit, true);
  assert.equal(s3.status, 'at_risk');
  assert.equal(s3.currentStreak, 2);

  // Today has Chi > Thu -> flame extinguished & resets to 0!
  const entriesDeficitToday = [
    { date: '2026-12-05', income: 500000, expense: 250000 },
    { date: '2026-12-06', income: 500000, expense: 250000 },
    { date: '2026-12-07', income: 200000, expense: 400000 }
  ];
  const s4 = algo.calculateSavingsStreak(entriesDeficitToday, '2026-12-07');
  assert.equal(s4.isLit, false);
  assert.equal(s4.currentStreak, 0);
});
