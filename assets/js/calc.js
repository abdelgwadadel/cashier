/* calc.js — حسابات المالك (تكلفة الطبق، الربح، نقطة التعادل، الدرج)
   كل الأرقام هنا محسوبة من بيانات المطعم نفسها، ومفيش أي تقدير مخفي:
   - الخام: سومة المكونات للصنف × الكمية المباعة (items[].cost)
   - الهالك التحضيري: نسبة % من الخام (settings.costs.wastePct)
   - التكاليف الثابتة اليومية: عمالة + غاز وكهربا + مصاريف تانية (settings.costs.*)
     وبتتوزع على الأطباق المباعة بنسبة الكمية (كل طبق بياخد نصيبه بعدد الوحدات)
   - الهالك المسجل (تالف/منتهي/ضياع) بيتخصم بقيمته من الربح مرة واحدة
*/
(function (global) {
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  function costs(settings) {
    var c = (settings && settings.costs) || {};
    return {
      wastePct: Math.max(0, num(c.wastePct)),
      laborDaily: Math.max(0, num(c.laborDaily)),
      utilitiesDaily: Math.max(0, num(c.utilitiesDaily)),
      otherDaily: Math.max(0, num(c.otherDaily))
    };
  }

  function dailyOverhead(settings) {
    var c = costs(settings);
    return c.laborDaily + c.utilitiesDaily + c.otherDaily;
  }

  function itemById(db, id) {
    var list = (db && db.items) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* نسبة المساهمة من المنيو نفسه (بتتستخدم في نقطة التعادل لما مفيش مبيعات كفاية) */
  function menuCmRatio(db, wastePct) {
    var list = (db && db.items) || [];
    var sum = 0, n = 0;
    list.forEach(function (it) {
      var price = num(it.price), cost = num(it.cost);
      if (price <= 0 || cost <= 0) return;
      var r = (price - cost * (1 + num(wastePct) / 100)) / price;
      if (r > 0) { sum += r; n++; }
    });
    return n ? sum / n : 0;
  }

  /* قيمة الهالك المسجل في فترة */
  function wasteTotal(db, from, to) {
    return ((db && db.waste) || []).reduce(function (s, w) {
      var at = num(w.at);
      if (at < from || at > to) return s;
      return s + num(w.cost);
    }, 0);
  }

  /* ملخص يوم كامل */
  function day(db, from, to) {
    var settings = (db && db.settings) || {};
    var c = costs(settings);
    var closed = ((db && db.orders) || []).filter(function (o) {
      return o.status === 'closed' && num(o.closedAt) >= from && num(o.closedAt) <= to;
    });

    var revenue = 0, totalQty = 0;
    var per = {}; // name -> {qty, revenue, ingredient, missing}
    closed.forEach(function (o) {
      revenue += num(o.total);
      (o.items || []).forEach(function (l) {
        var it = itemById(db, l.id);
        var qty = num(l.qty);
        var lineRevenue = num(l.price) * qty;
        var unitCost = it ? num(it.cost) : 0;
        var key = l.name || (it ? it.name : 'صنف');
        if (!per[key]) per[key] = { name: key, qty: 0, revenue: 0, ingredient: 0, missingCost: false };
        per[key].qty += qty;
        per[key].revenue += lineRevenue;
        per[key].ingredient += unitCost * qty;
        if (!it || !it.cost) per[key].missingCost = true;
        totalQty += qty;
      });
    });

    var overhead = dailyOverhead(settings);
    var overheadPerUnit = totalQty > 0 ? overhead / totalQty : 0;

    var dishes = Object.keys(per).map(function (k) {
      var d = per[k];
      var waste = d.ingredient * c.wastePct / 100;
      var share = overheadPerUnit * d.qty;
      var trueCost = d.ingredient + waste + share;
      var profit = d.revenue - trueCost;
      return {
        name: d.name, qty: d.qty, revenue: d.revenue,
        ingredient: d.ingredient, waste: waste, overhead: share,
        trueCost: trueCost, profit: profit,
        marginPct: d.revenue > 0 ? (profit / d.revenue * 100) : 0,
        unitCost: d.qty > 0 ? trueCost / d.qty : 0,
        unitPrice: d.qty > 0 ? d.revenue / d.qty : 0,
        missingCost: d.missingCost
      };
    }).sort(function (a, b) { return b.profit - a.profit; });

    var ingredient = dishes.reduce(function (s, d) { return s + d.ingredient; }, 0);
    var prepWaste = dishes.reduce(function (s, d) { return s + d.waste; }, 0);
    var loggedWaste = wasteTotal(db, from, to);

    var netProfit = revenue - ingredient - prepWaste - overhead - loggedWaste;
    var contribution = revenue - ingredient - prepWaste;
    var cmRatio = revenue > 0 ? contribution / revenue : 0;
    var menuRatio = menuCmRatio(db, c.wastePct);
    var ratio = cmRatio > 0 ? cmRatio : menuRatio;
    var breakEven = ratio > 0 ? overhead / ratio : 0;
    var basis = cmRatio > 0 ? 'actual' : (menuRatio > 0 ? 'menu' : 'none');

    return {
      orders: closed.length,
      revenue: revenue,
      qty: totalQty,
      ingredient: ingredient,
      prepWaste: prepWaste,
      loggedWaste: loggedWaste,
      overhead: overhead,
      totalCost: ingredient + prepWaste + overhead + loggedWaste,
      netProfit: netProfit,
      marginPct: revenue > 0 ? (netProfit / revenue * 100) : 0,
      breakEven: breakEven,
      breakEvenBasis: basis,
      coveragePct: breakEven > 0 ? (revenue / breakEven * 100) : (revenue > 0 ? 100 : 0),
      dishes: dishes,
      missingCostDishes: dishes.filter(function (d) { return d.missingCost; }).map(function (d) { return d.name; })
    };
  }

  /* الدرج: المتوقع مقابل الفعلي */
  function drawer(shift) {
    if (!shift) return { expected: 0, counted: 0, diff: 0 };
    var expected = num(shift.openingFloat) + num(shift.cashSales) - num(shift.cashOut);
    var counted = num(shift.countedCash);
    return { expected: expected, counted: counted, diff: counted - expected, openingFloat: num(shift.openingFloat) };
  }

  global.Calc = {
    costs: costs,
    dailyOverhead: dailyOverhead,
    wasteTotal: wasteTotal,
    menuCmRatio: menuCmRatio,
    day: day,
    drawer: drawer
  };
})(typeof window !== 'undefined' ? window : globalThis);
