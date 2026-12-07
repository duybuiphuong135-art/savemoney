(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SaveSmartAlgo = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const DAYS_PER_WEEK = 7;
  const DAYS_PER_MONTH = 30.4375;

  const PERIOD_CONFIG = {
    day: { key: 'day', label: 'Ngày', lower: 'ngày', shortLabel: '/ngày', nextLabel: 'ngày hôm sau', days: 1 },
    week: { key: 'week', label: 'Tuần', lower: 'tuần', shortLabel: '/tuần', nextLabel: 'tuần tiếp theo', days: DAYS_PER_WEEK },
    month: { key: 'month', label: 'Tháng', lower: 'tháng', shortLabel: '/tháng', nextLabel: 'tháng tiếp theo', days: DAYS_PER_MONTH }
  };

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function toStartOfDay(dateInput) {
    const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
    if (Number.isNaN(d.getTime())) {
      const fallback = new Date();
      fallback.setHours(0, 0, 0, 0);
      return fallback;
    }
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function diffDays(startDate, endDate) {
    const s = toStartOfDay(startDate);
    const e = toStartOfDay(endDate);
    return Math.round((e.getTime() - s.getTime()) / MS_PER_DAY);
  }

  function addDays(dateInput, days) {
    const d = toStartOfDay(dateInput);
    d.setDate(d.getDate() + Math.round(days));
    return d;
  }

  function formatISODate(dateInput) {
    const d = toStartOfDay(dateInput);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function getPeriodConfig(period) {
    return PERIOD_CONFIG[period] || PERIOD_CONFIG.day;
  }

  function getPeriodDays(period) {
    return getPeriodConfig(period).days;
  }

  function convertPeriodAmount(amount, fromPeriod, toPeriod) {
    const safeAmount = Number(amount) || 0;
    const dailyRate = safeAmount / getPeriodDays(fromPeriod);
    return dailyRate * getPeriodDays(toPeriod);
  }

  /**
   * Compute total saved amount & percentage delta from initialSaved + paired entries.
   * Each entry: { id, date, income, expense, period, note }
   */
  function computeGoalProgress(goal, entries) {
    const list = Array.isArray(entries) ? entries.slice() : [];
    list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const targetAmount = Math.max(0, Number(goal.targetAmount) || 0);
    const initialSaved = Math.max(0, Number(goal.initialSaved) || 0);
    const manualBonus = Number(goal.manualAdjustment) || 0;

    let totalIncome = 0;
    let totalExpense = 0;
    list.forEach((e) => {
      totalIncome += Math.max(0, Number(e.income) || 0);
      totalExpense += Math.max(0, Number(e.expense) || 0);
    });

    const netFromEntries = totalIncome - totalExpense;
    const rawCurrentSaved = initialSaved + manualBonus + netFromEntries;
    const currentSaved = Math.max(0, rawCurrentSaved);
    const currentPercent = targetAmount > 0 ? clamp((currentSaved / targetAmount) * 100, 0, 100) : 0;

    // Delta compared to before the latest entry
    let latestEntry = null;
    let latestNet = 0;
    let deltaPercent = 0;
    let previousPercent = currentPercent;

    if (list.length > 0) {
      latestEntry = list[list.length - 1];
      latestNet = (Math.max(0, Number(latestEntry.income) || 0)) - (Math.max(0, Number(latestEntry.expense) || 0));
      const prevSaved = Math.max(0, rawCurrentSaved - latestNet);
      previousPercent = targetAmount > 0 ? clamp((prevSaved / targetAmount) * 100, 0, 100) : 0;
      deltaPercent = targetAmount > 0 ? (latestNet / targetAmount) * 100 : 0;
    }

    return {
      targetAmount,
      initialSaved,
      totalIncome,
      totalExpense,
      netFromEntries,
      rawCurrentSaved,
      currentSaved,
      remainingAmount: Math.max(0, targetAmount - currentSaved),
      currentPercent,
      previousPercent,
      deltaPercent,
      latestEntry,
      latestNet,
      entryCount: list.length
    };
  }

  /**
   * Algorithm 1: Dynamic Linear Pace & Adaptive Rebalancing
   */
  function calculateSavingsPlan(goal, currentSavedAmount, referenceDate) {
    const now = toStartOfDay(referenceDate || new Date());
    const startDate = toStartOfDay(goal.startDate || now);
    const targetDate = toStartOfDay(goal.targetDate || addDays(now, 180));

    const targetAmount = Math.max(0, Number(goal.targetAmount) || 0);
    const initialSaved = Math.max(0, Number(goal.initialSaved) || 0);
    const currentSaved = Math.max(0, Number(currentSavedAmount !== undefined ? currentSavedAmount : initialSaved) || 0);

    const totalDays = Math.max(1, diffDays(startDate, targetDate));
    const elapsedDays = clamp(diffDays(startDate, now), 0, totalDays);
    const rawDaysRemaining = diffDays(now, targetDate);
    const isOverdue = rawDaysRemaining <= 0;
    const daysRemaining = Math.max(1, rawDaysRemaining);

    const totalNeedFromStart = Math.max(0, targetAmount - initialSaved);
    const remainingAmount = Math.max(0, targetAmount - currentSaved);
    const isCompleted = targetAmount > 0 && currentSaved >= targetAmount;

    const baselineDaily = totalNeedFromStart / totalDays;
    const adaptiveDaily = isCompleted ? 0 : remainingAmount / daysRemaining;

    const expectedSavedByNow = Math.min(
      targetAmount,
      initialSaved + baselineDaily * elapsedDays
    );
    const scheduleVariance = currentSaved - expectedSavedByNow;
    const progressPercent = targetAmount > 0
      ? clamp((currentSaved / targetAmount) * 100, 0, 100)
      : 0;
    const timeElapsedPercent = clamp((elapsedDays / totalDays) * 100, 0, 100);

    function buildRates(daily) {
      return {
        day: daily,
        week: daily * DAYS_PER_WEEK,
        month: daily * DAYS_PER_MONTH
      };
    }

    return {
      targetAmount,
      initialSaved,
      currentSaved,
      remainingAmount,
      isCompleted,
      isOverdue,
      startDate: formatISODate(startDate),
      targetDate: formatISODate(targetDate),
      referenceDate: formatISODate(now),
      totalDays,
      elapsedDays,
      rawDaysRemaining,
      daysRemaining,
      weeksRemaining: daysRemaining / DAYS_PER_WEEK,
      monthsRemaining: daysRemaining / DAYS_PER_MONTH,
      progressPercent,
      timeElapsedPercent,
      expectedSavedByNow,
      scheduleVariance,
      baseline: buildRates(baselineDaily),
      adaptive: buildRates(adaptiveDaily)
    };
  }

  /**
   * Algorithm 2: Paired Entry Cashflow Analyzer (EWMA + Average per selected period)
   */
  function analyzeCashflow(entries, trackingPeriod) {
    const list = Array.isArray(entries) ? entries.slice() : [];
    const periodKey = PERIOD_CONFIG[trackingPeriod] ? trackingPeriod : 'day';

    if (list.length === 0) {
      return {
        count: 0,
        hasData: false,
        trackingPeriod: periodKey,
        totalIncome: 0,
        totalExpense: 0,
        totalNet: 0,
        avgIncome: 0,
        avgExpense: 0,
        avgNet: 0,
        dailyIncome: 0,
        dailyExpense: 0,
        dailyNet: 0,
        byPeriod: {
          day: { income: 0, expense: 0, net: 0 },
          week: { income: 0, expense: 0, net: 0 },
          month: { income: 0, expense: 0, net: 0 }
        },
        savingsRate: 0,
        expenseRatio: 0,
        deficitCount: 0,
        latestEntry: null
      };
    }

    list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    let totalIncome = 0;
    let totalExpense = 0;
    let deficitCount = 0;

    // Normalize each entry to daily rate, then average with slight recency weighting (EWMA)
    const dailyIncomes = [];
    const dailyExpenses = [];

    list.forEach((e) => {
      const inc = Math.max(0, Number(e.income) || 0);
      const exp = Math.max(0, Number(e.expense) || 0);
      const pDays = getPeriodDays(e.period || periodKey);
      totalIncome += inc;
      totalExpense += exp;
      if (exp > inc) deficitCount += 1;
      dailyIncomes.push(inc / pDays);
      dailyExpenses.push(exp / pDays);
    });

    // EWMA (alpha = 0.35) gives responsive average while respecting full history
    const alpha = 0.35;
    let ewmaDailyInc = dailyIncomes[0];
    let ewmaDailyExp = dailyExpenses[0];
    for (let i = 1; i < dailyIncomes.length; i++) {
      ewmaDailyInc = alpha * dailyIncomes[i] + (1 - alpha) * ewmaDailyInc;
      ewmaDailyExp = alpha * dailyExpenses[i] + (1 - alpha) * ewmaDailyExp;
    }

    // Blend 60% simple mean + 40% EWMA for stability + responsiveness
    const meanDailyInc = dailyIncomes.reduce((s, v) => s + v, 0) / dailyIncomes.length;
    const meanDailyExp = dailyExpenses.reduce((s, v) => s + v, 0) / dailyExpenses.length;

    const dailyIncome = meanDailyInc * 0.6 + ewmaDailyInc * 0.4;
    const dailyExpense = meanDailyExp * 0.6 + ewmaDailyExp * 0.4;
    const dailyNet = dailyIncome - dailyExpense;

    const totalNet = totalIncome - totalExpense;
    const savingsRate = totalIncome > 0 ? (totalNet / totalIncome) * 100 : 0;
    const expenseRatio = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : (totalExpense > 0 ? 100 : 0);

    function buildPeriodSummary(pKey) {
      const mult = getPeriodDays(pKey);
      return {
        income: dailyIncome * mult,
        expense: dailyExpense * mult,
        net: dailyNet * mult
      };
    }

    const activeSummary = buildPeriodSummary(periodKey);

    return {
      count: list.length,
      hasData: true,
      trackingPeriod: periodKey,
      totalIncome,
      totalExpense,
      totalNet,
      avgIncome: activeSummary.income,
      avgExpense: activeSummary.expense,
      avgNet: activeSummary.net,
      dailyIncome,
      dailyExpense,
      dailyNet,
      byPeriod: {
        day: buildPeriodSummary('day'),
        week: buildPeriodSummary('week'),
        month: buildPeriodSummary('month')
      },
      savingsRate,
      expenseRatio,
      deficitCount,
      latestEntry: list[list.length - 1]
    };
  }

  /**
   * Algorithm 3: Evaluate a single Thu/Chi entry against the goal's required savings pace
   */
  function evaluateEntry(entry, plan, goalPeriod) {
    const pKey = PERIOD_CONFIG[entry.period || goalPeriod] ? (entry.period || goalPeriod) : 'day';
    const pCfg = getPeriodConfig(pKey);
    const inc = Math.max(0, Number(entry.income) || 0);
    const exp = Math.max(0, Number(entry.expense) || 0);
    const net = inc - exp;
    const required = plan.adaptive[pKey] || plan.baseline[pKey] || 0;
    const targetAmt = plan.targetAmount || 1;
    const impactPercent = (net / targetAmt) * 100;

    if (exp > inc) {
      return {
        status: 'deficit',
        tone: 'danger',
        badge: 'Chi vượt thu',
        net,
        deficit: exp - inc,
        required,
        impactPercent,
        summary: `Chi đang lớn hơn thu ${Math.round(exp - inc).toLocaleString('vi-VN')} đ (làm giảm ${Math.abs(impactPercent).toFixed(2)}% tiến độ mục tiêu).`
      };
    }

    if (required > 0 && net >= required) {
      const extra = net - required;
      return {
        status: 'exceeded',
        tone: 'success',
        badge: 'Đạt mục tiêu',
        net,
        deficit: 0,
        required,
        impactPercent,
        summary: extra > 0
          ? `Tuyệt vời! Tiết kiệm vượt mục tiêu ${pCfg.lower} thêm ${Math.round(extra).toLocaleString('vi-VN')} đ (+${impactPercent.toFixed(2)}% mục tiêu).`
          : `Đạt chính xác mục tiêu tiết kiệm của ${pCfg.lower} (+${impactPercent.toFixed(2)}% mục tiêu).`
      };
    }

    const shortBy = Math.max(0, required - net);
    return {
      status: 'below_target',
      tone: 'warning',
      badge: 'Chưa đủ mục tiêu',
      net,
      deficit: 0,
      required,
      impactPercent,
      summary: `Tiết kiệm được ${Math.round(net).toLocaleString('vi-VN')} đ (+${impactPercent.toFixed(2)}%), còn thiếu ${Math.round(shortBy).toLocaleString('vi-VN')} đ so với mức cần của ${pCfg.lower}.`
    };
  }

  /**
   * Algorithm 4: Next-Period Recovery & Maintenance Predictor
   * Rules:
   * - Respects a realistic minimum acceptable living floor (~100k/day, scaled by period).
   * - Always encourages reducing expense & increasing income; NEVER suggests increasing
   *   spending above the user's current expense level just to match the savings target.
   */
  function predictNextPeriodRecovery(plan, cashflow, trackingPeriod) {
    const pKey = PERIOD_CONFIG[trackingPeriod] ? trackingPeriod : 'day';
    const pCfg = getPeriodConfig(pKey);
    const requiredPerPeriod = plan.adaptive[pKey];
    const latest = cashflow.latestEntry;

    // Minimum acceptable daily floor: 100,000 VND/day (700k/week, ~3M/month)
    const minAcceptableExpense = Math.round(100000 * pCfg.days);
    const minAcceptableIncome = Math.round(100000 * pCfg.days);

    if (!latest) {
      const predictedMaxExpense = minAcceptableExpense;
      const predictedIncome = Math.max(minAcceptableIncome, predictedMaxExpense + requiredPerPeriod);
      return {
        hasAlert: false,
        isLatestDeficit: false,
        isOverallDeficit: false,
        mode: 'no_data',
        period: pKey,
        periodLabel: pCfg.label,
        periodLower: pCfg.lower,
        nextLabel: pCfg.nextLabel,
        deficitAmount: 0,
        baseRequiredSavings: requiredPerPeriod,
        nextRequiredSavings: requiredPerPeriod,
        predictedIncome,
        predictedMaxExpense,
        incomeBoostAmount: 0,
        expenseCutAmount: 0
      };
    }

    const latestInc = Math.max(0, Number(latest.income) || 0);
    const latestExp = Math.max(0, Number(latest.expense) || 0);
    const latestNet = latestInc - latestExp;
    const isLatestDeficit = latestExp > latestInc;
    const isOverallDeficit = cashflow.avgNet < 0;

    const deficitAmount = isLatestDeficit ? (latestExp - latestInc) : Math.max(0, requiredPerPeriod - latestNet);

    // Next-period target savings: if Chi > Thu, add deficit to recover immediately
    const nextRequiredSavings = isLatestDeficit
      ? requiredPerPeriod + deficitAmount
      : Math.max(requiredPerPeriod, requiredPerPeriod + Math.max(0, requiredPerPeriod - latestNet) * 0.5);

    const refIncome = Math.max(cashflow.avgIncome, latestInc);
    const refExpense = Math.max(cashflow.avgExpense, latestExp);
    const currentBaselineExpense = latestExp > 0
      ? Math.min(cashflow.avgExpense || latestExp, latestExp)
      : cashflow.avgExpense;

    // Never push expense below 100k/day floor (unless user already spends less than that),
    // and NEVER recommend spending MORE than current expense!
    const effectiveMinExpense = currentBaselineExpense > 0
      ? Math.min(currentBaselineExpense, minAcceptableExpense)
      : minAcceptableExpense;

    let predictedMaxExpense = currentBaselineExpense > 0 ? currentBaselineExpense : minAcceptableExpense;
    let predictedIncome = Math.max(minAcceptableIncome, predictedMaxExpense + nextRequiredSavings);

    if (isLatestDeficit || latestNet < requiredPerPeriod) {
      // Deficit or below target: encourage trimming expense (down to at least 100k/day floor)
      // and increasing income to cover the remaining gap.
      const affordableExpAtCurrentIncome = refIncome - nextRequiredSavings;
      if (affordableExpAtCurrentIncome >= effectiveMinExpense && affordableExpAtCurrentIncome < predictedMaxExpense) {
        predictedMaxExpense = affordableExpAtCurrentIncome;
        predictedIncome = Math.max(minAcceptableIncome, refIncome);
      } else {
        // Trim expense realistically (up to 40% reduction, never below 100k/day floor)
        const targetTrimmedExp = Math.max(effectiveMinExpense, refExpense * 0.6);
        predictedMaxExpense = Math.min(refExpense, targetTrimmedExp);
        predictedIncome = Math.max(minAcceptableIncome, predictedMaxExpense + nextRequiredSavings);
      }
    } else {
      // On track (maintain): keep expense at or below current baseline (NEVER increase chi!),
      // and show the minimum income needed to sustain the goal.
      predictedMaxExpense = currentBaselineExpense > 0 ? currentBaselineExpense : minAcceptableExpense;
      predictedIncome = Math.max(minAcceptableIncome, predictedMaxExpense + nextRequiredSavings);
    }

    const expenseCutAmount = Math.max(0, refExpense - predictedMaxExpense);
    const incomeBoostAmount = Math.max(0, predictedIncome - refIncome);

    return {
      hasAlert: isLatestDeficit || isOverallDeficit,
      isLatestDeficit,
      isOverallDeficit,
      mode: isLatestDeficit ? 'deficit_recovery' : (latestNet < requiredPerPeriod ? 'catch_up' : 'maintain'),
      period: pKey,
      periodLabel: pCfg.label,
      periodLower: pCfg.lower,
      nextLabel: pCfg.nextLabel,
      latestDate: latest.date,
      latestIncome: latestInc,
      latestExpense: latestExp,
      latestNet,
      deficitAmount,
      baseRequiredSavings: requiredPerPeriod,
      nextRequiredSavings,
      predictedIncome,
      predictedMaxExpense,
      incomeBoostAmount,
      expenseCutAmount
    };
  }

  /**
   * Algorithm 5: Goal-Seeking Income & Expense Predictor
   * Directly predicts:
   *  - targetIncome: how much income is needed (encourages increasing income)
   *  - minExpense: minimum/recommended expense (encourages reducing expense, realistic floor 50k-100k/day)
   */
  function optimizeIncomeExpense(plan, cashflow, selectedPeriod) {
    const periodKey = PERIOD_CONFIG[selectedPeriod] ? selectedPeriod : 'day';
    const pCfg = getPeriodConfig(periodKey);
    const mult = pCfg.days;

    const requiredSavings = plan.adaptive[periodKey];
    const currentIncome = cashflow.dailyIncome * mult;
    const currentExpense = cashflow.dailyExpense * mult;
    const currentNet = currentIncome - currentExpense;
    const gap = requiredSavings - currentNet;

    // Realistic daily minimum floor: 50k - 100k/day (scaled by period)
    const floorLow = Math.round(50000 * mult);
    const floorHigh = Math.round(100000 * mult);
    const defaultMinExpense = Math.round(80000 * mult); // midpoint in 50k-100k/day

    if (!cashflow.hasData || (currentIncome === 0 && currentExpense === 0)) {
      const suggestedMinExpense = defaultMinExpense;
      const suggestedIncome = Math.max(floorHigh, suggestedMinExpense + requiredSavings);
      return {
        period: periodKey,
        periodLabel: pCfg.label,
        hasBaselineData: false,
        requiredSavings,
        currentIncome: 0,
        currentExpense: 0,
        currentNet: 0,
        gap: requiredSavings,
        surplus: 0,
        floorLow,
        floorHigh,
        status: requiredSavings === 0 ? 'achieved' : 'needs_data',
        recommended: {
          targetIncome: suggestedIncome,
          maxExpense: suggestedMinExpense,
          minExpense: suggestedMinExpense,
          incomeIncrease: suggestedIncome,
          expenseReduction: 0,
          targetSavings: requiredSavings,
          targetSavingsRate: suggestedIncome > 0 ? (requiredSavings / suggestedIncome) * 100 : 0
        }
      };
    }

    // Encourage reducing expense, never below 50k/day floor (unless user already spends less than 50k/day),
    // and never suggesting MORE spending than currentExpense!
    const effectiveFloor = currentExpense > 0 ? Math.min(currentExpense, floorLow) : floorLow;

    let recMinExpense = currentExpense;
    if (gap > 0) {
      // Need to close gap: aim to cut up to 35% of expense (or full gap), floored at 50k-100k/day
      const preferredCut = Math.min(gap * 0.6, currentExpense * 0.35);
      const reduced = currentExpense - preferredCut;
      const realisticFloor = currentExpense >= floorHigh ? floorHigh : effectiveFloor;
      recMinExpense = Math.max(effectiveFloor, Math.min(currentExpense, Math.max(reduced, Math.min(currentExpense, realisticFloor))));
      // If currentExpense is between 50k and 100k, allow trimming toward 50k floor
      if (reduced < realisticFloor && reduced >= effectiveFloor) {
        recMinExpense = Math.max(effectiveFloor, reduced);
      }
    } else {
      // Already on track: still encourage gentle 10% expense trim down toward 50k-100k floor
      const gentleTrim = currentExpense * 0.9;
      recMinExpense = currentExpense > floorHigh
        ? Math.max(floorHigh, gentleTrim)
        : Math.max(effectiveFloor, gentleTrim);
    }

    recMinExpense = Math.min(currentExpense, Math.max(effectiveFloor, recMinExpense));

    // Encourage increasing income to cover requiredSavings + recMinExpense (and at least >= floorHigh)
    const minIncomeForGoal = recMinExpense + requiredSavings;
    const recIncome = Math.max(floorHigh, currentIncome, minIncomeForGoal);

    const incomeIncrease = Math.max(0, recIncome - currentIncome);
    const expenseReduction = Math.max(0, currentExpense - recMinExpense);

    const status = plan.isCompleted
      ? 'achieved'
      : gap <= 0
        ? 'on_track'
        : incomeIncrease <= currentIncome * 0.25
          ? 'adjustable'
          : 'critical';

    return {
      period: periodKey,
      periodLabel: pCfg.label,
      hasBaselineData: true,
      requiredSavings,
      currentIncome,
      currentExpense,
      currentNet,
      gap,
      surplus: Math.max(0, -gap),
      floorLow,
      floorHigh,
      status,
      recommended: {
        targetIncome: recIncome,
        maxExpense: recMinExpense,
        minExpense: recMinExpense,
        incomeIncrease,
        expenseReduction,
        targetSavings: requiredSavings,
        targetSavingsRate: recIncome > 0 ? (requiredSavings / recIncome) * 100 : 0
      }
    };
  }

  /**
   * Algorithm 6: Financial Health Score (0-100) & Vietnamese Smart Commentary
   */
  function generateInsights(plan, cashflow, optimization, recovery) {
    const insights = [];
    const fmt = (n) => `${Math.round(n).toLocaleString('vi-VN')} đ`;

    if (!cashflow.hasData) {
      return {
        healthScore: 0,
        healthGrade: 'Chưa có dữ liệu',
        healthTone: 'neutral',
        summaryHeadline: 'Hãy nhập khoản Thu và Chi đầu tiên để nhận đánh giá và dự đoán tự động.',
        insights: [
          {
            tone: 'info',
            title: 'Bắt đầu ghi nhận thu – chi',
            detail: `Mục tiêu của bạn cần tiết kiệm ${fmt(optimization.requiredSavings)}/${optimization.periodLabel.toLowerCase()}. Hãy nhập số tiền Thu và Chi thực tế để hệ thống đánh giá ngay.`
          }
        ]
      };
    }

    let paceScore = 0;
    if (plan.isCompleted || optimization.requiredSavings <= 0) {
      paceScore = 50;
    } else if (optimization.currentNet <= 0) {
      paceScore = 0;
    } else {
      paceScore = clamp((optimization.currentNet / optimization.requiredSavings) * 50, 0, 50);
    }

    const rateScore = cashflow.savingsRate <= 0 ? 0 : clamp((cashflow.savingsRate / 30) * 30, 0, 30);
    const consistencyScore = clamp((1 - cashflow.deficitCount / Math.max(1, cashflow.count)) * 20, 0, 20);
    const healthScore = Math.round(clamp(paceScore + rateScore + consistencyScore, 0, 100));

    let healthGrade = 'Cần điều chỉnh gấp';
    let healthTone = 'danger';
    if (healthScore >= 82) {
      healthGrade = 'Rất xuất sắc';
      healthTone = 'success';
    } else if (healthScore >= 65) {
      healthGrade = 'Ổn định & Khả thi';
      healthTone = 'good';
    } else if (healthScore >= 42) {
      healthGrade = 'Cần tối ưu thêm';
      healthTone = 'warning';
    }

    const pLower = optimization.periodLabel.toLowerCase();
    let summaryHeadline = '';

    if (plan.isCompleted) {
      summaryHeadline = 'Chúc mừng! Bạn đã hoàn thành 100% mục tiêu tiết kiệm.';
      insights.push({
        tone: 'success',
        title: 'Đã chạm đích mục tiêu',
        detail: `Tổng tiền đã tiết kiệm (${fmt(plan.currentSaved)}) đã đạt hạn mức ${fmt(plan.targetAmount)}.`
      });
    } else if (recovery.isLatestDeficit) {
      summaryHeadline = `Cảnh báo: Kỳ gần nhất Chi lớn hơn Thu ${fmt(recovery.deficitAmount)}!`;
      insights.push({
        tone: 'danger',
        title: `Cần bù thâm hụt vào ${recovery.nextLabel}`,
        detail: `Để không bị hụt mục tiêu, ${recovery.nextLabel} bạn nên đạt mức Thu tối thiểu ${fmt(recovery.predictedIncome)} và giữ Chi tối đa ${fmt(recovery.predictedMaxExpense)}.`
      });
    } else if (optimization.gap <= 0) {
      summaryHeadline = `Rất tốt! Trung bình mỗi ${pLower} bạn đang tiết kiệm vượt kế hoạch ${fmt(optimization.surplus)}.`;
      insights.push({
        tone: 'success',
        title: 'Nhịp tiết kiệm đang vượt mục tiêu',
        detail: `Bạn đang tích lũy trung bình ${fmt(optimization.currentNet)}/${pLower}, cao hơn mức yêu cầu ${fmt(optimization.requiredSavings)}/${pLower}.`
      });
    } else {
      summaryHeadline = `Trung bình đang thiếu ${fmt(optimization.gap)}/${pLower} so với mục tiêu.`;
      insights.push({
        tone: 'warning',
        title: 'Đề xuất điều chỉnh Thu – Chi',
        detail: `Hãy cố gắng nâng Thu lên khoảng ${fmt(optimization.recommended.targetIncome)}/${pLower} và giới hạn Chi tối đa ${fmt(optimization.recommended.maxExpense)}/${pLower} để kịp tiến độ.`
      });
    }

    if (cashflow.totalIncome > 0) {
      insights.push({
        tone: cashflow.savingsRate >= 20 ? 'success' : 'info',
        title: `Tỷ lệ tiết kiệm tổng: ${cashflow.savingsRate.toFixed(1)}% thu nhập`,
        detail: `Tổng Thu ${fmt(cashflow.totalIncome)} — Tổng Chi ${fmt(cashflow.totalExpense)} (chiếm ${cashflow.expenseRatio.toFixed(1)}% thu nhập).`
      });
    }

    return {
      healthScore,
      healthGrade,
      healthTone,
      summaryHeadline,
      insights
    };
  }

  /**
   * Algorithm 7: Savings Streak Calculator
   * Counts consecutive calendar days with net savings > 0.
   * If a full day is missed (neither today nor yesterday saved) or today is in deficit,
   * the flame is extinguished (isLit = false, currentStreak = 0).
   */
  function calculateSavingsStreak(entries, referenceDate) {
    const list = Array.isArray(entries) ? entries : [];
    const today = toStartOfDay(referenceDate || new Date());
    const todayStr = formatISODate(today);
    const yesterdayStr = formatISODate(addDays(today, -1));

    // Aggregate net savings per calendar date (YYYY-MM-DD)
    const dayMap = {};
    list.forEach((e) => {
      if (!e || !e.date) return;
      const dStr = formatISODate(e.date);
      const inc = Math.max(0, Number(e.income) || 0);
      const exp = Math.max(0, Number(e.expense) || 0);
      if (!dayMap[dStr]) {
        dayMap[dStr] = { date: dStr, income: 0, expense: 0, net: 0 };
      }
      dayMap[dStr].income += inc;
      dayMap[dStr].expense += exp;
      dayMap[dStr].net = dayMap[dStr].income - dayMap[dStr].expense;
    });

    const savedDates = Object.keys(dayMap)
      .filter((d) => dayMap[d].net > 0)
      .sort();
    const deficitDates = Object.keys(dayMap)
      .filter((d) => dayMap[d].net <= 0)
      .sort();
    const savedSet = new Set(savedDates);

    // Longest streak across all history
    let longestStreak = 0;
    let running = 0;
    let prevDate = null;
    for (let i = 0; i < savedDates.length; i++) {
      const cur = savedDates[i];
      if (prevDate && diffDays(prevDate, cur) === 1) {
        running += 1;
      } else {
        running = 1;
      }
      if (running > longestStreak) longestStreak = running;
      prevDate = cur;
    }

    // Current active streak (flame lights up when >= 2 consecutive saved days;
    // resets to 0 and extinguishes when the consecutive streak is broken)
    const todayRecord = dayMap[todayStr];
    const savedToday = savedSet.has(todayStr);
    const todayFailed = Boolean(todayRecord && todayRecord.net <= 0);
    const savedYesterday = savedSet.has(yesterdayStr);

    let currentStreak = 0;
    let isLit = false;
    let status = 'extinguished'; // 'lit' | 'at_risk' | 'warming' | 'extinguished'

    if (savedToday) {
      let cursor = today;
      while (savedSet.has(formatISODate(cursor))) {
        currentStreak += 1;
        cursor = addDays(cursor, -1);
      }
      if (currentStreak >= 2) {
        isLit = true;
        status = 'lit';
      } else {
        isLit = false;
        status = 'warming';
      }
    } else if (!todayFailed && savedYesterday) {
      let cursor = addDays(today, -1);
      while (savedSet.has(formatISODate(cursor))) {
        currentStreak += 1;
        cursor = addDays(cursor, -1);
      }
      if (currentStreak >= 2) {
        isLit = true;
        status = 'at_risk';
      } else {
        isLit = false;
        status = 'warming';
      }
    } else {
      isLit = false;
      currentStreak = 0;
      status = 'extinguished';
    }

    return {
      currentStreak,
      longestStreak,
      isLit,
      status,
      savedToday,
      totalSavedDays: savedDates.length,
      savedDates,
      deficitDates,
      dayMap
    };
  }

  const EXPENSE_TAGS = [
    { id: 'shopping', label: 'Mua sắm', color: '#F59E0B' },
    { id: 'food', label: 'Ăn', color: '#2563EB' },
    { id: 'drink', label: 'Uống', color: '#0EA5E9' },
    { id: 'other', label: 'Khác', color: '#64748B' }
  ];

  /**
   * Algorithm 8: Weekly Summary & Expense Tag Frequency Ranking (last 7 days)
   * Counts how often each expense category appeared in the last 7 days and sorts descending.
   */
  function analyzeWeeklyExpenseTags(entries, referenceDate) {
    const list = Array.isArray(entries) ? entries : [];
    const today = toStartOfDay(referenceDate || new Date());
    const startOfWeekWindow = addDays(today, -6); // 7-day rolling window inclusive of today

    let weeklyIncome = 0;
    let weeklyExpense = 0;
    let weeklyEntryCount = 0;
    let totalTagOccurrences = 0;

    const counts = {};
    EXPENSE_TAGS.forEach((t) => {
      counts[t.id] = { id: t.id, label: t.label, color: t.color, count: 0, associatedExpense: 0 };
    });

    list.forEach((e) => {
      if (!e || !e.date) return;
      const d = toStartOfDay(e.date);
      const delta = diffDays(d, today);
      if (delta < 0 || delta > 6) return;

      const inc = Math.max(0, Number(e.income) || 0);
      const exp = Math.max(0, Number(e.expense) || 0);
      weeklyIncome += inc;
      weeklyExpense += exp;
      weeklyEntryCount += 1;

      const tags = Array.isArray(e.tags) ? e.tags : [];
      const uniqueTags = [...new Set(tags)].filter((id) => Boolean(counts[id]));
      if (uniqueTags.length > 0) {
        const splitExp = exp / uniqueTags.length;
        uniqueTags.forEach((id) => {
          counts[id].count += 1;
          counts[id].associatedExpense += splitExp;
          totalTagOccurrences += 1;
        });
      }
    });

    const ranking = Object.values(counts)
      .map((item) => ({
        ...item,
        sharePercent: totalTagOccurrences > 0 ? (item.count / totalTagOccurrences) * 100 : 0
      }))
      .sort((a, b) => (b.count - a.count) || (b.associatedExpense - a.associatedExpense));

    const topItem = ranking.length > 0 && ranking[0].count > 0 ? ranking[0] : null;

    return {
      startDate: formatISODate(startOfWeekWindow),
      endDate: formatISODate(today),
      weeklyEntryCount,
      weeklyIncome,
      weeklyExpense,
      weeklyNet: weeklyIncome - weeklyExpense,
      totalTagOccurrences,
      ranking,
      topItem
    };
  }

  return {
    PERIOD_CONFIG,
    DAYS_PER_WEEK,
    DAYS_PER_MONTH,
    EXPENSE_TAGS,
    diffDays,
    addDays,
    formatISODate,
    getPeriodConfig,
    getPeriodDays,
    convertPeriodAmount,
    computeGoalProgress,
    calculateSavingsPlan,
    analyzeCashflow,
    evaluateEntry,
    predictNextPeriodRecovery,
    optimizeIncomeExpense,
    generateInsights,
    calculateSavingsStreak,
    analyzeWeeklyExpenseTags
  };
});
