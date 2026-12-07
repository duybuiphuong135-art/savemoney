(function (root) {
  'use strict';

  function formatCompactVND(value) {
    const num = Number(value) || 0;
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(1).replace(/\.0$/, '')}tỷ`;
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1).replace(/\.0$/, '')}tr`;
    if (abs >= 1e3) return `${sign}${Math.round(abs / 1e3)}k`;
    return `${sign}${Math.round(abs)}`;
  }

  function formatFullVND(value) {
    return `${Math.round(Number(value) || 0).toLocaleString('vi-VN')} đ`;
  }

  /**
   * 1. Goal Progress Donut Chart (Saved vs Remaining + % Increase/Decrease Badge)
   */
  function renderGoalDonutChart(container, progress) {
    if (!container) return;

    const pct = Math.max(0, Math.min(100, Number(progress.currentPercent) || 0));
    const remPct = Math.max(0, 100 - pct);
    const delta = Number(progress.deltaPercent) || 0;

    const size = 216;
    const stroke = 22;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const dashFilled = (pct / 100) * circumference;
    const dashRemaining = Math.max(0, circumference - dashFilled);

    let deltaClass = 'delta-neutral';
    let deltaArrow = '';
    let deltaText = '0.0%';
    let deltaDesc = 'Chưa có biến động mới';

    if (progress.entryCount > 0) {
      if (delta > 0.001) {
        deltaClass = 'delta-up';
        deltaArrow = '▲';
        deltaText = `+${delta.toFixed(2)}%`;
        deltaDesc = `Tăng +${formatFullVND(progress.latestNet)} ở kỳ gần nhất`;
      } else if (delta < -0.001) {
        deltaClass = 'delta-down';
        deltaArrow = '▼';
        deltaText = `${delta.toFixed(2)}%`;
        deltaDesc = `Giảm ${formatFullVND(Math.abs(progress.latestNet))} do Chi > Thu`;
      } else {
        deltaText = '0.00%';
        deltaDesc = 'Thu bằng Chi ở kỳ gần nhất';
      }
    }

    const ringStrokeColor = pct >= 100 ? '#10B981' : (delta < 0 ? '#F59E0B' : '#2563EB');

    container.innerHTML = `
      <div class="donut-layout">
        <div class="donut-visual">
          <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="Biểu đồ tròn tiến độ tiết kiệm ${pct.toFixed(1)}%">
            <circle
              cx="${size / 2}"
              cy="${size / 2}"
              r="${radius}"
              fill="none"
              stroke="var(--border)"
              stroke-width="${stroke}"
            />
            <circle
              cx="${size / 2}"
              cy="${size / 2}"
              r="${radius}"
              fill="none"
              stroke="${ringStrokeColor}"
              stroke-width="${stroke}"
              stroke-linecap="round"
              stroke-dasharray="${dashFilled.toFixed(2)} ${dashRemaining.toFixed(2)}"
              transform="rotate(-90 ${size / 2} ${size / 2})"
              class="donut-progress-ring"
            />
          </svg>
          <div class="donut-center">
            <span class="donut-center-label">Hoàn thành</span>
            <span class="donut-center-pct">${pct.toFixed(1)}%</span>
            <span class="donut-delta-pill ${deltaClass}" title="${deltaDesc}">
              ${deltaArrow} ${deltaText}
            </span>
          </div>
        </div>

        <div class="donut-legend">
          <div class="donut-legend-item">
            <span class="donut-dot" style="background:${ringStrokeColor}"></span>
            <div class="donut-legend-text">
              <span class="donut-legend-title">Đã tiết kiệm được (${pct.toFixed(1)}%)</span>
              <strong class="donut-legend-val text-green">${formatFullVND(progress.currentSaved)}</strong>
            </div>
          </div>
          <div class="donut-legend-item">
            <span class="donut-dot" style="background:var(--border-strong)"></span>
            <div class="donut-legend-text">
              <span class="donut-legend-title">Còn thiếu để đạt mục tiêu (${remPct.toFixed(1)}%)</span>
              <strong class="donut-legend-val">${formatFullVND(progress.remainingAmount)}</strong>
            </div>
          </div>
          <div class="donut-delta-box ${deltaClass}">
            <span class="donut-delta-box-title">Biến động kỳ gần nhất</span>
            <div class="donut-delta-box-row">
              <strong>${deltaArrow ? `${deltaArrow} ` : ''}${deltaText}</strong>
              <span>${deltaDesc}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * 2. Visual Cashflow Ratio Bar (Thu vs Chi vs Tiết kiệm)
   */
  function renderCashflowVisualBar(container, cashflow) {
    if (!container) return;
    if (!cashflow.hasData || (cashflow.totalIncome === 0 && cashflow.totalExpense === 0)) {
      container.innerHTML = '<div class="ratio-empty">Nhập khoản Thu và Chi đầu tiên để xem tỷ lệ trực quan giữa Thu – Chi – Tiết kiệm.</div>';
      return;
    }

    const totalBase = Math.max(cashflow.totalIncome, cashflow.totalExpense, 1);
    const expPctOfInc = cashflow.totalIncome > 0
      ? Math.min(100, (cashflow.totalExpense / cashflow.totalIncome) * 100)
      : 100;
    const savePctOfInc = cashflow.totalIncome > 0
      ? Math.max(0, 100 - expPctOfInc)
      : 0;
    const isDeficit = cashflow.totalExpense > cashflow.totalIncome;

    if (isDeficit) {
      const incRatio = (cashflow.totalIncome / totalBase) * 100;
      const deficitRatio = 100 - incRatio;
      container.innerHTML = `
        <div class="ratio-bar-wrap">
          <div class="ratio-bar-labels">
            <span>Tỷ trọng dòng tiền tổng: <strong class="text-danger">Chi vượt Thu ${formatFullVND(cashflow.totalExpense - cashflow.totalIncome)}</strong></span>
            <span>Chi / Thu: <strong>${cashflow.totalIncome > 0 ? ((cashflow.totalExpense / cashflow.totalIncome) * 100).toFixed(1) : '∞'}%</strong></span>
          </div>
          <div class="ratio-track">
            <div class="ratio-seg seg-income" style="width:${incRatio.toFixed(1)}%"></div>
            <div class="ratio-seg seg-deficit" style="width:${deficitRatio.toFixed(1)}%"></div>
          </div>
          <div class="ratio-legend">
            <span><i class="r-dot seg-income"></i>Thu nhập bù được (${incRatio.toFixed(1)}%)</span>
            <span><i class="r-dot seg-deficit"></i>Phần chi vượt thu (${deficitRatio.toFixed(1)}%)</span>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="ratio-bar-wrap">
        <div class="ratio-bar-labels">
          <span>Phân bổ từ Tổng Thu nhập:</span>
          <span>Chi tiêu <strong>${expPctOfInc.toFixed(1)}%</strong> · Tiết kiệm <strong>${savePctOfInc.toFixed(1)}%</strong></span>
        </div>
        <div class="ratio-track">
          <div class="ratio-seg seg-expense" style="width:${expPctOfInc.toFixed(1)}%"></div>
          <div class="ratio-seg seg-savings" style="width:${savePctOfInc.toFixed(1)}%"></div>
        </div>
        <div class="ratio-legend">
          <span><i class="r-dot seg-expense"></i>Đã chi tiêu (${formatFullVND(cashflow.totalExpense)})</span>
          <span><i class="r-dot seg-savings"></i>Tiết kiệm giữ lại (${formatFullVND(cashflow.totalNet)})</span>
        </div>
      </div>
    `;
  }

  /**
   * 3. Current vs Recommended Comparison Chart
   */
  function renderComparisonChart(container, optimization) {
    if (!container) return;

    const rows = [
      {
        label: 'Thu nhập',
        current: optimization.currentIncome,
        target: optimization.recommended.targetIncome,
        colorCurrent: '#93C5FD',
        colorTarget: '#1E40AF'
      },
      {
        label: 'Chi tiêu',
        current: optimization.currentExpense,
        target: optimization.recommended.maxExpense,
        colorCurrent: '#FDBA74',
        colorTarget: '#EA580C'
      },
      {
        label: 'Tiết kiệm ròng',
        current: Math.max(0, optimization.currentNet),
        target: optimization.requiredSavings,
        colorCurrent: '#6EE7B7',
        colorTarget: '#059669'
      }
    ];

    const maxVal = Math.max(1, ...rows.flatMap((r) => [r.current, r.target]));

    const html = rows.map((r) => {
      const curPct = Math.min(100, (r.current / maxVal) * 100);
      const tgtPct = Math.min(100, (r.target / maxVal) * 100);
      const diff = r.target - r.current;
      let deltaTag = '';
      if (r.label === 'Thu nhập' && diff > 1000) {
        deltaTag = `<span class="delta-badge delta-up">Cần tăng +${formatCompactVND(diff)}</span>`;
      } else if (r.label === 'Chi tiêu' && diff < -1000) {
        deltaTag = `<span class="delta-badge delta-down">Cần giảm ${formatCompactVND(Math.abs(diff))}</span>`;
      } else if (r.label === 'Tiết kiệm ròng') {
        deltaTag = optimization.gap > 1000
          ? `<span class="delta-badge delta-warn">Thiếu ${formatCompactVND(optimization.gap)}</span>`
          : `<span class="delta-badge delta-ok">Đạt nhịp</span>`;
      }

      return `
        <div class="comp-group">
          <div class="comp-header">
            <span class="comp-label">${r.label}</span>
            ${deltaTag}
          </div>
          <div class="comp-bars">
            <div class="comp-bar-row">
              <span class="comp-sub">Hiện tại</span>
              <div class="comp-track">
                <div class="comp-fill" style="width:${curPct.toFixed(1)}%; background:${r.colorCurrent};"></div>
              </div>
              <span class="comp-val">${formatFullVND(r.current)}</span>
            </div>
            <div class="comp-bar-row">
              <span class="comp-sub">Mục tiêu</span>
              <div class="comp-track">
                <div class="comp-fill" style="width:${tgtPct.toFixed(1)}%; background:${r.colorTarget};"></div>
              </div>
              <span class="comp-val comp-val-strong">${formatFullVND(r.target)}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `<div class="comparison-chart">${html}</div>`;
  }

  /**
   * 4. Interactive Monthly Savings Calendar (marks saved days & deficit days)
   */
  function renderSavingsCalendar(container, streakData, viewYear, viewMonth, todayIso, onNavigate, onSelectDate) {
    if (!container) return;

    const year = Number(viewYear);
    const month = Number(viewMonth); // 0-11
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday-first weekday index (0 = Mon ... 6 = Sun)
    const startOffset = (firstDay.getDay() + 6) % 7;

    const dayMap = (streakData && streakData.dayMap) || {};
    let savedInMonthCount = 0;

    let cellsHtml = '';
    for (let i = 0; i < startOffset; i++) {
      cellsHtml += '<div class="cal-day is-empty" aria-hidden="true"></div>';
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const iso = `${year}-${mm}-${dd}`;
      const rec = dayMap[iso];
      const isToday = iso === todayIso;

      let stateClass = '';
      let title = `Ngày ${dd}/${mm}/${year} — Nhấn để nhập Thu/Chi`;
      let dotHtml = '';

      if (rec) {
        if (rec.net > 0) {
          stateClass = 'is-saved';
          savedInMonthCount += 1;
          title = `${dd}/${mm}/${year}: Đã để dành +${formatFullVND(rec.net)} (Thu ${formatFullVND(rec.income)} · Chi ${formatFullVND(rec.expense)})`;
          dotHtml = '<span class="cal-day-dot"></span>';
        } else {
          stateClass = 'is-deficit';
          title = `${dd}/${mm}/${year}: Chi vượt Thu ${formatFullVND(Math.abs(rec.net))} (Thu ${formatFullVND(rec.income)} · Chi ${formatFullVND(rec.expense)})`;
          dotHtml = '<span class="cal-day-dot"></span>';
        }
      }

      cellsHtml += `
        <button type="button" class="cal-day ${stateClass} ${isToday ? 'is-today' : ''}" data-cal-date="${iso}" title="${title}">
          <span>${d}</span>
          ${dotHtml}
        </button>
      `;
    }

    const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

    container.innerHTML = `
      <div class="cal-header">
        <button type="button" class="cal-nav-btn" data-cal-nav="-1" aria-label="Tháng trước" title="Tháng trước">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
        </button>
        <span class="cal-month-title">Tháng ${month + 1} / ${year}</span>
        <button type="button" class="cal-nav-btn" data-cal-nav="1" aria-label="Tháng sau" title="Tháng sau">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
        </button>
      </div>
      <div class="cal-weekdays">
        ${weekdays.map((w) => `<div class="cal-wd">${w}</div>`).join('')}
      </div>
      <div class="cal-days">
        ${cellsHtml}
      </div>
      <div class="cal-legend">
        <div class="cal-legend-items">
          <span class="cal-leg-item"><i class="cal-leg-swatch cal-leg-saved"></i>Đã để dành</span>
          <span class="cal-leg-item"><i class="cal-leg-swatch cal-leg-deficit"></i>Chi &gt; Thu</span>
          <span class="cal-leg-item"><i class="cal-leg-swatch cal-leg-today"></i>Hôm nay</span>
        </div>
        <span>Tháng này: <strong>${savedInMonthCount} ngày</strong></span>
      </div>
    `;

    container.querySelectorAll('[data-cal-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onNavigate === 'function') {
          onNavigate(Number(btn.getAttribute('data-cal-nav')));
        }
      });
    });

    container.querySelectorAll('[data-cal-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof onSelectDate === 'function') {
          onSelectDate(btn.getAttribute('data-cal-date'));
        }
      });
    });
  }

  root.SaveSmartCharts = {
    formatCompactVND,
    formatFullVND,
    renderGoalDonutChart,
    renderCashflowVisualBar,
    renderComparisonChart,
    renderSavingsCalendar
  };
})(window);
