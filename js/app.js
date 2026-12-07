(function (root) {
  'use strict';

  const algo = root.SaveSmartAlgo;
  const storage = root.SaveSmartStorage;
  const charts = root.SaveSmartCharts;
  const cloud = root.SaveSmartCloud;

  let state = storage.loadState();
  let toastTimer = null;
  let authMode = 'login'; // 'login' | 'register'
  let lastCloudSyncTs = 0;
  const _nowInit = new Date();
  let calendarYear = _nowInit.getFullYear();
  let calendarMonth = _nowInit.getMonth();

  function updateSyncStatusUI(syncState) {
    const dot = $('topbarSyncDot');
    const pill = $('profileSyncStatus');
    if (dot) {
      dot.classList.toggle('is-syncing', syncState === 'syncing');
    }
    if (pill) {
      pill.className = 'sync-status-pill';
      if (syncState === 'syncing') {
        pill.classList.add('is-syncing');
        pill.textContent = 'Đang đồng bộ đám mây...';
      } else if (syncState === 'error') {
        pill.classList.add('is-error');
        pill.textContent = 'Lỗi đồng bộ — sẽ thử lại';
      } else {
        pill.classList.add('is-synced');
        pill.textContent = 'Đã sao lưu & đồng bộ đa thiết bị';
      }
    }
  }

  function persistState() {
    storage.saveState(state);
    if (cloud && cloud.isConfigured() && cloud.getCurrentUser()) {
      cloud.schedulePushState(state, updateSyncStatusUI);
    }
  }

  const $ = (id) => document.getElementById(id);

  function parseVND(str) {
    if (typeof str === 'number') return Math.max(0, Math.round(str));
    const digits = String(str || '').replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }

  function formatInputVND(num) {
    const clean = Math.max(0, Math.round(Number(num) || 0));
    return clean === 0 ? '' : clean.toLocaleString('vi-VN');
  }

  function formatMoney(num) {
    return `${Math.round(Number(num) || 0).toLocaleString('vi-VN')} đ`;
  }

  function formatDisplayDate(iso) {
    if (!iso) return '--';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message) {
    const toast = $('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3000);
  }

  function getActiveGoal() {
    return state.goals.find((g) => g.id === state.activeGoalId) || state.goals[0];
  }

  function getActiveEntries(goalId) {
    return state.entries.filter((e) => e.goalId === goalId);
  }

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    state.theme = mode;
    const sun = $('iconSun');
    const moon = $('iconMoon');
    if (sun && moon) {
      sun.hidden = mode !== 'dark';
      moon.hidden = mode === 'dark';
    }
  }

  function bindCurrencyFormatting(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener('input', () => {
      const val = parseVND(inputEl.value);
      inputEl.value = val > 0 ? val.toLocaleString('vi-VN') : '';
    });
  }

  function renderGoalTabs(activeGoal) {
    const tabsEl = $('goalTabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = state.goals.map((g) => {
      const active = g.id === activeGoal.id;
      const pCfg = algo.getPeriodConfig(g.trackingPeriod);
      return `<button type="button" class="goal-tab ${active ? 'is-active' : ''}" role="tab" aria-selected="${active}" data-goal-id="${escapeHtml(g.id)}">${escapeHtml(g.name)} (${pCfg.label})</button>`;
    }).join('');

    tabsEl.querySelectorAll('.goal-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeGoalId = btn.getAttribute('data-goal-id');
        persistState();
        resetEntryForm();
        renderAll();
      });
    });
  }

  function renderBigSummary(cashflow, goal) {
    const pCfg = algo.getPeriodConfig(goal.trackingPeriod);

    $('topbarPeriodLabel').textContent = `Theo ${pCfg.label}`;
    $('entryCycleLabel').textContent = `Theo ${pCfg.label}`;
    document.querySelectorAll('.js-period-label').forEach((el) => {
      el.textContent = pCfg.lower;
    });

    $('heroTotalIncome').textContent = formatMoney(cashflow.totalIncome);
    $('heroAvgIncome').textContent = cashflow.hasData
      ? `Trung bình: ${formatMoney(cashflow.avgIncome)} / ${pCfg.lower} (${cashflow.count} kỳ đã nhập)`
      : `Chưa có dữ liệu thu theo ${pCfg.lower}`;

    $('heroTotalExpense').textContent = formatMoney(cashflow.totalExpense);
    $('heroAvgExpense').textContent = cashflow.hasData
      ? `Trung bình: ${formatMoney(cashflow.avgExpense)} / ${pCfg.lower} (${cashflow.expenseRatio.toFixed(1)}% thu nhập)`
      : `Chưa có dữ liệu chi theo ${pCfg.lower}`;

    const netSign = cashflow.totalNet > 0 ? '+' : '';
    $('heroTotalSavedNet').textContent = `${netSign}${formatMoney(cashflow.totalNet)}`;
    $('heroAvgNet').textContent = cashflow.hasData
      ? `Trung bình: ${cashflow.avgNet >= 0 ? '+' : ''}${formatMoney(cashflow.avgNet)} / ${pCfg.lower} (Tiết kiệm ${cashflow.savingsRate.toFixed(1)}%)`
      : 'Tiết kiệm ròng = Tổng Thu - Tổng Chi';

    $('heroSavingsCard').classList.toggle('is-negative', cashflow.totalNet < 0);

    charts.renderCashflowVisualBar($('cashflowVisualBar'), cashflow);
  }

  function renderGoalDonutAndPace(goal, progress, plan, optimization) {
    $('goalTitle').textContent = goal.name;
    $('goalDateRange').textContent = `${formatDisplayDate(plan.startDate)} → ${formatDisplayDate(plan.targetDate)}`;
    $('goalTargetAmount').textContent = formatMoney(plan.targetAmount);
    $('goalInitialSaved').textContent = formatMoney(plan.initialSaved);

    if (plan.isCompleted) {
      $('goalDaysRemainingLabel').textContent = 'Đã hoàn thành 100%';
    } else if (plan.isOverdue) {
      $('goalDaysRemainingLabel').textContent = `Quá hạn ${Math.abs(plan.rawDaysRemaining)} ngày`;
    } else {
      $('goalDaysRemainingLabel').textContent = `Còn ${plan.daysRemaining} ngày`;
    }

    const pill = $('goalStatusPill');
    pill.className = 'status-pill';
    if (plan.isCompleted) {
      pill.textContent = 'Hoàn thành';
      pill.classList.add('tone-success');
    } else if (optimization.status === 'on_track') {
      pill.textContent = 'Đúng tiến độ';
      pill.classList.add('tone-success');
    } else if (optimization.status === 'adjustable') {
      pill.textContent = 'Cần tối ưu nhẹ';
      pill.classList.add('tone-warning');
    } else if (optimization.status === 'critical') {
      pill.textContent = 'Cần điều chỉnh gấp';
      pill.classList.add('tone-danger');
    } else {
      pill.textContent = 'Chờ nhập Thu – Chi';
    }

    charts.renderGoalDonutChart($('goalDonutChart'), progress);

    // Algorithmic pace cards
    $('paceValDay').textContent = formatMoney(plan.adaptive.day);
    $('paceValWeek').textContent = formatMoney(plan.adaptive.week);
    $('paceValMonth').textContent = formatMoney(plan.adaptive.month);

    $('paceBaseDay').textContent = `Kế hoạch ban đầu: ${formatMoney(plan.baseline.day)} / ngày`;
    $('paceBaseWeek').textContent = `Kế hoạch ban đầu: ${formatMoney(plan.baseline.week)} / tuần`;
    $('paceBaseMonth').textContent = `Kế hoạch ban đầu: ${formatMoney(plan.baseline.month)} / tháng`;

    document.querySelectorAll('.pace-row-card').forEach((card) => {
      card.classList.toggle('is-active', card.getAttribute('data-period-card') === goal.trackingPeriod);
    });
  }

  function renderNextPeriodRecovery(recovery) {
    const card = $('recoveryCard');
    const badge = $('recoveryBadge');
    const title = $('recoveryTitle');
    const desc = $('recoveryDesc');
    const metrics = $('recoveryMetrics');

    card.className = 'card recovery-card';

    if (recovery.mode === 'no_data') {
      badge.textContent = `Dự đoán ${recovery.nextLabel}`;
      title.textContent = `Mức Thu – Chi dự kiến cho ${recovery.nextLabel}`;
      desc.textContent = 'Bạn chưa nhập bản ghi Thu – Chi nào. Dưới đây là mức dự đoán ban đầu để đạt đúng mục tiêu tiết kiệm.';
      metrics.innerHTML = `
        <div class="rec-box">
          <span class="rec-box-label">Mức Thu đề xuất</span>
          <strong class="rec-box-val text-blue">${formatMoney(recovery.predictedIncome)}</strong>
          <span class="rec-box-note">Ước tính ở tỷ lệ tiết kiệm 25%</span>
        </div>
        <div class="rec-box">
          <span class="rec-box-label">Mức Chi tối đa</span>
          <strong class="rec-box-val text-amber">${formatMoney(recovery.predictedMaxExpense)}</strong>
          <span class="rec-box-note">Không vượt mức này để đủ tiết kiệm</span>
        </div>
        <div class="rec-box">
          <span class="rec-box-label">Cần tiết kiệm</span>
          <strong class="rec-box-val text-green">${formatMoney(recovery.nextRequiredSavings)}</strong>
          <span class="rec-box-note">Mục tiêu cho ${recovery.nextLabel}</span>
        </div>
      `;
      return;
    }

    if (recovery.isLatestDeficit) {
      card.classList.add('is-alert');
      badge.textContent = `Cảnh báo Chi > Thu (${formatDisplayDate(recovery.latestDate)})`;
      title.textContent = `Dự đoán mức Thu & Chi cần cho ${recovery.nextLabel}`;
      desc.innerHTML = `Vào ngày <strong>${formatDisplayDate(recovery.latestDate)}</strong>, bạn chi <strong>${formatMoney(recovery.latestExpense)}</strong> vượt thu <strong>${formatMoney(recovery.latestIncome)}</strong> (âm <strong class="text-danger">${formatMoney(recovery.deficitAmount)}</strong>). Để bù lại khoản thâm hụt và giữ đúng mục tiêu tiết kiệm, <strong>${recovery.nextLabel}</strong> bạn nên:`;
    } else if (recovery.mode === 'catch_up') {
      card.classList.add('is-catchup');
      badge.textContent = `Gợi ý cho ${recovery.nextLabel}`;
      title.textContent = `Điều chỉnh nhẹ Thu – Chi cho ${recovery.nextLabel}`;
      desc.innerHTML = `Kỳ gần nhất (${formatDisplayDate(recovery.latestDate)}) bạn tiết kiệm được <strong>${formatMoney(recovery.latestNet)}</strong>, còn thiếu nhẹ so với mức <strong>${formatMoney(recovery.baseRequiredSavings)}/${recovery.periodLower}</strong>. Dự đoán mục tiêu cho <strong>${recovery.nextLabel}</strong>:`;
    } else {
      card.classList.add('is-good');
      badge.textContent = `Đang đi đúng hướng`;
      title.textContent = `Duy trì mức Thu – Chi cho ${recovery.nextLabel}`;
      desc.innerHTML = `Kỳ gần nhất (${formatDisplayDate(recovery.latestDate)}) bạn tiết kiệm đạt <strong>${formatMoney(recovery.latestNet)}</strong> — vượt kế hoạch! Hãy tiếp tục giữ nhịp cho <strong>${recovery.nextLabel}</strong>:`;
    }

    metrics.innerHTML = `
      <div class="rec-box">
        <span class="rec-box-label">Thu tối thiểu cần đạt (${recovery.nextLabel})</span>
        <strong class="rec-box-val text-blue">${formatMoney(recovery.predictedIncome)}</strong>
        <span class="rec-box-note">${recovery.incomeBoostAmount > 0 ? `Cần tăng thu thêm +${formatMoney(recovery.incomeBoostAmount)}` : 'Giữ hoặc tăng thu thêm để sớm chạm đích'}</span>
      </div>
      <div class="rec-box">
        <span class="rec-box-label">Chi tối đa khuyến nghị (${recovery.nextLabel})</span>
        <strong class="rec-box-val text-amber">${formatMoney(recovery.predictedMaxExpense)}</strong>
        <span class="rec-box-note">${recovery.expenseCutAmount > 0 ? `Khuyến khích giảm chi -${formatMoney(recovery.expenseCutAmount)} (tối thiểu ~100k/ngày)` : 'Không tăng chi vượt mức này (có thể tiết giảm thêm)'}</span>
      </div>
      <div class="rec-box">
        <span class="rec-box-label">Cần tiết kiệm (${recovery.nextLabel})</span>
        <strong class="rec-box-val text-green">${formatMoney(recovery.nextRequiredSavings)}</strong>
        <span class="rec-box-note">${recovery.isLatestDeficit ? `Gồm ${formatMoney(recovery.baseRequiredSavings)} định mức + ${formatMoney(recovery.deficitAmount)} bù âm` : `Định mức tiết kiệm mỗi ${recovery.periodLower}`}</span>
      </div>
    `;
  }

  function getTagLabel(tagId) {
    const found = (algo.EXPENSE_TAGS || []).find((t) => t.id === tagId);
    return found ? found.label : tagId;
  }

  function getSelectedEntryTags() {
    return Array.from(document.querySelectorAll('input[name="entryTags"]:checked')).map((el) => el.value);
  }

  function setSelectedEntryTags(tags) {
    const set = new Set(Array.isArray(tags) ? tags : []);
    document.querySelectorAll('input[name="entryTags"]').forEach((el) => {
      el.checked = set.has(el.value);
    });
  }

  function renderDirectPrediction(optimization) {
    const grid = $('directPredictGrid');
    if (!grid) return;
    const pLower = optimization.periodLabel.toLowerCase();
    const rec = optimization.recommended;

    if (optimization.status === 'achieved') {
      grid.innerHTML = `
        <div class="predict-card is-income" style="grid-column: 1 / -1;">
          <span class="predict-label">Mục tiêu đã hoàn thành 100%</span>
          <strong class="predict-val text-green">Chúc mừng bạn!</strong>
          <span class="predict-hint">Bạn đã tích lũy đủ hạn mức mục tiêu. Hãy đặt mục tiêu mới để tiếp tục duy trì thói quen tốt.</span>
        </div>
      `;
      return;
    }

    const incHint = !optimization.hasBaselineData
      ? `Đủ để chi tối thiểu ${formatMoney(rec.minExpense)} và tiết kiệm ${formatMoney(optimization.requiredSavings)}/${pLower}.`
      : (rec.incomeIncrease > 0
          ? `Khuyến khích tăng thu thêm +${formatMoney(rec.incomeIncrease)}/${pLower} so với hiện tại.`
          : `Mức thu hiện tại đang ổn — tiếp tục duy trì hoặc tăng thêm để sớm về đích.`);

    const expHint = !optimization.hasBaselineData
      ? `Mức sàn chi tối thiểu thực tế (${formatMoney(optimization.floorLow)} – ${formatMoney(optimization.floorHigh)}/${pLower}).`
      : (rec.expenseReduction > 0
          ? `Khuyến khích giảm chi -${formatMoney(rec.expenseReduction)}/${pLower} (sàn tối thiểu ${formatMoney(optimization.floorLow)} – ${formatMoney(optimization.floorHigh)}).`
          : `Đang ở mức chi gọn gàng (ngưỡng sàn tối thiểu ${formatMoney(optimization.floorLow)} – ${formatMoney(optimization.floorHigh)}/${pLower}).`);

    grid.innerHTML = `
      <div class="predict-card is-income">
        <span class="predict-label">Khoản Thu cần đạt / ${pLower}</span>
        <strong class="predict-val text-blue">${formatMoney(rec.targetIncome)}</strong>
        <span class="predict-hint">${incHint}</span>
      </div>
      <div class="predict-card is-expense">
        <span class="predict-label">Khoản Chi ít nhất khuyến nghị / ${pLower}</span>
        <strong class="predict-val text-amber">${formatMoney(rec.minExpense)}</strong>
        <span class="predict-hint">${expHint}</span>
      </div>
    `;
  }

  function renderWeeklySummary(entries, today) {
    const weekly = algo.analyzeWeeklyExpenseTags(entries, today);
    $('weeklyDateRange').textContent = `Tổng kết 7 ngày (${formatDisplayDate(weekly.startDate)} → ${formatDisplayDate(weekly.endDate)}) — sắp xếp theo tần suất xuất hiện nhiều nhất.`;

    const netSign = weekly.weeklyNet > 0 ? '+' : '';
    const netClass = weekly.weeklyNet >= 0 ? 'text-green' : 'text-danger';

    $('weeklyMiniStats').innerHTML = `
      <div class="weekly-stat-box">
        <span>Thu 7 ngày qua</span>
        <strong class="text-blue">${formatMoney(weekly.weeklyIncome)}</strong>
      </div>
      <div class="weekly-stat-box">
        <span>Chi 7 ngày qua</span>
        <strong class="text-amber">${formatMoney(weekly.weeklyExpense)}</strong>
      </div>
      <div class="weekly-stat-box">
        <span>Tiết kiệm tuần</span>
        <strong class="${netClass}">${netSign}${formatMoney(weekly.weeklyNet)}</strong>
      </div>
    `;

    const listEl = $('weeklyRankingList');
    const reflectionEl = $('weeklyReflection');

    if (weekly.totalTagOccurrences === 0) {
      listEl.innerHTML = '<div class="chart-empty">Tuần này chưa có bản ghi nào chọn hạng mục chi (Mua sắm, Ăn, Uống, Khác). Hãy chọn hạng mục khi nhập Thu – Chi để hệ thống tổng kết!</div>';
      reflectionEl.hidden = true;
      return;
    }

    const maxCount = Math.max(1, weekly.ranking[0].count);
    listEl.innerHTML = weekly.ranking.map((item, idx) => {
      const barPct = (item.count / maxCount) * 100;
      const isTop = idx === 0 && item.count > 0;
      return `
        <div class="rank-row ${isTop ? 'is-top' : ''}">
          <div class="rank-top">
            <div class="rank-left">
              <span class="rank-num">#${idx + 1}</span>
              <strong>${escapeHtml(item.label)}</strong>
              ${isTop ? '<span class="eval-pill tone-warning">Xuất hiện nhiều nhất</span>' : ''}
            </div>
            <span class="rank-count">${item.count} lần (${item.sharePercent.toFixed(0)}%)</span>
          </div>
          <div class="rank-bar-track">
            <div class="rank-bar-fill" style="width:${barPct.toFixed(1)}%; background:${item.color};"></div>
          </div>
        </div>
      `;
    }).join('');

    reflectionEl.hidden = false;
    const top = weekly.topItem;
    const second = weekly.ranking[1] && weekly.ranking[1].count > 0 ? weekly.ranking[1] : null;
    reflectionEl.innerHTML = second
      ? `<strong>Tự đánh giá tuần này:</strong> Bạn chi nhiều tần suất nhất cho <strong>${escapeHtml(top.label)} (${top.count} lần)</strong>, tiếp theo là <strong>${escapeHtml(second.label)} (${second.count} lần)</strong>. Hãy tự rà soát lại hai nhóm này xem khoản nào có thể tiết giảm trong tuần tới nhé!`
      : `<strong>Tự đánh giá tuần này:</strong> Nhóm chi xuất hiện nhiều nhất là <strong>${escapeHtml(top.label)} (${top.count} lần)</strong>. Hãy tự đánh giá xem mức chi này đã hợp lý với mục tiêu tiết kiệm của bạn chưa.`;
  }

  function renderInsights(advisory) {
    const ring = $('healthScoreRing');
    ring.className = `score-ring tone-${advisory.healthTone}`;
    $('healthScoreNumber').textContent = String(advisory.healthScore);
    $('healthGrade').textContent = advisory.healthGrade;
    $('healthHeadline').textContent = advisory.summaryHeadline;

    $('insightsList').innerHTML = advisory.insights.map((ins) => `
      <div class="insight-item tone-${ins.tone}">
        <div class="insight-title">${escapeHtml(ins.title)}</div>
        <p class="insight-detail">${escapeHtml(ins.detail)}</p>
      </div>
    `).join('');
  }

  function renderInstantEval(latestEntry, plan, goal) {
    const box = $('instantEvalBox');
    if (!latestEntry) {
      box.hidden = true;
      return;
    }

    const ev = algo.evaluateEntry(latestEntry, plan, goal.trackingPeriod);
    box.hidden = false;
    box.className = `instant-eval-box tone-${ev.tone}`;
    box.innerHTML = `
      <div class="eval-head">
        <span class="eval-date">Đánh giá ngày ${formatDisplayDate(latestEntry.date)}</span>
        <span class="eval-pill tone-${ev.tone}">${ev.badge}</span>
      </div>
      <p class="eval-text">${escapeHtml(ev.summary)}</p>
    `;
  }

  function renderEntriesList(entries, plan, goal) {
    const listEl = $('entryList');
    const sorted = entries.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    $('entryCountBadge').textContent = String(sorted.length);

    if (sorted.length === 0) {
      listEl.innerHTML = '<div class="chart-empty">Chưa có bản ghi Thu – Chi nào. Hãy nhập Ngày/Tháng/Năm, số tiền Thu và Chi ở khung phía trên!</div>';
      return;
    }

    listEl.innerHTML = sorted.map((entry) => {
      const ev = algo.evaluateEntry(entry, plan, goal.trackingPeriod);
      const netSign = ev.net > 0 ? '+' : '';
      const netClass = ev.net >= 0 ? 'text-green' : 'text-danger';

      const tagsHtml = Array.isArray(entry.tags) && entry.tags.length > 0
        ? `<div class="entry-tags-row">${entry.tags.map((t) => `<span class="entry-tag-badge">${escapeHtml(getTagLabel(t))}</span>`).join('')}</div>`
        : '';

      return `
        <div class="entry-item">
          <div class="entry-item-top">
            <span class="entry-date-label">${formatDisplayDate(entry.date)}</span>
            <span class="eval-pill tone-${ev.tone}">${ev.badge}</span>
          </div>
          ${tagsHtml}
          <div class="entry-money-grid">
            <div>
              <span class="entry-col-label">Thu</span>
              <span class="entry-money text-blue">${formatMoney(entry.income)}</span>
            </div>
            <div>
              <span class="entry-col-label">Chi</span>
              <span class="entry-money text-amber">${formatMoney(entry.expense)}</span>
            </div>
            <div>
              <span class="entry-col-label">Tiết kiệm</span>
              <span class="entry-money ${netClass}">${netSign}${formatMoney(ev.net)}</span>
            </div>
          </div>
          <div class="entry-item-foot">
            <span>${entry.note ? escapeHtml(entry.note) : escapeHtml(ev.summary)}</span>
            <div class="tx-item-actions">
              <button type="button" class="tx-act-btn" data-edit-entry="${escapeHtml(entry.id)}">Sửa</button>
              <button type="button" class="tx-act-btn del" data-del-entry="${escapeHtml(entry.id)}">Xóa</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-edit-entry]').forEach((btn) => {
      btn.addEventListener('click', () => startEditEntry(btn.getAttribute('data-edit-entry')));
    });
    listEl.querySelectorAll('[data-del-entry]').forEach((btn) => {
      btn.addEventListener('click', () => deleteEntry(btn.getAttribute('data-del-entry')));
    });
  }

  function renderStreakAndCalendar(entries, today) {
    const streak = algo.calculateSavingsStreak(entries, today);
    const todayIso = algo.formatISODate(today);

    // Topbar flame pill (lights up from >= 2 consecutive saved days; turns off & resets to 0 when broken)
    const pill = $('topbarStreakPill');
    const pillCount = $('topbarStreakCount');
    pill.className = 'streak-pill';
    if (streak.status === 'lit') {
      pill.classList.add('is-lit');
      pillCount.textContent = `${streak.currentStreak} ngày`;
      pill.title = `Ngọn lửa đang sáng! Đã để dành ${streak.currentStreak} ngày liên tiếp (Kỷ lục: ${streak.longestStreak} ngày)`;
    } else if (streak.status === 'at_risk') {
      pill.classList.add('is-at-risk');
      pillCount.textContent = `${streak.currentStreak} ngày`;
      pill.title = `Đang giữ chuỗi ${streak.currentStreak} ngày — hãy để dành hôm nay để giữ ngọn lửa không tắt!`;
    } else if (streak.status === 'warming') {
      pill.classList.add('is-extinguished');
      pillCount.textContent = `${streak.currentStreak} ngày`;
      pill.title = `Mới được 1 ngày — cần đủ 2 ngày để dành liên tiếp để thắp sáng ngọn lửa! (Kỷ lục: ${streak.longestStreak} ngày)`;
    } else {
      pill.classList.add('is-extinguished');
      pillCount.textContent = '0 ngày';
      pill.title = `Ngọn lửa đã tắt và trở về 0 (Kỷ lục: ${streak.longestStreak} ngày)`;
    }

    // History streak banner
    const banner = $('streakBanner');
    banner.className = 'streak-banner';
    $('streakRecordTag').textContent = `Kỷ lục: ${streak.longestStreak} ngày`;

    if (streak.status === 'lit') {
      banner.classList.add('is-lit');
      $('streakBannerTitle').textContent = `Chuỗi ${streak.currentStreak} ngày để dành liên tiếp`;
      $('streakBannerDesc').textContent = 'Ngọn lửa đang cháy sáng! Số ngày trên lửa sẽ tăng thêm mỗi ngày bạn tiếp tục để dành.';
    } else if (streak.status === 'at_risk') {
      banner.classList.add('is-at-risk');
      $('streakBannerTitle').textContent = `Chuỗi ${streak.currentStreak} ngày — Sắp tắt lửa`;
      $('streakBannerDesc').textContent = 'Hôm nay bạn chưa để dành. Nhập khoản Thu > Chi trong hôm nay để giữ chuỗi không bị về 0!';
    } else if (streak.status === 'warming') {
      banner.classList.add('is-extinguished');
      $('streakBannerTitle').textContent = 'Đã để dành 1 ngày (Lửa chưa sáng)';
      $('streakBannerDesc').textContent = 'Cần đủ 2 ngày để dành liên tiếp để thắp sáng ngọn lửa. Cố gắng thêm 1 ngày nữa nhé!';
    } else {
      banner.classList.add('is-extinguished');
      $('streakBannerTitle').textContent = 'Ngọn lửa đã tắt (0 ngày)';
      $('streakBannerDesc').textContent = streak.longestStreak > 0
        ? 'Chuỗi ngày liên tiếp đã bị mất nên lửa tắt và trở về 0. Hãy để dành đủ 2 ngày liên tiếp để thắp lại lửa!'
        : 'Hãy để dành đủ 2 ngày liên tiếp (Thu > Chi) để thắp sáng ngọn lửa giữ chuỗi.';
    }

    // Monthly calendar
    charts.renderSavingsCalendar(
      $('savingsCalendar'),
      streak,
      calendarYear,
      calendarMonth,
      todayIso,
      (deltaMonth) => {
        const next = new Date(calendarYear, calendarMonth + deltaMonth, 1);
        calendarYear = next.getFullYear();
        calendarMonth = next.getMonth();
        renderStreakAndCalendar(entries, today);
      },
      (selectedIso) => {
        $('entryDate').value = selectedIso;
        $('entryIncome').focus();
        showToast(`Đã chọn ngày ${formatDisplayDate(selectedIso)} để nhập Thu – Chi.`);
      }
    );
  }

  function renderAll() {
    $('demoBanner').hidden = !state.isDemo;

    const goal = getActiveGoal();
    const entries = getActiveEntries(goal.id);
    const today = new Date();

    const progress = algo.computeGoalProgress(goal, entries);
    const plan = algo.calculateSavingsPlan(goal, progress.currentSaved, today);
    const cashflow = algo.analyzeCashflow(entries, goal.trackingPeriod);
    const recovery = algo.predictNextPeriodRecovery(plan, cashflow, goal.trackingPeriod);
    const optimization = algo.optimizeIncomeExpense(plan, cashflow, goal.trackingPeriod);
    const advisory = algo.generateInsights(plan, cashflow, optimization, recovery);

    renderGoalTabs(goal);
    renderBigSummary(cashflow, goal);
    renderGoalDonutAndPace(goal, progress, plan, optimization);
    renderNextPeriodRecovery(recovery);
    renderDirectPrediction(optimization);
    renderWeeklySummary(entries, today);
    charts.renderComparisonChart($('comparisonChart'), optimization);
    renderInsights(advisory);
    renderInstantEval(progress.latestEntry, plan, goal);
    renderStreakAndCalendar(entries, today);
    renderEntriesList(entries, plan, goal);
  }

  // Entry CRUD
  function resetEntryForm() {
    $('entryEditId').value = '';
    $('entryDate').value = algo.formatISODate(new Date());
    $('entryIncome').value = '';
    $('entryExpense').value = '';
    $('entryNote').value = '';
    setSelectedEntryTags([]);
    $('entryFormError').hidden = true;
    $('entryFormTitle').textContent = 'Nhập Thu & Chi';
    $('entrySubmitBtn').textContent = 'Lưu & Đánh giá ngay';
    $('entryCancelEditBtn').hidden = true;
  }

  function startEditEntry(id) {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return;
    $('entryEditId').value = entry.id;
    $('entryDate').value = entry.date || algo.formatISODate(new Date());
    $('entryIncome').value = formatInputVND(entry.income);
    $('entryExpense').value = formatInputVND(entry.expense);
    $('entryNote').value = entry.note || '';
    setSelectedEntryTags(entry.tags || []);
    $('entryFormTitle').textContent = `Sửa Thu – Chi ngày ${formatDisplayDate(entry.date)}`;
    $('entrySubmitBtn').textContent = 'Cập nhật & Đánh giá lại';
    $('entryCancelEditBtn').hidden = false;
    $('entryForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('entryIncome').focus();
  }

  function deleteEntry(id) {
    state.entries = state.entries.filter((e) => e.id !== id);
    state.isDemo = false;
    persistState();
    renderAll();
    showToast('Đã xóa bản ghi thu – chi.');
  }

  function handleEntrySubmit(e) {
    e.preventDefault();
    const errEl = $('entryFormError');
    const goal = getActiveGoal();
    const editId = $('entryEditId').value;
    const date = $('entryDate').value;
    const income = parseVND($('entryIncome').value);
    const expense = parseVND($('entryExpense').value);
    const tags = getSelectedEntryTags();
    const note = ($('entryNote').value || '').trim();

    if (!date) {
      errEl.textContent = 'Vui lòng chọn Ngày / Tháng / Năm.';
      errEl.hidden = false;
      return;
    }
    if (income === 0 && expense === 0) {
      errEl.textContent = 'Vui lòng nhập ít nhất số tiền Thu hoặc Chi lớn hơn 0 đ.';
      errEl.hidden = false;
      $('entryIncome').focus();
      return;
    }

    errEl.hidden = true;
    state.isDemo = false;

    if (editId) {
      const idx = state.entries.findIndex((item) => item.id === editId);
      if (idx !== -1) {
        state.entries[idx] = {
          ...state.entries[idx],
          date,
          income,
          expense,
          period: goal.trackingPeriod,
          tags,
          note
        };
      }
      showToast('Đã cập nhật Thu – Chi và tính lại đánh giá!');
    } else {
      state.entries.push({
        id: storage.generateId('ent'),
        goalId: goal.id,
        date,
        income,
        expense,
        period: goal.trackingPeriod,
        tags,
        note
      });
      showToast(expense > income
        ? 'Cảnh báo: Chi lớn hơn Thu — đã tạo dự đoán cho kỳ tiếp theo!'
        : 'Đã lưu Thu – Chi và cập nhật biểu đồ tròn!');
    }

    persistState();
    resetEntryForm();
    renderAll();
  }

  // Goal Modal
  function setGoalRadioPeriod(period) {
    const radios = document.querySelectorAll('input[name="goalTrackingPeriod"]');
    radios.forEach((r) => {
      r.checked = r.value === period;
    });
  }

  function getSelectedGoalRadioPeriod() {
    const checked = document.querySelector('input[name="goalTrackingPeriod"]:checked');
    return checked ? checked.value : 'day';
  }

  function openGoalModal(goalToEdit) {
    const isEdit = Boolean(goalToEdit);
    const todayStr = algo.formatISODate(new Date());

    $('goalModalTitle').textContent = isEdit ? 'Tùy chỉnh Mục tiêu Tiết kiệm' : 'Đặt Mục tiêu Tiết kiệm Mới';
    $('goalFormId').value = isEdit ? goalToEdit.id : '';
    $('goalInputName').value = isEdit ? goalToEdit.name : '';
    $('goalInputTarget').value = isEdit ? formatInputVND(goalToEdit.targetAmount) : formatInputVND(20000000);
    $('goalInputInitial').value = isEdit ? formatInputVND(goalToEdit.initialSaved) : '';
    $('goalInputStart').value = isEdit ? goalToEdit.startDate : todayStr;
    $('goalInputEnd').value = isEdit ? goalToEdit.targetDate : algo.formatISODate(algo.addDays(new Date(), 90));
    setGoalRadioPeriod(isEdit ? goalToEdit.trackingPeriod : 'day');
    $('goalFormError').hidden = true;
    $('btnDeleteGoal').hidden = !(isEdit && state.goals.length > 1);

    $('goalModal').hidden = false;
    $('goalInputName').focus();
  }

  function closeGoalModal() {
    $('goalModal').hidden = true;
  }

  function handleGoalSubmit(e) {
    e.preventDefault();
    const errEl = $('goalFormError');
    const id = $('goalFormId').value;
    const name = ($('goalInputName').value || '').trim();
    const trackingPeriod = getSelectedGoalRadioPeriod();
    const targetAmount = parseVND($('goalInputTarget').value);
    const initialSaved = parseVND($('goalInputInitial').value);
    const startDate = $('goalInputStart').value;
    const targetDate = $('goalInputEnd').value;

    if (!name) {
      errEl.textContent = 'Vui lòng nhập tên mục tiêu.';
      errEl.hidden = false;
      return;
    }
    if (targetAmount <= 0) {
      errEl.textContent = 'Hạn mức mục tiêu phải lớn hơn 0 đ.';
      errEl.hidden = false;
      return;
    }
    if (!startDate || !targetDate || algo.diffDays(startDate, targetDate) < 1) {
      errEl.textContent = 'Ngày mục tiêu phải sau ngày bắt đầu ít nhất 1 ngày.';
      errEl.hidden = false;
      return;
    }

    errEl.hidden = true;
    state.isDemo = false;

    if (id) {
      const idx = state.goals.findIndex((g) => g.id === id);
      if (idx !== -1) {
        state.goals[idx] = {
          ...state.goals[idx],
          name,
          trackingPeriod,
          targetAmount,
          initialSaved,
          startDate,
          targetDate
        };
      }
      showToast(`Đã cập nhật mục tiêu (nhập thu chi theo ${algo.getPeriodConfig(trackingPeriod).lower})!`);
    } else {
      const newId = storage.generateId('goal');
      state.goals.push({
        id: newId,
        name,
        trackingPeriod,
        targetAmount,
        initialSaved,
        manualAdjustment: 0,
        startDate,
        targetDate
      });
      state.activeGoalId = newId;
      showToast(`Đã tạo mục tiêu mới — sẵn sàng nhập thu chi theo ${algo.getPeriodConfig(trackingPeriod).lower}!`);
    }

    persistState();
    closeGoalModal();
    resetEntryForm();
    renderAll();
  }

  function initEvents() {
    $('btnTheme').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      persistState();
    });

    $('btnClearDemo').addEventListener('click', () => {
      state = storage.createEmptyState();
      state.theme = document.documentElement.getAttribute('data-theme') || 'light';
      persistState();
      resetEntryForm();
      renderAll();
      showToast('Đã xóa dữ liệu mẫu. Bạn có thể đặt mục tiêu và nhập Thu – Chi ngay!');
    });

    $('btnLoadDemo').addEventListener('click', () => {
      state = storage.createDemoState();
      state.theme = document.documentElement.getAttribute('data-theme') || 'light';
      persistState();
      resetEntryForm();
      renderAll();
      showToast('Đã nạp lại bộ dữ liệu mẫu.');
    });

    $('btnExport').addEventListener('click', () => {
      const blob = new Blob([storage.exportStateJSON(state)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `savesmart-backup-${algo.formatISODate(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã xuất tệp sao lưu JSON.');
    });

    $('inputImport').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state = storage.importStateJSON(reader.result);
          persistState();
          applyTheme(state.theme);
          resetEntryForm();
          renderAll();
          showToast('Đã nhập dữ liệu thành công!');
        } catch (err) {
          showToast(err.message || 'Không thể đọc tệp JSON.');
        }
      };
      reader.readAsText(file);
      ev.target.value = '';
    });

    // Goal Modal
    $('btnNewGoal').addEventListener('click', () => openGoalModal(null));
    $('btnEditGoal').addEventListener('click', () => openGoalModal(getActiveGoal()));
    $('btnCloseGoalModal').addEventListener('click', closeGoalModal);
    $('btnCancelGoalModal').addEventListener('click', closeGoalModal);
    $('goalForm').addEventListener('submit', handleGoalSubmit);

    $('btnDeleteGoal').addEventListener('click', () => {
      if (state.goals.length <= 1) return;
      const id = $('goalFormId').value;
      state.goals = state.goals.filter((g) => g.id !== id);
      state.entries = state.entries.filter((e) => e.goalId !== id);
      state.activeGoalId = state.goals[0].id;
      persistState();
      closeGoalModal();
      resetEntryForm();
      renderAll();
      showToast('Đã xóa mục tiêu.');
    });

    $('btnApplyDuration').addEventListener('click', () => {
      const val = Math.max(1, parseInt($('goalDurationVal').value, 10) || 1);
      const unit = $('goalDurationUnit').value;
      const start = $('goalInputStart').value || algo.formatISODate(new Date());
      const days = Math.round(val * algo.getPeriodDays(unit));
      $('goalInputEnd').value = algo.formatISODate(algo.addDays(start, days));
    });

    document.querySelectorAll('[data-set-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('goalInputTarget').value = formatInputVND(Number(btn.getAttribute('data-set-target')));
      });
    });

    $('goalModal').addEventListener('click', (ev) => {
      if (ev.target === $('goalModal')) closeGoalModal();
    });
    $('authModal').addEventListener('click', (ev) => {
      if (ev.target === $('authModal')) closeAuthModal();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        closeGoalModal();
        closeAuthModal();
      }
    });

    // Entry Form
    document.querySelectorAll('[data-add-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fieldId = btn.getAttribute('data-add-field');
        const addVal = Number(btn.getAttribute('data-val'));
        const input = $(fieldId);
        if (!input) return;
        const cur = parseVND(input.value);
        input.value = formatInputVND(cur + addVal);
      });
    });

    $('entryForm').addEventListener('submit', handleEntrySubmit);
    $('entryCancelEditBtn').addEventListener('click', resetEntryForm);

    bindCurrencyFormatting($('entryIncome'));
    bindCurrencyFormatting($('entryExpense'));
    bindCurrencyFormatting($('goalInputTarget'));
    bindCurrencyFormatting($('goalInputInitial'));
  }

  const ONBOARDING_KEY = 'savesmart_onboarding_done_v1';

  const TOUR_STEPS = [
    {
      targetId: 'btnNewGoal',
      title: '1. Đặt mục tiêu mới',
      desc: 'Nhấn vào đây để tạo mục tiêu tiết kiệm, đặt số tiền đích, thời hạn và chọn chu kỳ nhập Thu – Chi (Theo Ngày, Tuần hoặc Tháng) phù hợp với công việc của bạn.'
    },
    {
      targetId: 'sectionEntry',
      title: '2. Nhập Thu & Chi hằng ngày',
      desc: 'Chọn Ngày/Tháng/Năm, nhập số tiền Thu được, số tiền Chi ra và tích chọn nhiều hạng mục (Mua sắm, Ăn, Uống, Khác). Hệ thống sẽ tự đánh giá ngay sau khi lưu.'
    },
    {
      targetId: 'heroIncomeCard',
      title: '3. Tổng thu nhập',
      desc: 'Theo dõi tổng số tiền bạn đã kiếm được cùng mức thu trung bình mỗi kỳ để biết nguồn thu hiện tại có đủ đạt mục tiêu hay không.'
    },
    {
      targetId: 'heroExpenseCard',
      title: '4. Tổng chi tiêu',
      desc: 'Hiển thị tổng số tiền bạn đã chi ra và tỷ lệ % chi tiêu so với thu nhập. Nếu Chi > Thu, hệ thống sẽ cảnh báo và dự đoán mức Thu – Chi cần bù cho ngày hôm sau.'
    },
    {
      targetId: 'heroSavingsCard',
      title: '5. Tổng tiết kiệm (Thu − Chi)',
      desc: 'Số tiền thực tế bạn giữ lại được sau khi trừ chi tiêu. Con số này tự động cập nhật lên Biểu đồ tròn mục tiêu và thắp sáng ngọn lửa giữ chuỗi khi bạn để dành đủ 2 ngày liên tiếp!'
    }
  ];

  let tourIndex = 0;
  let tourActive = false;

  function clearTourHighlight() {
    document.querySelectorAll('.tour-highlight').forEach((el) => {
      el.classList.remove('tour-highlight');
    });
  }

  function hasCompletedOnboarding() {
    try {
      return root.localStorage.getItem(ONBOARDING_KEY) === 'true';
    } catch (e) {
      return true;
    }
  }

  function markOnboardingDone() {
    try {
      root.localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch (e) {
      // ignore
    }
  }

  function renderTourStep() {
    if (!tourActive) return;
    clearTourHighlight();
    const step = TOUR_STEPS[tourIndex];
    if (!step) return;

    $('tourStepPill').textContent = `Bước ${tourIndex + 1} / ${TOUR_STEPS.length}`;
    $('tourTitle').textContent = step.title;
    $('tourDesc').textContent = step.desc;
    $('btnTourPrev').hidden = tourIndex === 0;
    $('btnTourNext').textContent = tourIndex === TOUR_STEPS.length - 1 ? 'Bắt đầu sử dụng' : 'Tiếp theo';

    $('tourDots').innerHTML = TOUR_STEPS.map((_, idx) => (
      `<span class="tour-dot ${idx === tourIndex ? 'is-active' : ''}"></span>`
    )).join('');

    const targetEl = $(step.targetId);
    if (targetEl) {
      targetEl.classList.add('tour-highlight');
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function startTour(forceOpen) {
    if (!forceOpen && hasCompletedOnboarding()) return;
    tourIndex = 0;
    tourActive = true;
    $('tourBackdrop').hidden = false;
    $('tourCard').hidden = false;
    renderTourStep();
  }

  function closeTour() {
    tourActive = false;
    clearTourHighlight();
    $('tourBackdrop').hidden = true;
    $('tourCard').hidden = true;
    markOnboardingDone();
  }

  function initMobileNav() {
    const navButtons = document.querySelectorAll('.mnav-btn');
    navButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-scroll-target');
        const target = $(targetId);
        navButtons.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        if (target) {
          const y = target.getBoundingClientRect().top + window.scrollY - 70;
          window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        }
      });
    });
  }

  // Account Auth & Multi-Device Cloud Sync UI
  function setAuthMode(mode) {
    authMode = mode === 'register' ? 'register' : 'login';
    const isReg = authMode === 'register';
    $('tabLogin').classList.toggle('is-active', !isReg);
    $('tabLogin').setAttribute('aria-selected', String(!isReg));
    $('tabRegister').classList.toggle('is-active', isReg);
    $('tabRegister').setAttribute('aria-selected', String(isReg));
    $('authNameGroup').hidden = !isReg;
    $('authConfirmGroup').hidden = !isReg;
    $('authForgotRow').hidden = isReg;
    $('btnAuthSubmit').textContent = isReg ? 'Tạo tài khoản & Sao lưu ngay' : 'Đăng nhập & Đồng bộ';
    $('authFormError').hidden = true;
  }

  function openAuthModal() {
    $('authFormError').hidden = true;
    $('cloudConfigNotice').hidden = Boolean(cloud && cloud.isConfigured());
    refreshAccountUI(cloud ? cloud.getCurrentUser() : null);
    $('authModal').hidden = false;
  }

  function closeAuthModal() {
    $('authModal').hidden = true;
  }

  function getUserInitial(user) {
    const src = (user && (user.displayName || user.email)) || 'U';
    return src.trim().charAt(0).toUpperCase();
  }

  function refreshAccountUI(user) {
    const btn = $('btnAccount');
    const avatar = $('topbarAvatar');
    const label = $('topbarAccountLabel');
    const dot = $('topbarSyncDot');

    if (user) {
      const display = user.displayName || (user.email ? user.email.split('@')[0] : 'Tài khoản');
      const initial = getUserInitial(user);
      btn.classList.add('is-signed-in');
      avatar.textContent = initial;
      label.textContent = display;
      dot.hidden = false;

      $('authSignedOutView').hidden = true;
      $('authSignedInView').hidden = false;
      $('profileAvatarLg').textContent = initial;
      $('profileDisplayName').textContent = display;
      $('profileEmail').textContent = user.email || '';
      $('profileGoalCount').textContent = String((state.goals || []).length);
      $('profileEntryCount').textContent = String((state.entries || []).length);
    } else {
      btn.classList.remove('is-signed-in');
      avatar.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>';
      label.textContent = 'Đăng nhập';
      dot.hidden = true;

      $('authSignedOutView').hidden = false;
      $('authSignedInView').hidden = true;
    }
  }

  function applyRemoteCloudState(remoteData) {
    if (!remoteData || !Array.isArray(remoteData.goals) || remoteData.goals.length === 0) return;
    const remoteTs = Number(remoteData.updatedAt) || 0;
    if (remoteTs && remoteTs <= lastCloudSyncTs) return;
    lastCloudSyncTs = remoteTs;

    state = {
      version: 2,
      isDemo: false,
      activeGoalId: remoteData.activeGoalId && remoteData.goals.some((g) => g.id === remoteData.activeGoalId)
        ? remoteData.activeGoalId
        : remoteData.goals[0].id,
      theme: remoteData.theme === 'dark' ? 'dark' : 'light',
      goals: remoteData.goals,
      entries: Array.isArray(remoteData.entries) ? remoteData.entries : []
    };

    storage.saveState(state);
    applyTheme(state.theme);
    renderAll();
    refreshAccountUI(cloud ? cloud.getCurrentUser() : null);
  }

  async function handleSignedInSync(user) {
    if (!user || !cloud) return;
    updateSyncStatusUI('syncing');
    try {
      const remoteData = await cloud.pullStateFromCloud(user.uid);
      if (remoteData && Array.isArray(remoteData.goals) && remoteData.goals.length > 0) {
        applyRemoteCloudState(remoteData);
        updateSyncStatusUI('synced');
        showToast('Đã đồng bộ dữ liệu từ tài khoản của bạn!');
      } else {
        // Brand new account: back up current local state to cloud automatically
        state.isDemo = false;
        await cloud.pushStateToCloud(state, user.uid);
        storage.saveState(state);
        updateSyncStatusUI('synced');
        refreshAccountUI(user);
        showToast('Đã sao lưu dữ liệu hiện tại lên tài khoản đám mây!');
      }

      cloud.startRealtimeSync(user.uid, (updatedData) => {
        applyRemoteCloudState(updatedData);
        updateSyncStatusUI('synced');
      });
    } catch (err) {
      updateSyncStatusUI('error');
    }
  }

  function initAccountEvents() {
    $('btnAccount').addEventListener('click', openAuthModal);
    $('btnCloseAuthModal').addEventListener('click', closeAuthModal);
    $('tabLogin').addEventListener('click', () => setAuthMode('login'));
    $('tabRegister').addEventListener('click', () => setAuthMode('register'));

    $('authForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errEl = $('authFormError');
      errEl.hidden = true;

      if (!cloud || !cloud.isConfigured()) {
        errEl.textContent = 'Chưa cấu hình Firebase. Vui lòng dán firebaseConfig vào js/firebase-config.js.';
        errEl.hidden = false;
        return;
      }

      const email = ($('authInputEmail').value || '').trim();
      const password = $('authInputPassword').value || '';
      const name = ($('authInputName').value || '').trim();
      const confirm = $('authInputConfirm').value || '';

      if (!email || !email.includes('@')) {
        errEl.textContent = 'Vui lòng nhập địa chỉ email hợp lệ.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 6) {
        errEl.textContent = 'Mật khẩu phải có ít nhất 6 ký tự.';
        errEl.hidden = false;
        return;
      }
      if (authMode === 'register' && password !== confirm) {
        errEl.textContent = 'Mật khẩu nhập lại không khớp.';
        errEl.hidden = false;
        return;
      }

      const submitBtn = $('btnAuthSubmit');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang xử lý...';

      try {
        if (authMode === 'register') {
          await cloud.signUpWithEmail(email, password, name);
          showToast('Tạo tài khoản thành công! Đang sao lưu dữ liệu...');
        } else {
          await cloud.signInWithEmail(email, password);
          showToast('Đăng nhập thành công!');
        }
        $('authInputPassword').value = '';
        $('authInputConfirm').value = '';
        closeAuthModal();
      } catch (err) {
        errEl.textContent = err.message || 'Không thể đăng nhập.';
        errEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
        setAuthMode(authMode);
      }
    });

    $('btnGoogleLogin').addEventListener('click', async () => {
      const errEl = $('authFormError');
      errEl.hidden = true;
      if (!cloud || !cloud.isConfigured()) {
        errEl.textContent = 'Chưa cấu hình Firebase. Vui lòng dán firebaseConfig vào js/firebase-config.js.';
        errEl.hidden = false;
        return;
      }
      try {
        await cloud.signInWithGoogle();
        closeAuthModal();
      } catch (err) {
        errEl.textContent = err.message || 'Không thể đăng nhập bằng Google.';
        errEl.hidden = false;
      }
    });

    $('btnForgotPassword').addEventListener('click', async () => {
      const errEl = $('authFormError');
      errEl.hidden = true;
      const email = ($('authInputEmail').value || '').trim();
      if (!email || !email.includes('@')) {
        errEl.textContent = 'Vui lòng nhập email trước khi bấm Quên mật khẩu.';
        errEl.hidden = false;
        $('authInputEmail').focus();
        return;
      }
      try {
        await cloud.resetPassword(email);
        showToast('Đã gửi email đặt lại mật khẩu! Vui lòng kiểm tra hộp thư.');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    $('btnSyncNow').addEventListener('click', async () => {
      if (!cloud || !cloud.getCurrentUser()) return;
      updateSyncStatusUI('syncing');
      try {
        await cloud.pushStateToCloud(state);
        updateSyncStatusUI('synced');
        refreshAccountUI(cloud.getCurrentUser());
        showToast('Đã sao lưu toàn bộ dữ liệu lên đám mây!');
      } catch (err) {
        updateSyncStatusUI('error');
        showToast('Không thể sao lưu lúc này. Vui lòng thử lại.');
      }
    });

    $('btnPullCloud').addEventListener('click', async () => {
      if (!cloud || !cloud.getCurrentUser()) return;
      updateSyncStatusUI('syncing');
      try {
        lastCloudSyncTs = 0;
        const remote = await cloud.pullStateFromCloud();
        if (remote) {
          applyRemoteCloudState(remote);
          updateSyncStatusUI('synced');
          showToast('Đã tải bản sao lưu mới nhất từ đám mây!');
        } else {
          updateSyncStatusUI('synced');
          showToast('Chưa có bản sao lưu nào trên đám mây.');
        }
      } catch (err) {
        updateSyncStatusUI('error');
        showToast('Không thể tải dữ liệu từ đám mây.');
      }
    });

    $('btnSignOut').addEventListener('click', async () => {
      if (!cloud) return;
      await cloud.signOut();
      closeAuthModal();
      showToast('Đã đăng xuất tài khoản.');
    });

    if (cloud) {
      cloud.initCloud({
        onConfigStatus: (isReady) => {
          $('cloudConfigNotice').hidden = isReady;
        },
        onAuthChange: (user) => {
          refreshAccountUI(user);
          if (user) {
            handleSignedInSync(user);
          }
        }
      });
    }
  }

  function init() {
    applyTheme(state.theme);
    resetEntryForm();
    initEvents();
    initAccountEvents();
    initMobileNav();

    // Onboarding tour events
    $('btnShowGuide').addEventListener('click', () => startTour(true));
    $('btnTourSkip').addEventListener('click', closeTour);
    $('tourBackdrop').addEventListener('click', closeTour);
    $('btnTourPrev').addEventListener('click', () => {
      if (tourIndex > 0) {
        tourIndex -= 1;
        renderTourStep();
      }
    });
    $('btnTourNext').addEventListener('click', () => {
      if (tourIndex < TOUR_STEPS.length - 1) {
        tourIndex += 1;
        renderTourStep();
      } else {
        closeTour();
        showToast('Chúc bạn sớm đạt mục tiêu tiết kiệm!');
      }
    });

    renderAll();

    // Auto-show guide ONLY for first-time users
    if (!hasCompletedOnboarding()) {
      setTimeout(() => startTour(false), 350);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
