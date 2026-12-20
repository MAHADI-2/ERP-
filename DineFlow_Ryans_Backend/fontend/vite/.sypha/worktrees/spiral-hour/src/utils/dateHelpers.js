const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const toStartOfDay = (d) => {
  const date = new Date(new Date(d).getTime() + DHAKA_OFFSET_MS);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - DHAKA_OFFSET_MS);
};

export const toEndOfDay = (d) => {
  return new Date(toStartOfDay(d).getTime() + DAY_MS - 1);
};

export const dhakaToday = () => {
  return toStartOfDay(new Date());
};

export const dhakaPeriodStart = (range, now = new Date()) => {
  const local = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  if (range === "weekly") return new Date(dhakaToday().getTime() - 6 * DAY_MS);
  if (range === "yearly") return new Date(Date.UTC(year - 1, month, 1) - DHAKA_OFFSET_MS);
  return new Date(Date.UTC(year, month - 1, 1) - DHAKA_OFFSET_MS);
};

export { DHAKA_OFFSET_MS, DAY_MS };

// Business timezone used for every period grouping in reports.
export const BUSINESS_TIMEZONE = "Asia/Dhaka";

/**
 * Build a $group _id expression for order time series.
 *
 * MongoDB's $dateToString does NOT support %W (week number), which is why
 * range=weekly used to crash with "Invalid format character '%W'".
 * Weekly grouping therefore uses $isoWeek / $isoWeekYear, which follow the
 * ISO-8601 week calendar and do not depend on the locale. All buckets are
 * evaluated in Asia/Dhaka so daily/monthly/yearly grouping stays consistent
 * with the day boundaries produced by toStartOfDay().
 *
 * Returns { key, label } where:
 *  - key   : sortable string ("2026-W07", "2026-03", "2026-03-08")
 *  - label : GROUP EXPRESSION producing a readable label for the UI
 */
export const timeBucketExpression = (range, dateField = "$createdAt") => {
  const date = { date: dateField, timezone: BUSINESS_TIMEZONE };
  if (range === "weekly") {
    return {
      key: {
        $concat: [
          { $toString: { $isoWeekYear: date } },
          "-W",
          {
            $cond: [
              { $lt: [{ $isoWeek: date }, 10] },
              { $concat: ["0", { $toString: { $isoWeek: date } }] },
              { $toString: { $isoWeek: date } },
            ],
          },
        ],
      },
      label: {
        $concat: [
          { $toString: { $isoWeekYear: date } },
          "-W",
          {
            $cond: [
              { $lt: [{ $isoWeek: date }, 10] },
              { $concat: ["0", { $toString: { $isoWeek: date } }] },
              { $toString: { $isoWeek: date } },
            ],
          },
        ],
      },
    };
  }
  if (range === "yearly") {
    return {
      key: { $dateToString: { format: "%Y-%m", ...date } },
      label: { $dateToString: { format: "%Y-%m", ...date } },
    };
  }
  return {
    key: { $dateToString: { format: "%Y-%m-%d", ...date } },
    label: { $dateToString: { format: "%Y-%m-%d", ...date } },
  };
};

/**
 * Numeric-coercion expression for money/quantity fields used inside
 * $multiply. A single null or string field makes the whole $multiply throw
 * "only numbers are allowed in an $multiply expression", so every operand is
 * coerced: $convert with onError/onNull => 0.
 */
export const numericExpression = (expr) => ({
  $convert: { input: expr, to: "double", onError: 0, onNull: 0 },
});
