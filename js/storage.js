(function (root) {
  'use strict';

  const STORAGE_KEY = 'savesmart_v2_state';

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function createDemoState() {
    const algo = root.SaveSmartAlgo;
    const today = new Date();

    const goalDayId = 'goal_demo_day';
    const goalMonthId = 'goal_demo_month';

    return {
      version: 2,
      isDemo: true,
      activeGoalId: goalDayId,
      theme: 'light',
      goals: [
        {
          id: goalDayId,
          name: 'Quỹ tiết kiệm cá nhân (Theo Ngày)',
          targetAmount: 20000000,
          initialSaved: 4500000,
          manualAdjustment: 0,
          trackingPeriod: 'day',
          startDate: algo.formatISODate(algo.addDays(today, -15)),
          targetDate: algo.formatISODate(algo.addDays(today, 75))
        },
        {
          id: goalMonthId,
          name: 'Quỹ mua xe & dự phòng (Theo Tháng)',
          targetAmount: 45000000,
          initialSaved: 10000000,
          manualAdjustment: 0,
          trackingPeriod: 'month',
          startDate: algo.formatISODate(algo.addDays(today, -60)),
          targetDate: algo.formatISODate(algo.addDays(today, 180))
        }
      ],
      entries: [
        {
          id: 'ent_demo_1',
          goalId: goalDayId,
          date: algo.formatISODate(algo.addDays(today, -4)),
          income: 550000,
          expense: 280000,
          period: 'day',
          tags: ['food', 'drink'],
          note: 'Doanh thu bán hàng + ăn uống'
        },
        {
          id: 'ent_demo_2',
          goalId: goalDayId,
          date: algo.formatISODate(algo.addDays(today, -3)),
          income: 320000,
          expense: 490000,
          period: 'day',
          tags: ['food', 'drink', 'shopping', 'other'],
          note: 'Phát sinh sửa xe & mua sắm (Chi > Thu)'
        },
        {
          id: 'ent_demo_3',
          goalId: goalDayId,
          date: algo.formatISODate(algo.addDays(today, -2)),
          income: 560000,
          expense: 260000,
          period: 'day',
          tags: ['food', 'drink'],
          note: 'Thu chi ổn định trở lại'
        },
        {
          id: 'ent_demo_4',
          goalId: goalDayId,
          date: algo.formatISODate(algo.addDays(today, -1)),
          income: 520000,
          expense: 240000,
          period: 'day',
          tags: ['food', 'shopping'],
          note: 'Đạt đúng kế hoạch ngày'
        },
        {
          id: 'ent_demo_5',
          goalId: goalDayId,
          date: algo.formatISODate(today),
          income: 580000,
          expense: 270000,
          period: 'day',
          tags: ['food', 'drink'],
          note: 'Giữ chuỗi tiết kiệm hôm nay'
        },
        {
          id: 'ent_demo_m1',
          goalId: goalMonthId,
          date: algo.formatISODate(algo.addDays(today, -30)),
          income: 16500000,
          expense: 11200000,
          period: 'month',
          tags: ['food', 'shopping', 'other'],
          note: 'Lương và chi tiêu tháng trước'
        },
        {
          id: 'ent_demo_m2',
          goalId: goalMonthId,
          date: algo.formatISODate(today),
          income: 17000000,
          expense: 10800000,
          period: 'month',
          tags: ['food', 'drink', 'shopping'],
          note: 'Lương và chi tiêu tháng này'
        }
      ]
    };
  }

  function createEmptyState() {
    const algo = root.SaveSmartAlgo;
    const today = new Date();
    const goalId = generateId('goal');
    return {
      version: 2,
      isDemo: false,
      activeGoalId: goalId,
      theme: 'light',
      goals: [
        {
          id: goalId,
          name: 'Mục tiêu tiết kiệm chính',
          targetAmount: 20000000,
          initialSaved: 0,
          manualAdjustment: 0,
          trackingPeriod: 'day',
          startDate: algo.formatISODate(today),
          targetDate: algo.formatISODate(algo.addDays(today, 90))
        }
      ],
      entries: []
    };
  }

  function loadState() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const demo = createDemoState();
        saveState(demo);
        return demo;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.goals) || parsed.goals.length === 0) {
        return createDemoState();
      }
      parsed.goals.forEach((g) => {
        if (!['day', 'week', 'month'].includes(g.trackingPeriod)) {
          g.trackingPeriod = 'day';
        }
        if (typeof g.manualAdjustment !== 'number') g.manualAdjustment = 0;
      });
      if (!parsed.activeGoalId || !parsed.goals.some((g) => g.id === parsed.activeGoalId)) {
        parsed.activeGoalId = parsed.goals[0].id;
      }
      if (!Array.isArray(parsed.entries)) {
        parsed.entries = [];
      }
      return parsed;
    } catch (err) {
      return createDemoState();
    }
  }

  function saveState(state) {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Ignore storage quota errors gracefully
    }
  }

  function exportStateJSON(state) {
    return JSON.stringify(state, null, 2);
  }

  function importStateJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || !Array.isArray(parsed.goals) || !Array.isArray(parsed.entries)) {
      throw new Error('Định dạng tệp JSON không hợp lệ.');
    }
    if (parsed.goals.length === 0) {
      throw new Error('Tệp JSON cần có ít nhất 1 mục tiêu tiết kiệm.');
    }
    return {
      version: 2,
      isDemo: false,
      activeGoalId: parsed.activeGoalId || parsed.goals[0].id,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      goals: parsed.goals,
      entries: parsed.entries
    };
  }

  root.SaveSmartStorage = {
    generateId,
    createDemoState,
    createEmptyState,
    loadState,
    saveState,
    exportStateJSON,
    importStateJSON
  };
})(window);
