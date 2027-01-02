/*
 * SAMORA — Local Rule-Driven Intelligence Engine
 * Your Life. In Sync.
 * Created by Sammy
 *
 * Privacy & Architecture Guarantees:
 * - 100% local, deterministic, rule-driven JavaScript.
 * - Zero external AI APIs, zero network calls, zero API keys, zero eval().
 * - Read-only snapshot analysis: never mutates caller's records or localStorage.
 * - Supports English (en), Tanglish (tanglish), and Tamil (ta).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SamoraAI = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(val) {
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map(clone);
    const out = {};
    Object.keys(val).forEach((k) => {
      out[k] = clone(val[k]);
    });
    return out;
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function round1(n) {
    return Math.round((Number(n) || 0) * 10) / 10;
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function pickLang(lang) {
    return lang === 'ta' || lang === 'en' ? lang : 'tanglish';
  }

  function txText(lang, map) {
    const l = pickLang(lang);
    return map[l] || map.en || map.tanglish || '';
  }

  function fmtMoney(amount, currencySymbol, locale) {
    const sym = currencySymbol || '₹';
    const num = Number(amount) || 0;
    const abs = Math.abs(Math.round(num));
    let formatted;
    try {
      formatted = abs.toLocaleString(locale || 'en-IN');
    } catch (e) {
      formatted = String(abs);
    }
    return (num < 0 ? '-' : '') + sym + formatted;
  }

  function normalizeSnapshot(raw) {
    const s = clone(raw || {});
    const monthKey = s.monthKey || '';
    const numDays = Math.max(1, Number(s.numDays) || 30);
    const elapsedDays = clamp(Number(s.elapsedDays) >= 0 ? Number(s.elapsedDays) : numDays, 0, numDays);
    const currentDay = clamp(Number(s.currentDay) || elapsedDays || 1, 1, numDays);
    const md = s.monthData || {};
    const prevMd = s.prevMonthData || null;
    const settings = s.settings || {};
    return {
      lang: pickLang(s.lang || settings.language),
      currencySymbol: s.currencySymbol || '₹',
      locale: s.locale || 'en-IN',
      profileName: s.profileName || 'Personal',
      monthKey,
      monthLabel: s.monthLabel || monthKey || 'This Month',
      prevMonthLabel: s.prevMonthLabel || 'Previous Month',
      numDays,
      elapsedDays,
      currentDay,
      isCurrentMonth: Boolean(s.isCurrentMonth),
      monthlyBudget: Math.max(0, Number(settings.monthlyBudget) || 0),
      categoryBudgets: settings.categoryBudgets && typeof settings.categoryBudgets === 'object' ? settings.categoryBudgets : {},
      habits: Array.isArray(md.habits) ? md.habits : [],
      transactions: Array.isArray(md.transactions) ? md.transactions : [],
      goals: Array.isArray(md.goals) ? md.goals : [],
      dailyUpdates: md.dailyUpdates && typeof md.dailyUpdates === 'object' ? md.dailyUpdates : {},
      dailyTasks: md.dailyTasks && typeof md.dailyTasks === 'object' ? md.dailyTasks : {},
      prevTransactions: prevMd && Array.isArray(prevMd.transactions) ? prevMd.transactions : [],
      prevHabits: prevMd && Array.isArray(prevMd.habits) ? prevMd.habits : [],
      prevNumDays: Math.max(1, Number(s.prevNumDays) || 30),
      catLabel: typeof raw?.catLabel === 'function' ? raw.catLabel : (name) => name
    };
  }

  function getDayFromDate(dateStr, numDays) {
    const parts = String(dateStr || '').split('-');
    const d = parseInt(parts[2], 10);
    if (d >= 1 && d <= numDays) return d;
    return 0;
  }

  function getGoalProgress(g) {
    if (Array.isArray(g.milestones) && g.milestones.length > 0) {
      const done = g.milestones.filter((m) => m && m.done).length;
      return Math.round((done / g.milestones.length) * 100);
    }
    return clamp(Number(g.progress) || 0, 0, 100);
  }

  function computeHabitStreak(habit, numDays, refDay, isCurrentMonth) {
    const days = habit && habit.days && typeof habit.days === 'object' ? habit.days : {};
    let current = 0;
    let d = clamp(refDay, 1, numDays);
    if (isCurrentMonth && !days[d] && d > 1) d -= 1;
    while (d >= 1 && days[d]) {
      current += 1;
      d -= 1;
    }
    let best = 0;
    let run = 0;
    for (let i = 1; i <= numDays; i += 1) {
      if (days[i]) {
        run += 1;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    return { current, best };
  }

  // ============================================================
  // B. AI Expense Intelligence
  // ============================================================
  function analyzeExpenses(rawSnapshot) {
    const snap = normalizeSnapshot(rawSnapshot);
    const L = snap.lang;
    const m = (v) => fmtMoney(v, snap.currencySymbol, snap.locale);

    let totalIncome = 0;
    let totalExpense = 0;
    let txCount = snap.transactions.length;
    let expenseCount = 0;
    const dailyExpense = Array(snap.numDays).fill(0);
    const byCategory = {};
    let highestTx = null;

    snap.transactions.forEach((tx) => {
      const amt = Math.max(0, Number(tx && tx.amount) || 0);
      if (tx && tx.type === 'income') {
        totalIncome += amt;
      } else {
        totalExpense += amt;
        expenseCount += 1;
        const cat = (tx && tx.category) || 'Other';
        byCategory[cat] = round2((byCategory[cat] || 0) + amt);
        const day = getDayFromDate(tx && tx.date, snap.numDays);
        if (day > 0) dailyExpense[day - 1] = round2(dailyExpense[day - 1] + amt);
        if (!highestTx || amt > highestTx.amount) {
          highestTx = { amount: amt, description: (tx && tx.description) || cat, category: cat, date: (tx && tx.date) || '' };
        }
      }
    });

    let prevExpense = 0;
    let prevIncome = 0;
    snap.prevTransactions.forEach((tx) => {
      const amt = Math.max(0, Number(tx && tx.amount) || 0);
      if (tx && tx.type === 'income') prevIncome += amt;
      else prevExpense += amt;
    });

    const elapsed = Math.max(1, snap.elapsedDays || snap.numDays);
    const dailyAverage = snap.elapsedDays > 0 ? round2(totalExpense / elapsed) : 0;
    const projectedSpend = snap.elapsedDays > 0 ? round2(dailyAverage * snap.numDays) : 0;
    const remainingBudget = round2(snap.monthlyBudget - totalExpense);
    const budgetUtilization = snap.monthlyBudget > 0 ? Math.round((totalExpense / snap.monthlyBudget) * 100) : 0;
    const projectedBudgetPct = snap.monthlyBudget > 0 ? Math.round((projectedSpend / snap.monthlyBudget) * 100) : 0;
    const daysLeft = Math.max(0, snap.numDays - snap.elapsedDays);
    const safeDailyRemaining = snap.monthlyBudget > 0 && daysLeft > 0 ? round2(Math.max(0, remainingBudget) / daysLeft) : 0;
    const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : null;

    // Weekly buckets (W1..W5)
    const weeks = [];
    for (let start = 1; start <= snap.numDays; start += 7) {
      const end = Math.min(snap.numDays, start + 6);
      let sum = 0;
      for (let d = start; d <= end; d += 1) sum += dailyExpense[d - 1] || 0;
      weeks.push({ label: `W${weeks.length + 1}`, range: `${start}-${end}`, total: round2(sum) });
    }

    // Last 7 days vs prior 7 days (within elapsed window)
    const endDay = Math.max(1, snap.elapsedDays || snap.currentDay);
    let last7 = 0;
    let prev7 = 0;
    for (let d = Math.max(1, endDay - 6); d <= endDay; d += 1) last7 += dailyExpense[d - 1] || 0;
    for (let d = Math.max(1, endDay - 13); d <= Math.max(0, endDay - 7); d += 1) prev7 += dailyExpense[d - 1] || 0;
    last7 = round2(last7);
    prev7 = round2(prev7);
    const todaySpend = round2(dailyExpense[clamp(snap.currentDay, 1, snap.numDays) - 1] || 0);
    const weekTrendPct = prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : null;
    const monthTrendPct = prevExpense > 0 ? Math.round(((projectedSpend - prevExpense) / prevExpense) * 100) : null;

    // Category breakdown sorted desc
    const categories = Object.keys(byCategory)
      .map((name) => {
        const amount = byCategory[name];
        const share = totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0;
        const cap = Math.max(0, Number(snap.categoryBudgets[name]) || 0);
        const capPct = cap > 0 ? Math.round((amount / cap) * 100) : 0;
        let status = 'ok';
        if (cap > 0 && capPct > 100) status = 'over';
        else if (cap > 0 && capPct >= 85) status = 'warn';
        return { name, label: snap.catLabel(name), amount, share, cap, capPct, remaining: cap > 0 ? round2(cap - amount) : null, status };
      })
      .sort((a, b) => b.amount - a.amount);

    const topCategory = categories[0] || null;
    const overBudgetCats = categories.filter((c) => c.status === 'over');
    const warnBudgetCats = categories.filter((c) => c.status === 'warn');

    const insights = [];
    if (expenseCount === 0) {
      insights.push({
        tone: 'info',
        title: txText(L, { en: 'No expenses logged yet', tanglish: 'Innum expenses add pannala', ta: 'இன்னும் செலவுகள் சேர்க்கப்படவில்லை' }),
        detail: txText(L, {
          en: 'Add a few transactions to unlock spending trends and explainable projections.',
          tanglish: 'Konjam expenses add pannina spending trends & explainable estimates kaattum.',
          ta: 'சில செலவுகளைச் சேர்த்தால் செலவுப் போக்குகளும் கணிப்புகளும் காட்டப்படும்.'
        })
      });
    } else {
      if (snap.monthlyBudget > 0) {
        if (totalExpense > snap.monthlyBudget) {
          insights.push({
            tone: 'error',
            title: txText(L, {
              en: `Over monthly budget by ${m(totalExpense - snap.monthlyBudget)}`,
              tanglish: `Monthly budget-a vida ${m(totalExpense - snap.monthlyBudget)} adhigam`,
              ta: `மாதாந்திர பட்ஜெட்டை விட ${m(totalExpense - snap.monthlyBudget)} அதிகம்`
            }),
            detail: txText(L, {
              en: `You have used ${budgetUtilization}% of ${m(snap.monthlyBudget)}. Pause non-essential spending for the remaining ${daysLeft} days.`,
              tanglish: `${m(snap.monthlyBudget)}-la ${budgetUtilization}% use panniyachu. Meedhi ${daysLeft} naalukku avasiyam illadha selava kuraiyunga.`,
              ta: `${m(snap.monthlyBudget)}-இல் ${budgetUtilization}% பயன்படுத்தப்பட்டுள்ளது. மீதமுள்ள ${daysLeft} நாட்களுக்கு அத்தியாவசியமில்லாத செலவைக் குறைக்கவும்.`
            })
          });
        } else if (projectedSpend > snap.monthlyBudget) {
          insights.push({
            tone: 'warning',
            title: txText(L, {
              en: `Projected to exceed budget (${m(projectedSpend)})`,
              tanglish: `Indha speed-la ${m(projectedSpend)} pogum — budget thaandum`,
              ta: `இந்த வேகத்தில் ${m(projectedSpend)} ஆகும் — பட்ஜெட்டைத் தாண்டும்`
            }),
            detail: txText(L, {
              en: `Formula: ${m(totalExpense)} ÷ ${elapsed} days × ${snap.numDays} days. Keep daily spend under ${m(safeDailyRemaining)} to stay within ${m(snap.monthlyBudget)}.`,
              tanglish: `Formula: ${m(totalExpense)} ÷ ${elapsed} naal × ${snap.numDays} naal. Budget ulla irukka daily ${m(safeDailyRemaining)}-kku keezha selavu pannunga.`,
              ta: `கணக்கீடு: ${m(totalExpense)} ÷ ${elapsed} நாட்கள் × ${snap.numDays} நாட்கள். பட்ஜெட்டுக்குள் இருக்க தினமும் ${m(safeDailyRemaining)}-க்குள் செலவு செய்யுங்கள்.`
            })
          });
        } else {
          insights.push({
            tone: 'success',
            title: txText(L, {
              en: `On track — ${m(remainingBudget)} budget left`,
              tanglish: `Budget track-la irukku — ${m(remainingBudget)} meedhi`,
              ta: `பட்ஜெட் கட்டுப்பாட்டில் உள்ளது — ${m(remainingBudget)} மீதி`
            }),
            detail: txText(L, {
              en: `At ${m(dailyAverage)}/day, projected month-end spend is ${m(projectedSpend)} (${projectedBudgetPct}% of budget). Safe daily room: ${m(safeDailyRemaining)}.`,
              tanglish: `Daily ${m(dailyAverage)} speed-la month-end ${m(projectedSpend)} (${projectedBudgetPct}%) varum. Safe daily limit: ${m(safeDailyRemaining)}.`,
              ta: `தினசரி ${m(dailyAverage)} வீதத்தில் மாத இறுதியில் ${m(projectedSpend)} (${projectedBudgetPct}%) ஆகலாம். பாதுகாப்பான தினசரி வரம்பு: ${m(safeDailyRemaining)}.`
            })
          });
        }
      }

      if (topCategory) {
        insights.push({
          tone: 'info',
          title: txText(L, {
            en: `Top category: ${topCategory.label} (${topCategory.share}%)`,
            tanglish: `Adhigam selavu: ${topCategory.label} (${topCategory.share}%)`,
            ta: `அதிக செலவுப் பிரிவு: ${topCategory.label} (${topCategory.share}%)`
          }),
          detail: txText(L, {
            en: `${m(topCategory.amount)} spent in ${topCategory.label}${topCategory.cap > 0 ? ` — ${topCategory.capPct}% of its ${m(topCategory.cap)} cap.` : '.'}`,
            tanglish: `${topCategory.label}-la ${m(topCategory.amount)} selavu${topCategory.cap > 0 ? ` — ${m(topCategory.cap)} cap-la ${topCategory.capPct}% use aagiduchu.` : '.'}`,
            ta: `${topCategory.label}-இல் ${m(topCategory.amount)} செலவு${topCategory.cap > 0 ? ` — ${m(topCategory.cap)} வரம்பில் ${topCategory.capPct}% பயன்படுத்தப்பட்டது.` : '.'}`
          })
        });
      }

      overBudgetCats.slice(0, 2).forEach((c) => {
        insights.push({
          tone: 'error',
          title: txText(L, {
            en: `${c.label} cap exceeded (${c.capPct}%)`,
            tanglish: `${c.label} cap thaandiyachu (${c.capPct}%)`,
            ta: `${c.label} வரம்பு தாண்டியுள்ளது (${c.capPct}%)`
          }),
          detail: txText(L, {
            en: `${m(c.amount - c.cap)} over the ${m(c.cap)} target.`,
            tanglish: `${m(c.cap)} target-a vida ${m(c.amount - c.cap)} adhigam.`,
            ta: `${m(c.cap)} இலக்கை விட ${m(c.amount - c.cap)} அதிகம்.`
          })
        });
      });

      if (weekTrendPct !== null && prev7 > 0) {
        const up = weekTrendPct > 0;
        insights.push({
          tone: up && weekTrendPct >= 15 ? 'warning' : 'success',
          title: txText(L, {
            en: `Last 7 days: ${m(last7)} (${up ? '+' : ''}${weekTrendPct}% vs prior week)`,
            tanglish: `Last 7 days: ${m(last7)} (munna week-a vida ${up ? '+' : ''}${weekTrendPct}%)`,
            ta: `கடந்த 7 நாட்கள்: ${m(last7)} (முந்தைய வாரத்தை விட ${up ? '+' : ''}${weekTrendPct}%)`
          }),
          detail: txText(L, {
            en: up
              ? `Weekly spend rose from ${m(prev7)}. Check recent Dining or Shopping entries.`
              : `Nice discipline — weekly spend dropped from ${m(prev7)}.`,
            tanglish: up
              ? `Munna week ${m(prev7)}-la irundhu erirukku. Recent entries check pannunga.`
              : `Nalla control — munna week ${m(prev7)}-la irundhu kuranjirukku.`,
            ta: up
              ? `முந்தைய வாரம் ${m(prev7)}-லிருந்து அதிகரித்துள்ளது. சமீபத்திய செலவுகளைச் சரிபார்க்கவும்.`
              : `நல்ல கட்டுப்பாடு — முந்தைய வாரம் ${m(prev7)}-லிருந்து குறைந்துள்ளது.`
          })
        });
      }
    }

    return {
      totalIncome: round2(totalIncome),
      totalExpense: round2(totalExpense),
      net: round2(totalIncome - totalExpense),
      txCount,
      expenseCount,
      monthlyBudget: snap.monthlyBudget,
      remainingBudget,
      budgetUtilization,
      dailyAverage,
      todaySpend,
      last7,
      prev7,
      weekTrendPct,
      projectedSpend,
      projectedBudgetPct,
      daysLeft,
      elapsedDays: snap.elapsedDays,
      numDays: snap.numDays,
      safeDailyRemaining,
      savingsRate,
      prevExpense: round2(prevExpense),
      prevIncome: round2(prevIncome),
      monthTrendPct,
      dailyExpense,
      weeks,
      categories,
      topCategory,
      overBudgetCats,
      warnBudgetCats,
      highestTx,
      projectionFormula: `${m(totalExpense)} ÷ ${elapsed} × ${snap.numDays} = ${m(projectedSpend)}`,
      insights
    };
  }

  // ============================================================
  // C. AI Habit Intelligence
  // ============================================================
  function analyzeHabits(rawSnapshot) {
    const snap = normalizeSnapshot(rawSnapshot);
    const L = snap.lang;
    const elapsed = snap.elapsedDays;
    const refDay = Math.max(1, elapsed || snap.currentDay);

    let totalChecks = 0;
    let bestStreakOverall = 0;
    let bestCurrentStreak = 0;
    let recent7Checks = 0;
    let prev7Checks = 0;
    const weekdayTotals = Array(7).fill(0);
    const weekdayDays = Array(7).fill(0);
    const [yr, mo] = String(snap.monthKey || '2026-01').split('-').map(Number);

    for (let d = 1; d <= elapsed; d += 1) {
      const wd = new Date(yr || 2026, (mo || 1) - 1, d).getDay();
      weekdayDays[wd] += 1;
    }

    const habitStats = snap.habits.map((h) => {
      const days = h && h.days && typeof h.days === 'object' ? h.days : {};
      let count = 0;
      let last7 = 0;
      let p7 = 0;
      let missedRecent = 0;
      for (let d = 1; d <= snap.numDays; d += 1) {
        if (days[d]) {
          count += 1;
          if (d <= elapsed) {
            const wd = new Date(yr || 2026, (mo || 1) - 1, d).getDay();
            weekdayTotals[wd] += 1;
          }
        }
      }
      for (let d = Math.max(1, refDay - 6); d <= refDay; d += 1) {
        if (days[d]) last7 += 1;
        else if (d <= elapsed) missedRecent += 1;
      }
      for (let d = Math.max(1, refDay - 13); d <= Math.max(0, refDay - 7); d += 1) {
        if (days[d]) p7 += 1;
      }
      let consecutiveMissed = 0;
      for (let d = refDay; d >= 1; d -= 1) {
        if (days[d]) break;
        if (snap.isCurrentMonth && d === snap.currentDay && consecutiveMissed === 0) continue;
        consecutiveMissed += 1;
      }

      const streak = computeHabitStreak(h, snap.numDays, refDay, snap.isCurrentMonth);
      const rate = elapsed > 0 ? clamp(Math.round((count / elapsed) * 100), 0, 100) : 0;
      const target = Math.max(1, Number(h.target) || snap.numDays);
      const targetPct = clamp(Math.round((count / target) * 100), 0, 100);
      totalChecks += count;
      recent7Checks += last7;
      prev7Checks += p7;
      if (streak.best > bestStreakOverall) bestStreakOverall = streak.best;
      if (streak.current > bestCurrentStreak) bestCurrentStreak = streak.current;

      return {
        id: h.id,
        name: h.name,
        category: h.category || 'Lifestyle',
        categoryLabel: snap.catLabel(h.category || 'Lifestyle'),
        color: h.color || 'var(--primary)',
        count,
        target,
        targetPct,
        rate,
        currentStreak: streak.current,
        bestStreak: streak.best,
        last7,
        prev7: p7,
        missedRecent,
        consecutiveMissed,
        missedToday: !days[snap.currentDay]
      };
    });

    const totalPossible = snap.habits.length * Math.max(1, elapsed);
    const consistency = snap.habits.length > 0 && elapsed > 0 ? clamp(Math.round((totalChecks / totalPossible) * 100), 0, 100) : 0;
    const trendDelta = recent7Checks - prev7Checks;
    const trendPct = prev7Checks > 0 ? Math.round(((recent7Checks - prev7Checks) / prev7Checks) * 100) : null;

    const sortedByRate = [...habitStats].sort((a, b) => b.rate - a.rate);
    const strongest = sortedByRate[0] || null;
    const weakest = sortedByRate.length > 1 ? sortedByRate[sortedByRate.length - 1] : (sortedByRate[0] && sortedByRate[0].rate < 60 ? sortedByRate[0] : null);
    const missedHabits = habitStats.filter((h) => h.consecutiveMissed >= 2 || (snap.isCurrentMonth && h.missedToday && h.rate < 70));
    const missedTodayList = habitStats.filter((h) => h.missedToday);

    const dayNames = txText(L, {
      en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      tanglish: ['Nyaa', 'Thingal', 'Sevvai', 'Budhan', 'Vyaazhan', 'Velli', 'Sani'],
      ta: ['ஞா', 'தி', 'செ', 'பு', 'வி', 'வெ', 'ச']
    });
    let bestWeekday = null;
    let bestWdPct = -1;
    for (let i = 0; i < 7; i += 1) {
      if (weekdayDays[i] > 0 && snap.habits.length > 0) {
        const pct = Math.round((weekdayTotals[i] / (weekdayDays[i] * snap.habits.length)) * 100);
        if (pct > bestWdPct) {
          bestWdPct = pct;
          bestWeekday = { day: dayNames[i], pct };
        }
      }
    }

    const suggestions = [];
    if (snap.habits.length === 0) {
      suggestions.push({
        tone: 'info',
        title: txText(L, { en: 'Start with 2–3 tiny habits', tanglish: '2–3 chinna habits-la start pannunga', ta: '2–3 சிறிய பழக்கங்களுடன் தொடங்குங்கள்' }),
        detail: txText(L, {
          en: 'Small daily wins like 10m walking or drinking 2L water build lasting momentum.',
          tanglish: '10 mins walking, 2L thanni maari chinna habits romba easy-aa continue pannalam.',
          ta: '10 நிமிட நடைப்பயிற்சி, 2 லிட்டர் தண்ணீர் போன்ற சிறிய பழக்கங்கள் நீடித்த மாற்றத்தைத் தரும்.'
        })
      });
    } else {
      if (consistency >= 75) {
        suggestions.push({
          tone: 'success',
          title: txText(L, { en: `Strong consistency (${consistency}%)`, tanglish: `Super consistency (${consistency}%)!`, ta: `சிறப்பான தொடர்ச்சி (${consistency}%)!` }),
          detail: txText(L, {
            en: `${strongest ? `Top performer: "${strongest.name}" (${strongest.rate}%). ` : ''}Protect your morning slot so streaks keep compounding.`,
            tanglish: `${strongest ? `Best habit: "${strongest.name}" (${strongest.rate}%). ` : ''}Morning time-la indha streak-a maintain pannunga.`,
            ta: `${strongest ? `சிறந்த பழக்கம்: "${strongest.name}" (${strongest.rate}%). ` : ''}காலை நேரத்தைக் காத்து இந்தத் தொடர்ச்சியைப் பேணுங்கள்.`
          })
        });
      } else {
        suggestions.push({
          tone: 'warning',
          title: txText(L, { en: `Consistency can climb from ${consistency}%`, tanglish: `Consistency ${consistency}% — konjam push pannalam`, ta: `தொடர்ச்சி ${consistency}% — இன்னும் உயர்த்தலாம்` }),
          detail: txText(L, {
            en: 'Aim for 75%+ by pairing your hardest habit right after an existing morning routine.',
            tanglish: 'Kastama irukkira habit-a morning routine-ku udane jodi pottu try pannunga.',
            ta: 'கடினமான பழக்கத்தை ஏற்கனவே உள்ள காலை வழக்கத்திற்குப் பிறகு இணைத்து முயற்சிக்கவும்.'
          })
        });
      }
      if (weakest && weakest.rate < 65) {
        suggestions.push({
          tone: 'warning',
          title: txText(L, { en: `Shrink "${weakest.name}" for 7 days`, tanglish: `"${weakest.name}"-a 7 naalukku simplify pannunga`, ta: `"${weakest.name}" பழக்கத்தை 7 நாட்களுக்கு எளிதாக்குங்கள்` }),
          detail: txText(L, {
            en: `Currently at ${weakest.rate}% (${weakest.count}/${elapsed} days). Cut the effort in half temporarily to rebuild the streak.`,
            tanglish: `Ippo ${weakest.rate}% (${weakest.count}/${elapsed} naal). Paadhi time/effort-la panna streak thirumba varum.`,
            ta: `தற்போது ${weakest.rate}% (${weakest.count}/${elapsed} நாட்கள்). தொடர்ச்சியை மீட்க முயற்சியை பாதியாகக் குறைத்துப் பழகுங்கள்.`
          })
        });
      }
      if (missedHabits.length > 0) {
        const names = missedHabits.slice(0, 3).map((x) => x.name).join(', ');
        suggestions.push({
          tone: 'error',
          title: txText(L, { en: `Missed recently: ${missedHabits.length}`, tanglish: `Missed habits: ${missedHabits.length}`, ta: `தவறவிட்ட பழக்கங்கள்: ${missedHabits.length}` }),
          detail: txText(L, {
            en: `Check back in on ${names}. Never miss two days in a row — even a 5-minute version counts.`,
            tanglish: `${names} thirumba start pannunga. 2 naal thodarnthu miss pannadheenga — 5 mins pannalum ok!`,
            ta: `${names} பழக்கங்களை மீண்டும் தொடங்குங்கள். தொடர்ந்து 2 நாட்கள் தவறவிடாதீர்கள் — 5 நிமிடமும் கணக்கில் வரும்.`
          })
        });
      }
      if (bestWeekday) {
        suggestions.push({
          tone: 'info',
          title: txText(L, { en: `Best day: ${bestWeekday.day} (${bestWeekday.pct}%)`, tanglish: `Best naal: ${bestWeekday.day} (${bestWeekday.pct}%)`, ta: `சிறந்த நாள்: ${bestWeekday.day} (${bestWeekday.pct}%)` }),
          detail: txText(L, {
            en: 'Copy whatever made that day smooth — less friction, earlier start, or fewer distractions.',
            tanglish: 'Andha naal-la enna smooth-aa pocho adhaiye matha naalukkum repeat pannunga.',
            ta: 'அந்த நாளில் எளிதாகச் செய்த அதே அமைப்பை மற்ற நாட்களிலும் பின்பற்றுங்கள்.'
          })
        });
      }
    }

    return {
      totalHabits: snap.habits.length,
      totalChecks,
      consistency,
      bestCurrentStreak,
      bestStreakOverall,
      recent7Checks,
      prev7Checks,
      trendDelta,
      trendPct,
      strongest,
      weakest,
      missedHabits,
      missedTodayList,
      bestWeekday,
      habitStats: sortedByRate,
      suggestions
    };
  }

  // ============================================================
  // Tasks, Goals & Journal Snapshot Helper
  // ============================================================
  function analyzeTasksAndJournal(snap) {
    let tasksTotal = 0;
    let tasksDone = 0;
    let highPending = [];
    let todayTotal = 0;
    let todayDone = 0;
    Object.keys(snap.dailyTasks).forEach((dayStr) => {
      const list = Array.isArray(snap.dailyTasks[dayStr]) ? snap.dailyTasks[dayStr] : [];
      const dayNum = parseInt(dayStr, 10);
      list.forEach((tk) => {
        tasksTotal += 1;
        if (tk && tk.done) tasksDone += 1;
        else if (tk && tk.priority === 'High') highPending.push({ day: dayNum, text: tk.text || '' });
        if (dayNum === snap.currentDay) {
          todayTotal += 1;
          if (tk && tk.done) todayDone += 1;
        }
      });
    });
    const taskRate = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : 0;

    const moodScores = { great: 5, good: 4, okay: 3, low: 2, rough: 1 };
    const moodCounts = {};
    let journalDays = 0;
    let energySum = 0;
    let energyCount = 0;
    let moodSum = 0;
    let moodCount = 0;
    let totalWins = 0;
    let latestPriority = '';
    let latestDay = 0;

    Object.keys(snap.dailyUpdates).forEach((dayStr) => {
      const entry = snap.dailyUpdates[dayStr];
      if (!entry || typeof entry !== 'object') return;
      journalDays += 1;
      const d = parseInt(dayStr, 10) || 0;
      if (entry.mood && moodScores[entry.mood]) {
        moodCounts[entry.mood] = (moodCounts[entry.mood] || 0) + 1;
        moodSum += moodScores[entry.mood];
        moodCount += 1;
      }
      const en = Number(entry.energy) || 0;
      if (en > 0) {
        energySum += en;
        energyCount += 1;
      }
      if (Array.isArray(entry.wins)) totalWins += entry.wins.length;
      if (entry.tomorrow && d >= latestDay) {
        latestDay = d;
        latestPriority = String(entry.tomorrow);
      }
    });

    let dominantMood = null;
    Object.keys(moodCounts).forEach((mk) => {
      if (!dominantMood || moodCounts[mk] > moodCounts[dominantMood]) dominantMood = mk;
    });

    const goalDetails = snap.goals.map((g) => ({
      id: g.id,
      title: g.title,
      category: g.category || 'Personal',
      priority: g.priority || 'Medium',
      progress: getGoalProgress(g)
    }));
    const completedGoals = goalDetails.filter((g) => g.progress >= 100).length;
    const avgGoalProgress = goalDetails.length > 0 ? Math.round(goalDetails.reduce((a, b) => a + b.progress, 0) / goalDetails.length) : 0;
    const behindGoals = goalDetails.filter((g) => g.progress < 50).sort((a, b) => a.progress - b.progress);

    return {
      tasksTotal,
      tasksDone,
      tasksPending: tasksTotal - tasksDone,
      taskRate,
      todayTotal,
      todayDone,
      highPending,
      journalDays,
      avgEnergy: energyCount > 0 ? round1(energySum / energyCount) : null,
      avgMood: moodCount > 0 ? round1(moodSum / moodCount) : null,
      dominantMood,
      moodCounts,
      totalWins,
      latestPriority,
      goalsTotal: goalDetails.length,
      completedGoals,
      avgGoalProgress,
      behindGoals,
      goalDetails
    };
  }

  // ============================================================
  // A. AI Personal Coach
  // ============================================================
  function analyzeCoach(rawSnapshot) {
    const snap = normalizeSnapshot(rawSnapshot);
    const L = snap.lang;
    const m = (v) => fmtMoney(v, snap.currencySymbol, snap.locale);
    const exp = analyzeExpenses(rawSnapshot);
    const hab = analyzeHabits(rawSnapshot);
    const tj = analyzeTasksAndJournal(snap);

    // Weighted Sync Score (0–100)
    const habitPart = hab.totalHabits > 0 ? hab.consistency : 50;
    let budgetPart = 75;
    if (exp.monthlyBudget > 0) {
      if (exp.projectedSpend <= exp.monthlyBudget) budgetPart = 92;
      else if (exp.totalExpense <= exp.monthlyBudget) budgetPart = Math.max(45, Math.round(100 - (exp.projectedBudgetPct - 100)));
      else budgetPart = Math.max(15, Math.round(60 - (exp.budgetUtilization - 100)));
    }
    const goalPart = tj.goalsTotal > 0 ? tj.avgGoalProgress : 55;
    const routinePart = tj.tasksTotal > 0 || tj.journalDays > 0
      ? clamp(Math.round((tj.taskRate * 0.65) + Math.min(35, (tj.journalDays / Math.max(1, snap.elapsedDays)) * 55)), 0, 100)
      : 50;

    const syncScore = clamp(Math.round(habitPart * 0.35 + budgetPart * 0.25 + goalPart * 0.20 + routinePart * 0.20), 0, 100);
    const statusLabel = syncScore >= 80
      ? txText(L, { en: 'In Sync', tanglish: 'Full Sync-la irukku', ta: 'சிறப்பான ஒத்திசைவு' })
      : syncScore >= 60
        ? txText(L, { en: 'Steady Momentum', tanglish: 'Nalla Progress', ta: 'நிலையான முன்னேற்றம்' })
        : txText(L, { en: 'Needs Focus', tanglish: 'Konjam Focus Venum', ta: 'கவனம் தேவை' });

    const suggestions = [];
    if (hab.missedTodayList.length > 0 && snap.isCurrentMonth) {
      suggestions.push({
        area: 'habit',
        title: txText(L, { en: `Complete ${hab.missedTodayList.length} pending habit(s) today`, tanglish: `Innaiku ${hab.missedTodayList.length} habit(s) pending`, ta: `இன்று ${hab.missedTodayList.length} பழக்கங்கள் மீதம்` }),
        detail: txText(L, {
          en: `Start with "${hab.missedTodayList[0].name}" — finishing one unlocks momentum for the rest.`,
          tanglish: `"${hab.missedTodayList[0].name}" first mudinga — streak boost aagum.`,
          ta: `"${hab.missedTodayList[0].name}" பழக்கத்துடன் தொடங்குங்கள் — உத்வேகம் கூடும்.`
        })
      });
    }
    if (exp.monthlyBudget > 0 && exp.projectedSpend > exp.monthlyBudget) {
      suggestions.push({
        area: 'expense',
        title: txText(L, { en: `Cap daily spend at ${m(exp.safeDailyRemaining)}`, tanglish: `Daily spend limit ${m(exp.safeDailyRemaining)} vaiyunga`, ta: `தினசரி செலவை ${m(exp.safeDailyRemaining)}-க்குள் வையுங்கள்` }),
        detail: txText(L, {
          en: `Current pace projects ${m(exp.projectedSpend)} vs ${m(exp.monthlyBudget)} budget.`,
          tanglish: `Ippo pogura speed-la ${m(exp.projectedSpend)} varum (budget: ${m(exp.monthlyBudget)}).`,
          ta: `தற்போதைய வேகத்தில் ${m(exp.projectedSpend)} ஆகும் (பட்ஜெட்: ${m(exp.monthlyBudget)}).`
        })
      });
    }
    if (tj.highPending.length > 0) {
      suggestions.push({
        area: 'task',
        title: txText(L, { en: `Clear ${tj.highPending.length} high-priority task(s)`, tanglish: `${tj.highPending.length} High-priority task(s) mudinga`, ta: `${tj.highPending.length} முக்கிய பணிகளை முடியுங்கள்` }),
        detail: txText(L, {
          en: `Top item: "${tj.highPending[0].text}". Knock it out in your first focused hour.`,
          tanglish: `First: "${tj.highPending[0].text}". Morning focus slot-la mudichidunga.`,
          ta: `முதலில்: "${tj.highPending[0].text}". காலை முதல் மணி நேரத்தில் முடியுங்கள்.`
        })
      });
    }
    if (tj.behindGoals.length > 0) {
      suggestions.push({
        area: 'goal',
        title: txText(L, { en: `Unblock "${tj.behindGoals[0].title}"`, tanglish: `"${tj.behindGoals[0].title}" goal-a push pannunga`, ta: `"${tj.behindGoals[0].title}" இலக்கை முன்னேற்றுங்கள்` }),
        detail: txText(L, {
          en: `Currently at ${tj.behindGoals[0].progress}%. Add one small milestone for this week.`,
          tanglish: `Ippo ${tj.behindGoals[0].progress}%-la irukku. Indha week-ku oru chinna milestone set pannunga.`,
          ta: `தற்போது ${tj.behindGoals[0].progress}%-இல் உள்ளது. இந்த வாரம் ஒரு சிறிய மைல்கல்லைச் சேர்க்கவும்.`
        })
      });
    }
    if (suggestions.length === 0) {
      suggestions.push({
        area: 'win',
        title: txText(L, { en: 'Balanced rhythm across every pillar', tanglish: 'Ellaam semma balance-la pogudhu!', ta: 'அனைத்தும் சிறந்த சமநிலையில் உள்ளன!' }),
        detail: txText(L, {
          en: 'Keep logging daily wins in your Journal and review your budget pace every Sunday.',
          tanglish: 'Daily Journal-la wins note pannunga, Sunday budget pace check pannunga.',
          ta: 'தினசரி வெற்றிகளை குறிப்பேட்டில் பதிவு செய்து, ஒவ்வொரு ஞாயிறும் பட்ஜெட்டைப் பாருங்கள்.'
        })
      });
    }

    const topWeakHabit = hab.weakest ? hab.weakest.name : txText(L, { en: 'your core habit', tanglish: 'main habit', ta: 'முக்கிய பழக்கம்' });
    const topSpendCat = exp.topCategory ? exp.topCategory.label : txText(L, { en: 'discretionary spending', tanglish: 'extra selavu', ta: 'கூடுதல் செலவு' });
    const topGoal = tj.behindGoals[0] ? tj.behindGoals[0].title : (tj.goalDetails[0] ? tj.goalDetails[0].title : txText(L, { en: 'your #1 goal', tanglish: '#1 goal', ta: 'முதல் இலக்கு' }));
    const dailyCapTxt = exp.monthlyBudget > 0 && exp.safeDailyRemaining > 0 ? m(exp.safeDailyRemaining) : m(Math.max(100, exp.dailyAverage * 0.9));

    const sevenDayPlan = [
      {
        day: 1,
        focus: txText(L, { en: 'Reset & Audit', tanglish: 'Reset & Check', ta: 'மீளமைப்பு & ஆய்வு' }),
        action: txText(L, {
          en: `Review ${topSpendCat} entries and complete "${topWeakHabit}" first thing today.`,
          tanglish: `${topSpendCat} selavu check pannittu "${topWeakHabit}" today first mudinga.`,
          ta: `${topSpendCat} செலவுகளைப் பார்த்து "${topWeakHabit}" பழக்கத்தை இன்று முதலில் முடியுங்கள்.`
        })
      },
      {
        day: 2,
        focus: txText(L, { en: 'Budget Guardrail', tanglish: 'Budget Control', ta: 'பட்ஜெட் கட்டுப்பாடு' }),
        action: txText(L, {
          en: `Keep total spending under ${dailyCapTxt} and log every item via Quick Expense.`,
          tanglish: `Today spend ${dailyCapTxt}-kku keezha vaiyunga; Quick Expense-la udane podunga.`,
          ta: `இன்றைய செலவை ${dailyCapTxt}-க்குள் வைத்து Quick Expense-இல் உடனே பதிவு செய்யுங்கள்.`
        })
      },
      {
        day: 3,
        focus: txText(L, { en: 'Goal Sprint', tanglish: 'Goal Push', ta: 'இலக்கு முன்னேற்றம்' }),
        action: txText(L, {
          en: `Spend 30 uninterrupted minutes advancing "${topGoal}" and update its progress slider.`,
          tanglish: `"${topGoal}"-ku 30 mins focus kuduthu progress slider update pannunga.`,
          ta: `"${topGoal}" இலக்கிற்கு 30 நிமிடம் கவனம் கொடுத்து முன்னேற்றத்தைப் புதுப்பிக்கவும்.`
        })
      },
      {
        day: 4,
        focus: txText(L, { en: 'Streak Protection', tanglish: 'Streak Kaapom', ta: 'தொடர்ச்சி பாதுகாப்பு' }),
        action: txText(L, {
          en: `Do a 5-minute minimum version of any habit you feel like skipping today.`,
          tanglish: 'Skip pannanum-nu thonura habit-a kooda 5 mins-ku pannidunga.',
          ta: 'தவிர்க்கத் தோன்றும் பழக்கத்தையும் இன்று குறைந்தது 5 நிமிடமாவது செய்யுங்கள்.'
        })
      },
      {
        day: 5,
        focus: txText(L, { en: 'No-Impulse Day', tanglish: 'Impulse Stop Day', ta: 'அனாவசிய செலவுத் தவிர்ப்பு' }),
        action: txText(L, {
          en: `Pause non-essential purchases for 24 hours; check your top category share afterwards.`,
          tanglish: 'Avasiyam illadha purchase 24 hrs wait pannunga; top category % paarkalam.',
          ta: 'அத்தியாவசியமில்லாத வாங்குதல்களை 24 மணி நேரம் நிறுத்தி வையுங்கள்.'
        })
      },
      {
        day: 6,
        focus: txText(L, { en: 'Task Sweep', tanglish: 'Pending Clear', ta: 'மீதப் பணிகள்' }),
        action: txText(L, {
          en: tj.highPending.length > 0
            ? `Finish "${tj.highPending[0].text}" and clear 2 small calendar tasks.`
            : 'Clear 2 small calendar tasks and tidy next week priorities.',
          tanglish: tj.highPending.length > 0
            ? `"${tj.highPending[0].text}" mudichittu 2 chinna calendar tasks clear pannunga.`
            : '2 chinna calendar tasks mudichu next week plan ready pannunga.',
          ta: tj.highPending.length > 0
            ? `"${tj.highPending[0].text}" முடித்து 2 சிறிய காலண்டர் பணிகளை முடியுங்கள்.`
            : '2 சிறிய பணிகளை முடித்து அடுத்த வாரத் திட்டத்தைத் தயார் செய்யுங்கள்.'
        })
      },
      {
        day: 7,
        focus: txText(L, { en: 'Weekly Sync Review', tanglish: 'Weekly Review', ta: 'வாராந்திர ஆய்வு' }),
        action: txText(L, {
          en: 'Write a 3-line Journal reflection, celebrate your wins, and open Monthly Report.',
          tanglish: 'Journal-la 3 line reflection ezhudhi wins celebrate pannittu Monthly Report paarunga.',
          ta: 'குறிப்பேட்டில் 3 வரி சுருக்கம் எழுதி மாதாந்திர அறிக்கையைப் பாருங்கள்.'
        })
      }
    ];

    return {
      syncScore,
      statusLabel,
      pillars: {
        habits: habitPart,
        budget: budgetPart,
        goals: goalPart,
        routine: routinePart
      },
      weeklyPerformance: {
        habitChecks7d: hab.recent7Checks,
        habitDelta7d: hab.trendDelta,
        spend7d: exp.last7,
        spendTrendPct: exp.weekTrendPct,
        tasksDone: tj.tasksDone,
        tasksTotal: tj.tasksTotal,
        journalDays: tj.journalDays,
        avgEnergy: tj.avgEnergy,
        dominantMood: tj.dominantMood
      },
      suggestions,
      sevenDayPlan,
      latestPriority: tj.latestPriority
    };
  }

  // ============================================================
  // E. SAMORA Monthly Intelligence Report
  // ============================================================
  function buildMonthlyReport(rawSnapshot) {
    const snap = normalizeSnapshot(rawSnapshot);
    const L = snap.lang;
    const m = (v) => fmtMoney(v, snap.currencySymbol, snap.locale);
    const exp = analyzeExpenses(rawSnapshot);
    const hab = analyzeHabits(rawSnapshot);
    const coach = analyzeCoach(rawSnapshot);
    const tj = analyzeTasksAndJournal(snap);

    const highlights = [];
    if (exp.totalIncome > 0 || exp.totalExpense > 0) {
      highlights.push(txText(L, {
        en: `Financial balance: ${m(exp.net)} net (${m(exp.totalIncome)} income − ${m(exp.totalExpense)} spend).`,
        tanglish: `Net balance: ${m(exp.net)} (${m(exp.totalIncome)} varavu − ${m(exp.totalExpense)} selavu).`,
        ta: `நிகர இருப்பு: ${m(exp.net)} (${m(exp.totalIncome)} வரவு − ${m(exp.totalExpense)} செலவு).`
      }));
    }
    if (hab.totalHabits > 0) {
      highlights.push(txText(L, {
        en: `Habit consistency hit ${hab.consistency}% with a best streak of ${hab.bestStreakOverall} days.`,
        tanglish: `Habit consistency ${hab.consistency}% — best streak ${hab.bestStreakOverall} naal.`,
        ta: `பழக்கத் தொடர்ச்சி ${hab.consistency}% — சிறந்த தொடர் ${hab.bestStreakOverall} நாட்கள்.`
      }));
    }
    if (tj.goalsTotal > 0) {
      highlights.push(txText(L, {
        en: `Goals achieved: ${tj.completedGoals}/${tj.goalsTotal} (avg progress ${tj.avgGoalProgress}%).`,
        tanglish: `Goals completed: ${tj.completedGoals}/${tj.goalsTotal} (avg ${tj.avgGoalProgress}%).`,
        ta: `முடிக்கப்பட்ட இலக்குகள்: ${tj.completedGoals}/${tj.goalsTotal} (சராசரி ${tj.avgGoalProgress}%).`
      }));
    }
    if (tj.tasksTotal > 0) {
      highlights.push(txText(L, {
        en: `Calendar tasks completed: ${tj.tasksDone}/${tj.tasksTotal} (${tj.taskRate}%).`,
        tanglish: `Calendar tasks mudichadhu: ${tj.tasksDone}/${tj.tasksTotal} (${tj.taskRate}%).`,
        ta: `முடிக்கப்பட்ட காலண்டர் பணிகள்: ${tj.tasksDone}/${tj.tasksTotal} (${tj.taskRate}%).`
      }));
    }
    if (tj.journalDays > 0) {
      highlights.push(txText(L, {
        en: `Journaled ${tj.journalDays} days${tj.avgEnergy ? ` with avg energy ${tj.avgEnergy}/5` : ''}.`,
        tanglish: `${tj.journalDays} naal journal ezhudhirukkeenga${tj.avgEnergy ? ` (avg energy ${tj.avgEnergy}/5)` : ''}.`,
        ta: `${tj.journalDays} நாட்கள் குறிப்பேடு எழுதியுள்ளீர்கள்${tj.avgEnergy ? ` (சராசரி ஆற்றல் ${tj.avgEnergy}/5)` : ''}.`
      }));
    }

    const nextMonthSuggestions = [];
    if (exp.overBudgetCats.length > 0) {
      nextMonthSuggestions.push(txText(L, {
        en: `Adjust or tighten the ${exp.overBudgetCats.map((c) => c.label).join(', ')} budget cap before day 1.`,
        tanglish: `Day 1-ku munnadi ${exp.overBudgetCats.map((c) => c.label).join(', ')} cap-a review pannunga.`,
        ta: `மாத முதல் நாளுக்கு முன்பே ${exp.overBudgetCats.map((c) => c.label).join(', ')} வரம்பைச் சரிபார்க்கவும்.`
      }));
    } else if (exp.monthlyBudget > 0 && exp.remainingBudget > exp.monthlyBudget * 0.15) {
      nextMonthSuggestions.push(txText(L, {
        en: `Move ${m(exp.remainingBudget)} surplus toward savings or next month's goal fund.`,
        tanglish: `Meedhi ${m(exp.remainingBudget)}-a savings illa goal fund-ku mathalam.`,
        ta: `மீதமுள்ள ${m(exp.remainingBudget)}-ஐ சேமிப்பு அல்லது இலக்கு நிதிக்கு மாற்றலாம்.`
      }));
    }
    if (hab.weakest && hab.weakest.rate < 65) {
      nextMonthSuggestions.push(txText(L, {
        en: `Carry "${hab.weakest.name}" into next month with a smaller daily target so it sticks.`,
        tanglish: `"${hab.weakest.name}" habit-a next month chinna target-oda carry pannunga.`,
        ta: `"${hab.weakest.name}" பழக்கத்தை அடுத்த மாதத்திற்கு எளிய இலக்குடன் கொண்டு செல்லுங்கள்.`
      }));
    }
    if (tj.behindGoals.length > 0) {
      nextMonthSuggestions.push(txText(L, {
        en: `Break "${tj.behindGoals[0].title}" into 3 weekly milestones next month.`,
        tanglish: `"${tj.behindGoals[0].title}" goal-a 3 weekly milestones-aa pirichu podunga.`,
        ta: `"${tj.behindGoals[0].title}" இலக்கை 3 வாராந்திர மைல்கற்களாகப் பிரித்திடுங்கள்.`
      }));
    }
    nextMonthSuggestions.push(txText(L, {
      en: 'Use "Copy previous month habits" on Day 1 to preserve your momentum instantly.',
      tanglish: 'Day 1-la "Copy previous month habits" use panni momentum continue pannunga.',
      ta: 'தொடர்ச்சியைக் காக்க முதல் நாளில் பழைய பழக்கங்களை நகலெடுக்கவும்.'
    }));

    return {
      monthLabel: snap.monthLabel,
      profileName: snap.profileName,
      generatedAt: new Date().toISOString().slice(0, 10),
      syncScore: coach.syncScore,
      statusLabel: coach.statusLabel,
      financial: {
        income: exp.totalIncome,
        expense: exp.totalExpense,
        net: exp.net,
        budget: exp.monthlyBudget,
        remaining: exp.remainingBudget,
        utilization: exp.budgetUtilization,
        projected: exp.projectedSpend,
        topCategory: exp.topCategory,
        categories: exp.categories.slice(0, 6)
      },
      habits: {
        total: hab.totalHabits,
        checks: hab.totalChecks,
        consistency: hab.consistency,
        bestStreak: hab.bestStreakOverall,
        strongest: hab.strongest,
        weakest: hab.weakest,
        missedCount: hab.missedHabits.length
      },
      goals: {
        total: tj.goalsTotal,
        completed: tj.completedGoals,
        avgProgress: tj.avgGoalProgress,
        items: tj.goalDetails
      },
      tasks: {
        total: tj.tasksTotal,
        done: tj.tasksDone,
        pending: tj.tasksPending,
        rate: tj.taskRate
      },
      journal: {
        days: tj.journalDays,
        avgEnergy: tj.avgEnergy,
        dominantMood: tj.dominantMood,
        totalWins: tj.totalWins
      },
      highlights,
      nextMonthSuggestions
    };
  }

  // ============================================================
  // D. Ask SAMORA — Local Rule-Based Q&A
  // ============================================================
  function getSuggestedQuestions(lang) {
    const L = pickLang(lang);
    if (L === 'ta') {
      return [
        'இந்த மாத மொத்த செலவு என்ன?',
        'எந்த பிரிவில் அதிக செலவு?',
        'எவ்வளவு பட்ஜெட் மீதி உள்ளது?',
        'என் பழக்கங்களின் நிலை என்ன?',
        'மீதமுள்ள இலக்குகள் & பணிகள்?',
        '7 நாள் திட்டம் கொடு'
      ];
    }
    if (L === 'en') {
      return [
        'How much did I spend this month?',
        'Which category is my top spend?',
        'How much budget is left?',
        'How are my habits and streaks?',
        'What goals and tasks are pending?',
        'Give me a 7-day plan'
      ];
    }
    return [
      'Indha maasam total selavu evlo?',
      'Endha category-la adhigam selavu?',
      'Budget evlo meedhi irukku?',
      'En habits & streaks epdi irukku?',
      'Pending goals & tasks enna?',
      '7-day plan kudu'
    ];
  }

  function askSamora(question, rawSnapshot) {
    const snap = normalizeSnapshot(rawSnapshot);
    const L = snap.lang;
    const m = (v) => fmtMoney(v, snap.currencySymbol, snap.locale);
    const q = String(question || '').trim().toLowerCase();
    const exp = analyzeExpenses(rawSnapshot);
    const hab = analyzeHabits(rawSnapshot);
    const coach = analyzeCoach(rawSnapshot);
    const tj = analyzeTasksAndJournal(snap);
    const chips = getSuggestedQuestions(L);

    if (!q) {
      return {
        topic: 'help',
        answer: txText(L, {
          en: 'Ask me about your expenses, budget, habits, streaks, goals, calendar tasks, mood, or ask for a 7-day plan!',
          tanglish: 'Expenses, budget, habits, streaks, goals, tasks, mood, illa 7-day plan pathi edhu venalum kelu!',
          ta: 'செலவுகள், பட்ஜெட், பழக்கங்கள், இலக்குகள், பணிகள் அல்லது 7 நாள் திட்டம் பற்றி எதையும் கேளுங்கள்!'
        }),
        chips
      };
    }

    // Identity / Creator
    if (/who are you|about samora|creator|created|who made|sammy|nee yaar|yaar create|உருவாக்கியது|யார்/.test(q)) {
      return {
        topic: 'about',
        answer: txText(L, {
          en: 'I am SAMORA — Your Life. In Sync. Created by Sammy. I analyze your local tracker data privately right inside your browser using deterministic rules (zero external AI APIs, zero data leaves your device).',
          tanglish: 'Naan SAMORA — Your Life. In Sync. Created by Sammy! Un local tracker data-va browser-laye private-aa rule-based JS moolama analyse pandren (external API illa, data engayum pogadhu).',
          ta: 'நான் SAMORA — Your Life. In Sync. Created by Sammy. உங்கள் உள்ளூர் தரவை வெளிப்புற API இன்றி உங்கள் உலாவியிலேயே பாதுகாப்பாக ஆய்வு செய்கிறேன்.'
        }),
        chips
      };
    }

    // Specific expense category match
    const catAliases = [
      { key: 'Housing', words: ['housing', 'rent', 'house', 'veedu', 'vaadagai', 'வாடகை', 'வீடு'] },
      { key: 'Groceries', words: ['groceries', 'grocery', 'maligai', 'veggies', 'மளிகை'] },
      { key: 'Dining', words: ['dining', 'food', 'eat', 'restaurant', 'tea', 'coffee', 'saapadu', 'உணவு', 'ஹோட்டல்'] },
      { key: 'Transport', words: ['transport', 'travel', 'fuel', 'petrol', 'auto', 'cab', 'bus', 'பயணம்', 'பெட்ரோல்'] },
      { key: 'Utilities', words: ['utilities', 'utility', 'bill', 'eb', 'electricity', 'water', 'internet', 'wifi', 'மின்சாரம்', 'பில்'] },
      { key: 'Health', words: ['health', 'medical', 'medicine', 'doctor', 'gym', 'மருத்துவம்'] },
      { key: 'Subscriptions', words: ['subscriptions', 'subscription', 'netflix', 'spotify', 'ott', 'சந்தா'] },
      { key: 'Other', words: ['other', 'misc', 'matravai', 'மற்றவை'] }
    ];
    for (let i = 0; i < catAliases.length; i += 1) {
      const ca = catAliases[i];
      if (ca.words.some((w) => q.includes(w))) {
        const found = exp.categories.find((c) => c.name === ca.key);
        const label = snap.catLabel(ca.key);
        if (!found) {
          return {
            topic: 'category',
            answer: txText(L, {
              en: `You have ${m(0)} logged under ${label} in ${snap.monthLabel}.`,
              tanglish: `${snap.monthLabel}-la ${label} category-la ${m(0)} dhaan irukku.`,
              ta: `${snap.monthLabel}-இல் ${label} பிரிவில் ${m(0)} மட்டுமே பதிவு செய்யப்பட்டுள்ளது.`
            }),
            chips
          };
        }
        return {
          topic: 'category',
          answer: txText(L, {
            en: `${label} spend in ${snap.monthLabel}: ${m(found.amount)} (${found.share}% of total spend)${found.cap > 0 ? `. Budget cap: ${m(found.cap)} (${found.capPct}% used, ${found.remaining >= 0 ? `${m(found.remaining)} left` : `${m(-found.remaining)} over`}).` : '.'}`,
            tanglish: `${snap.monthLabel}-la ${label} selavu: ${m(found.amount)} (total-la ${found.share}%)${found.cap > 0 ? `. Cap ${m(found.cap)}-la ${found.capPct}% use aagiduchu (${found.remaining >= 0 ? `${m(found.remaining)} meedhi` : `${m(-found.remaining)} adhigam`}).` : '.'}`,
            ta: `${snap.monthLabel}-இல் ${label} செலவு: ${m(found.amount)} (மொத்தத்தில் ${found.share}%)${found.cap > 0 ? `. வரம்பு ${m(found.cap)}-இல் ${found.capPct}% (${found.remaining >= 0 ? `${m(found.remaining)} மீதி` : `${m(-found.remaining)} அதிகம்`}).` : '.'}`
          }),
          chips
        };
      }
    }

    // 7-day plan / coach
    if (/7[- ]?day|plan|coach|tip|improve|suggest|திட்டம்|ஆலோசனை|வழிகாட்டி/.test(q)) {
      const steps = coach.sevenDayPlan.slice(0, 7).map((p) => `D${p.day} (${p.focus}): ${p.action}`).join('\n');
      return {
        topic: 'plan',
        answer: txText(L, {
          en: `Your SAMORA Sync Score is ${coach.syncScore}/100 (${coach.statusLabel}). Here is your tailored 7-day plan:\n${steps}`,
          tanglish: `Un SAMORA Sync Score ${coach.syncScore}/100 (${coach.statusLabel}). Unakku tailored 7-day plan:\n${steps}`,
          ta: `உங்கள் SAMORA மதிப்பெண் ${coach.syncScore}/100 (${coach.statusLabel}). உங்கள் 7 நாள் திட்டம்:\n${steps}`
        }),
        chips
      };
    }

    // Top spending category
    if (/top|highest|most|biggest|adhigam|max|அதிக/.test(q) && /spend|exp|cat|selavu|money|cost|செலவு|பிரிவு/.test(q)) {
      if (!exp.topCategory) {
        return {
          topic: 'top-expense',
          answer: txText(L, { en: 'No expenses logged this month yet.', tanglish: 'Indha maasam innum expenses podala.', ta: 'இந்த மாதம் இன்னும் செலவுகள் சேர்க்கப்படவில்லை.' }),
          chips
        };
      }
      const nextTwo = exp.categories.slice(1, 3).map((c) => `${c.label} (${m(c.amount)})`).join(', ');
      return {
        topic: 'top-expense',
        answer: txText(L, {
          en: `Your top category is ${exp.topCategory.label} at ${m(exp.topCategory.amount)} (${exp.topCategory.share}% of total).${nextTwo ? ` Next: ${nextTwo}.` : ''}${exp.highestTx ? ` Largest single entry: ${exp.highestTx.description} (${m(exp.highestTx.amount)}).` : ''}`,
          tanglish: `Adhigam selavu: ${exp.topCategory.label} — ${m(exp.topCategory.amount)} (${exp.topCategory.share}%).${nextTwo ? ` Aduthu: ${nextTwo}.` : ''}${exp.highestTx ? ` Periya entry: ${exp.highestTx.description} (${m(exp.highestTx.amount)}).` : ''}`,
          ta: `அதிக செலவுப் பிரிவு: ${exp.topCategory.label} — ${m(exp.topCategory.amount)} (${exp.topCategory.share}%).${nextTwo ? ` அடுத்து: ${nextTwo}.` : ''}`
        }),
        chips
      };
    }

    // Budget remaining / projection
    if (/budget|left|remain|meedhi|project|forecast|மீதி|பட்ஜெட்|கணிப்பு/.test(q)) {
      if (exp.monthlyBudget <= 0) {
        return {
          topic: 'budget',
          answer: txText(L, {
            en: `No monthly budget is set yet. Total spent so far is ${m(exp.totalExpense)} (${m(exp.dailyAverage)}/day). Set a budget in Settings to unlock projections.`,
            tanglish: `Innum monthly budget set pannala. Ippo varai ${m(exp.totalExpense)} selavu (${m(exp.dailyAverage)}/naal). Settings-la budget podunga.`,
            ta: `மாதாந்திர பட்ஜெட் இன்னும் அமைக்கப்படவில்லை. இதுவரை செலவு ${m(exp.totalExpense)} (${m(exp.dailyAverage)}/நாள்).`
          }),
          chips
        };
      }
      return {
        topic: 'budget',
        answer: txText(L, {
          en: `Budget: ${m(exp.monthlyBudget)} · Spent: ${m(exp.totalExpense)} (${exp.budgetUtilization}%) · ${exp.remainingBudget >= 0 ? `Remaining: ${m(exp.remainingBudget)}` : `Over by: ${m(-exp.remainingBudget)}`}. Projected month-end: ${m(exp.projectedSpend)} (${exp.projectionFormula}).${exp.daysLeft > 0 ? ` Safe daily limit: ${m(exp.safeDailyRemaining)}.` : ''}`,
          tanglish: `Budget: ${m(exp.monthlyBudget)} · Selavu: ${m(exp.totalExpense)} (${exp.budgetUtilization}%) · ${exp.remainingBudget >= 0 ? `Meedhi: ${m(exp.remainingBudget)}` : `Adhigam: ${m(-exp.remainingBudget)}`}. Month-end estimate: ${m(exp.projectedSpend)} (${exp.projectionFormula}).${exp.daysLeft > 0 ? ` Safe daily limit: ${m(exp.safeDailyRemaining)}.` : ''}`,
          ta: `பட்ஜெட்: ${m(exp.monthlyBudget)} · செலவு: ${m(exp.totalExpense)} (${exp.budgetUtilization}%) · ${exp.remainingBudget >= 0 ? `மீதி: ${m(exp.remainingBudget)}` : `அதிகம்: ${m(-exp.remainingBudget)}`}. மாத இறுதி கணிப்பு: ${m(exp.projectedSpend)} (${exp.projectionFormula}).`
        }),
        chips
      };
    }

    // Income / Savings / Cash Flow
    if (/income|salary|earn|saving|net|cash|varavu|சேமிப்பு|வருமானம்|வரவு/.test(q)) {
      return {
        topic: 'income',
        answer: txText(L, {
          en: `Income: ${m(exp.totalIncome)} · Expenses: ${m(exp.totalExpense)} · Net cash flow: ${m(exp.net)}${exp.savingsRate !== null ? ` (${exp.savingsRate}% savings rate).` : '.'}`,
          tanglish: `Varavu: ${m(exp.totalIncome)} · Selavu: ${m(exp.totalExpense)} · Net balance: ${m(exp.net)}${exp.savingsRate !== null ? ` (savings rate ${exp.savingsRate}%).` : '.'}`,
          ta: `வரவு: ${m(exp.totalIncome)} · செலவு: ${m(exp.totalExpense)} · நிகர இருப்பு: ${m(exp.net)}${exp.savingsRate !== null ? ` (சேமிப்பு விகிதம் ${exp.savingsRate}%).` : '.'}`
        }),
        chips
      };
    }

    // Expenses / Spending total
    if (/spend|spent|expense|selavu|evlo|money|cost|today spend|selav|செலவு|மொத்த/.test(q)) {
      return {
        topic: 'expense',
        answer: txText(L, {
          en: `In ${snap.monthLabel}: ${m(exp.totalExpense)} total (${exp.expenseCount} entries), ${m(exp.dailyAverage)}/day avg, ${m(exp.last7)} last 7 days, ${m(exp.todaySpend)} today.${exp.topCategory ? ` Top category: ${exp.topCategory.label} (${m(exp.topCategory.amount)}).` : ''}`,
          tanglish: `${snap.monthLabel}-la total selavu: ${m(exp.totalExpense)} (${exp.expenseCount} entries). Daily avg: ${m(exp.dailyAverage)}, Last 7 days: ${m(exp.last7)}, Innaiku: ${m(exp.todaySpend)}.${exp.topCategory ? ` Adhigam: ${exp.topCategory.label} (${m(exp.topCategory.amount)}).` : ''}`,
          ta: `${snap.monthLabel} மொத்த செலவு: ${m(exp.totalExpense)} (${exp.expenseCount} பதிவுகள்). தினசரி சராசரி: ${m(exp.dailyAverage)}, கடந்த 7 நாட்கள்: ${m(exp.last7)}, இன்று: ${m(exp.todaySpend)}.`
        }),
        chips
      };
    }

    // Habits & Streaks
    if (/habit|streak|missed|consist|routine|பழக்கம்|பழக்கங்கள்|தொடர்|தவற/.test(q)) {
      if (hab.totalHabits === 0) {
        return {
          topic: 'habits',
          answer: txText(L, { en: 'No habits tracked this month yet. Add 2–3 daily habits to see streaks and consistency insights.', tanglish: 'Innum habits add pannala. 2–3 daily habits add pannina streaks & insights kaattum.', ta: 'இந்த மாதம் பழக்கங்கள் எதுவும் சேர்க்கப்படவில்லை.' }),
          chips
        };
      }
      const missedNames = hab.missedHabits.slice(0, 3).map((x) => x.name).join(', ');
      return {
        topic: 'habits',
        answer: txText(L, {
          en: `Habit consistency: ${hab.consistency}% (${hab.totalChecks} check-ins across ${hab.totalHabits} habits). Best streak: ${hab.bestStreakOverall} days.${hab.strongest ? ` Strongest: "${hab.strongest.name}" (${hab.strongest.rate}%).` : ''}${missedNames ? ` Needs attention: ${missedNames}.` : ' No habits lagging right now!'}`,
          tanglish: `Habit consistency: ${hab.consistency}% (${hab.totalHabits} habits, ${hab.totalChecks} check-ins). Best streak: ${hab.bestStreakOverall} naal.${hab.strongest ? ` Best: "${hab.strongest.name}" (${hab.strongest.rate}%).` : ''}${missedNames ? ` Focus venum: ${missedNames}.` : ' Ellaa habits-um semma!'}`,
          ta: `பழக்கத் தொடர்ச்சி: ${hab.consistency}% (${hab.totalHabits} பழக்கங்கள், ${hab.totalChecks} பதிவுகள்). சிறந்த தொடர்: ${hab.bestStreakOverall} நாட்கள்.${hab.strongest ? ` சிறந்தது: "${hab.strongest.name}" (${hab.strongest.rate}%).` : ''}${missedNames ? ` கவனம் தேவை: ${missedNames}.` : ''}`
        }),
        chips
      };
    }

    // Goals & Tasks
    if (/goal|task|todo|pending|calendar|milestone|இலக்கு|பணி|காலண்டர்|மீதம்/.test(q)) {
      const pendingGoalNames = tj.behindGoals.slice(0, 2).map((g) => `${g.title} (${g.progress}%)`).join(', ');
      const pendingTaskNames = tj.highPending.slice(0, 2).map((x) => x.text).join(', ');
      return {
        topic: 'goals-tasks',
        answer: txText(L, {
          en: `Goals: ${tj.completedGoals}/${tj.goalsTotal} completed (${tj.avgGoalProgress}% avg).${pendingGoalNames ? ` Behind: ${pendingGoalNames}.` : ''}\nTasks: ${tj.tasksDone}/${tj.tasksTotal} done (${tj.taskRate}%).${pendingTaskNames ? ` High-priority pending: ${pendingTaskNames}.` : ''}`,
          tanglish: `Goals: ${tj.completedGoals}/${tj.goalsTotal} mudichadhu (${tj.avgGoalProgress}% avg).${pendingGoalNames ? ` Push venum: ${pendingGoalNames}.` : ''}\nTasks: ${tj.tasksDone}/${tj.tasksTotal} done (${tj.taskRate}%).${pendingTaskNames ? ` High-priority pending: ${pendingTaskNames}.` : ''}`,
          ta: `இலக்குகள்: ${tj.completedGoals}/${tj.goalsTotal} முடிந்தன (${tj.avgGoalProgress}% சராசரி).${pendingGoalNames ? ` பின்தங்கியவை: ${pendingGoalNames}.` : ''}\nபணிகள்: ${tj.tasksDone}/${tj.tasksTotal} முடிந்தன (${tj.taskRate}%).${pendingTaskNames ? ` முக்கிய மீதப்பணிகள்: ${pendingTaskNames}.` : ''}`
        }),
        chips
      };
    }

    // Mood / Journal
    if (/mood|energy|journal|diary|daily|win|மனநிலை|ஆற்றல்|குறிப்பேடு/.test(q)) {
      if (tj.journalDays === 0) {
        return {
          topic: 'journal',
          answer: txText(L, { en: 'No journal entries yet this month. Write a quick daily note in the Daily tab!', tanglish: 'Indha maasam innum journal ezhudhala. Daily tab-la oru chinna note podunga!', ta: 'இந்த மாதம் இன்னும் குறிப்பேடு பதிவு இல்லை.' }),
          chips
        };
      }
      return {
        topic: 'journal',
        answer: txText(L, {
          en: `Journaled ${tj.journalDays} days this month · Avg energy: ${tj.avgEnergy || '-'}/5 · Dominant mood: ${tj.dominantMood || '-'} · Total wins logged: ${tj.totalWins}.${tj.latestPriority ? ` Latest tomorrow priority: "${tj.latestPriority}".` : ''}`,
          tanglish: `${tj.journalDays} naal journal ezhudhirukkeenga · Avg energy: ${tj.avgEnergy || '-'}/5 · Main mood: ${tj.dominantMood || '-'} · Wins: ${tj.totalWins}.${tj.latestPriority ? ` Last priority: "${tj.latestPriority}".` : ''}`,
          ta: `${tj.journalDays} நாட்கள் குறிப்பேடு · சராசரி ஆற்றல்: ${tj.avgEnergy || '-'}/5 · முக்கிய மனநிலை: ${tj.dominantMood || '-'} · வெற்றிகள்: ${tj.totalWins}.`
        }),
        chips
      };
    }

    // Default / Monthly summary fallback
    return {
      topic: 'summary',
      answer: txText(L, {
        en: `Here is your ${snap.monthLabel} snapshot (Sync Score ${coach.syncScore}/100):\n• Spending: ${m(exp.totalExpense)}${exp.monthlyBudget > 0 ? ` / ${m(exp.monthlyBudget)} (${exp.budgetUtilization}%)` : ''}\n• Habits: ${hab.consistency}% consistency (${hab.bestStreakOverall}d best streak)\n• Goals: ${tj.completedGoals}/${tj.goalsTotal} done (${tj.avgGoalProgress}% avg)\n• Tasks: ${tj.tasksDone}/${tj.tasksTotal} done\nTry asking about a specific category, streaks, or a 7-day plan!`,
        tanglish: `${snap.monthLabel} snapshot (Sync Score ${coach.syncScore}/100):\n• Selavu: ${m(exp.totalExpense)}${exp.monthlyBudget > 0 ? ` / ${m(exp.monthlyBudget)} (${exp.budgetUtilization}%)` : ''}\n• Habits: ${hab.consistency}% (${hab.bestStreakOverall}d best streak)\n• Goals: ${tj.completedGoals}/${tj.goalsTotal} (${tj.avgGoalProgress}% avg)\n• Tasks: ${tj.tasksDone}/${tj.tasksTotal} done\nSpecific category, streaks, illa 7-day plan pathi kelunga!`,
        ta: `${snap.monthLabel} சுருக்கம் (மதிப்பெண் ${coach.syncScore}/100):\n• செலவு: ${m(exp.totalExpense)}${exp.monthlyBudget > 0 ? ` / ${m(exp.monthlyBudget)} (${exp.budgetUtilization}%)` : ''}\n• பழக்கங்கள்: ${hab.consistency}% (${hab.bestStreakOverall} நாட்கள் தொடர்)\n• இலக்குகள்: ${tj.completedGoals}/${tj.goalsTotal} (${tj.avgGoalProgress}%)\n• பணிகள்: ${tj.tasksDone}/${tj.tasksTotal}`
      }),
      chips
    };
  }

  // ============================================================
  // Smart Merge Sync (Pure, Immutable, Zero-Loss Backup Merge)
  // ============================================================
  function normKey(str) {
    return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function txSig(tx) {
    return [
      tx && tx.type === 'income' ? 'income' : 'expense',
      String((tx && tx.date) || '').trim(),
      String(Number((tx && tx.amount) || 0)),
      normKey(tx && tx.category),
      normKey(tx && tx.description)
    ].join('|');
  }

  function smartMergeStates(localState, incomingState) {
    const merged = clone(localState || { version: 1, settings: {}, months: {} });
    const incoming = clone(incomingState || {});
    if (!merged.settings || typeof merged.settings !== 'object') merged.settings = {};
    if (!merged.months || typeof merged.months !== 'object') merged.months = {};
    if (!incoming.months || typeof incoming.months !== 'object') {
      throw new Error('Invalid backup structure: missing months');
    }

    const summary = {
      monthsTouched: 0,
      habitsAdded: 0,
      habitChecksAdded: 0,
      txAdded: 0,
      goalsAdded: 0,
      goalsUpdated: 0,
      journalAdded: 0,
      journalMerged: 0,
      tasksAdded: 0,
      tasksUpdated: 0,
      duplicatesSkipped: 0
    };

    // Merge missing settings conservatively (preserve local user prefs)
    const incSet = incoming.settings && typeof incoming.settings === 'object' ? incoming.settings : {};
    if (!merged.settings.currency && incSet.currency) merged.settings.currency = incSet.currency;
    if (!merged.settings.language && incSet.language) merged.settings.language = incSet.language;
    if (!merged.settings.theme && incSet.theme) merged.settings.theme = incSet.theme;
    if (!(Number(merged.settings.monthlyBudget) > 0) && Number(incSet.monthlyBudget) > 0) {
      merged.settings.monthlyBudget = Number(incSet.monthlyBudget);
    }
    if (!merged.settings.categoryBudgets || typeof merged.settings.categoryBudgets !== 'object') {
      merged.settings.categoryBudgets = {};
    }
    if (incSet.categoryBudgets && typeof incSet.categoryBudgets === 'object') {
      Object.keys(incSet.categoryBudgets).forEach((cat) => {
        if (!(Number(merged.settings.categoryBudgets[cat]) > 0) && Number(incSet.categoryBudgets[cat]) > 0) {
          merged.settings.categoryBudgets[cat] = Number(incSet.categoryBudgets[cat]);
        }
      });
    }

    Object.keys(incoming.months).forEach((monthKey) => {
      const incM = incoming.months[monthKey];
      if (!incM || typeof incM !== 'object') return;
      if (!merged.months[monthKey] || typeof merged.months[monthKey] !== 'object') {
        merged.months[monthKey] = { habits: [], transactions: [], goals: [], dailyUpdates: {}, dailyTasks: {} };
      }
      const locM = merged.months[monthKey];
      if (!Array.isArray(locM.habits)) locM.habits = [];
      if (!Array.isArray(locM.transactions)) locM.transactions = [];
      if (!Array.isArray(locM.goals)) locM.goals = [];
      if (!locM.dailyUpdates || typeof locM.dailyUpdates !== 'object') locM.dailyUpdates = {};
      if (!locM.dailyTasks || typeof locM.dailyTasks !== 'object') locM.dailyTasks = {};

      let monthChanged = false;

      // 1. Habits (match by id or normalized name; OR-merge daily check-ins)
      (Array.isArray(incM.habits) ? incM.habits : []).forEach((ih) => {
        if (!ih || typeof ih !== 'object' || !ih.name) return;
        const ihName = normKey(ih.name);
        const match = locM.habits.find((lh) => (ih.id && lh.id === ih.id) || normKey(lh.name) === ihName);
        if (match) {
          if (!match.days || typeof match.days !== 'object') match.days = {};
          const incDays = ih.days && typeof ih.days === 'object' ? ih.days : {};
          let addedCheck = false;
          Object.keys(incDays).forEach((d) => {
            if (incDays[d] && !match.days[d]) {
              match.days[d] = true;
              summary.habitChecksAdded += 1;
              addedCheck = true;
              monthChanged = true;
            }
          });
          if (!addedCheck) summary.duplicatesSkipped += 1;
        } else {
          locM.habits.push(clone(ih));
          summary.habitsAdded += 1;
          monthChanged = true;
        }
      });

      // 2. Transactions (dedup by id OR exact composite signature)
      const existingIds = new Set(locM.transactions.map((t) => t && t.id).filter(Boolean));
      const existingSigs = new Set(locM.transactions.map(txSig));
      (Array.isArray(incM.transactions) ? incM.transactions : []).forEach((itx) => {
        if (!itx || typeof itx !== 'object') return;
        const sig = txSig(itx);
        if ((itx.id && existingIds.has(itx.id)) || existingSigs.has(sig)) {
          summary.duplicatesSkipped += 1;
          return;
        }
        locM.transactions.push(clone(itx));
        if (itx.id) existingIds.add(itx.id);
        existingSigs.add(sig);
        summary.txAdded += 1;
        monthChanged = true;
      });

      // 3. Goals (match by id or normalized title; higher progress + union milestones)
      (Array.isArray(incM.goals) ? incM.goals : []).forEach((ig) => {
        if (!ig || typeof ig !== 'object' || !ig.title) return;
        const igTitle = normKey(ig.title);
        const match = locM.goals.find((lg) => (ig.id && lg.id === ig.id) || normKey(lg.title) === igTitle);
        if (match) {
          let changed = false;
          const incProg = clamp(Number(ig.progress) || 0, 0, 100);
          const locProg = clamp(Number(match.progress) || 0, 0, 100);
          if (incProg > locProg) {
            match.progress = incProg;
            changed = true;
          }
          if (Array.isArray(ig.milestones) && ig.milestones.length > 0) {
            if (!Array.isArray(match.milestones)) match.milestones = [];
            ig.milestones.forEach((im) => {
              if (!im || typeof im !== 'object' || !im.text) return;
              const imTxt = normKey(im.text);
              const lm = match.milestones.find((m) => (im.id && m.id === im.id) || normKey(m.text) === imTxt);
              if (lm) {
                if (im.done && !lm.done) {
                  lm.done = true;
                  changed = true;
                }
              } else {
                match.milestones.push(clone(im));
                changed = true;
              }
            });
          }
          if (changed) {
            summary.goalsUpdated += 1;
            monthChanged = true;
          } else {
            summary.duplicatesSkipped += 1;
          }
        } else {
          locM.goals.push(clone(ig));
          summary.goalsAdded += 1;
          monthChanged = true;
        }
      });

      // 4. Daily Updates (Journal: newer updatedAt / longer notes wins; union wins[])
      const incUpd = incM.dailyUpdates && typeof incM.dailyUpdates === 'object' ? incM.dailyUpdates : {};
      Object.keys(incUpd).forEach((dayKey) => {
        const iu = incUpd[dayKey];
        if (!iu || typeof iu !== 'object') return;
        const lu = locM.dailyUpdates[dayKey];
        if (!lu) {
          locM.dailyUpdates[dayKey] = clone(iu);
          summary.journalAdded += 1;
          monthChanged = true;
          return;
        }
        let changed = false;
        const incWins = Array.isArray(iu.wins) ? iu.wins : [];
        const locWins = Array.isArray(lu.wins) ? lu.wins : [];
        const winSet = new Set(locWins.map(normKey));
        incWins.forEach((w) => {
          const wk = normKey(w);
          if (wk && !winSet.has(wk)) {
            locWins.push(w);
            winSet.add(wk);
            changed = true;
          }
        });
        lu.wins = locWins;

        const incTs = String(iu.updatedAt || '');
        const locTs = String(lu.updatedAt || '');
        const incLen = String(iu.notes || '').length + String(iu.headline || '').length;
        const locLen = String(lu.notes || '').length + String(lu.headline || '').length;
        if (incTs > locTs || (incTs === locTs && incLen > locLen)) {
          if (iu.mood) lu.mood = iu.mood;
          if (iu.energy) lu.energy = iu.energy;
          if (iu.headline) lu.headline = iu.headline;
          if (iu.notes) lu.notes = iu.notes;
          if (iu.tomorrow) lu.tomorrow = iu.tomorrow;
          if (iu.updatedAt) lu.updatedAt = iu.updatedAt;
          changed = true;
        } else {
          if (!lu.headline && iu.headline) { lu.headline = iu.headline; changed = true; }
          if (!lu.notes && iu.notes) { lu.notes = iu.notes; changed = true; }
          if (!lu.tomorrow && iu.tomorrow) { lu.tomorrow = iu.tomorrow; changed = true; }
        }
        if (changed) {
          summary.journalMerged += 1;
          monthChanged = true;
        } else {
          summary.duplicatesSkipped += 1;
        }
      });

      // 5. Daily Tasks (match by id or normalized text; OR-merge done)
      const incTasks = incM.dailyTasks && typeof incM.dailyTasks === 'object' ? incM.dailyTasks : {};
      Object.keys(incTasks).forEach((dayKey) => {
        const list = Array.isArray(incTasks[dayKey]) ? incTasks[dayKey] : [];
        if (!Array.isArray(locM.dailyTasks[dayKey])) locM.dailyTasks[dayKey] = [];
        const locList = locM.dailyTasks[dayKey];
        list.forEach((itk) => {
          if (!itk || typeof itk !== 'object' || !itk.text) return;
          const tKey = normKey(itk.text);
          const match = locList.find((ltk) => (itk.id && ltk.id === itk.id) || normKey(ltk.text) === tKey);
          if (match) {
            let changed = false;
            if (itk.done && !match.done) { match.done = true; changed = true; }
            if (!match.time && itk.time) { match.time = itk.time; changed = true; }
            if (changed) {
              summary.tasksUpdated += 1;
              monthChanged = true;
            } else {
              summary.duplicatesSkipped += 1;
            }
          } else {
            locList.push(clone(itk));
            summary.tasksAdded += 1;
            monthChanged = true;
          }
        });
      });

      if (monthChanged) summary.monthsTouched += 1;
    });

    return { merged, summary };
  }

  return {
    version: '1.1.0',
    engine: 'local-rule-driven',
    analyzeExpenses,
    analyzeHabits,
    analyzeCoach,
    buildMonthlyReport,
    askSamora,
    getSuggestedQuestions,
    smartMergeStates
  };
});
