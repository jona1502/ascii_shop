/**
 * A Prisma client in memory that records every call, as far as the cleanup
 * needs it. Conditions on relations are left to the real database.
 */
const reads = ["findMany", "findUnique", "findFirst", "count", "groupBy", "aggregate"];
const relations = ["orders", "sessions", "cart"];

const lower = (value) => (typeof value === "string" ? value.toLowerCase() : value);
const operators = {
  lt: (value, bound) => value != null && value < bound,
  lte: (value, bound) => value != null && value <= bound,
  gt: (value, bound) => value != null && value > bound,
  gte: (value, bound) => value != null && value >= bound,
  not: (value, bound) => value !== bound,
  in: (value, list, condition) =>
    condition.mode === "insensitive"
      ? list.map(lower).includes(lower(value))
      : list.includes(value),
  mode: () => true,
};

export function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === "AND") return [condition].flat().every((part) => matches(row, part));
    if (key === "OR") return condition.some((part) => matches(row, part));
    if (key === "NOT") return !matches(row, condition);
    if (relations.includes(key)) return true;
    if (condition === null || typeof condition !== "object" || condition instanceof Date)
      return (row[key] ?? null) === condition;
    return Object.entries(condition).every(([operator, bound]) => {
      if (!(operator in operators)) throw new Error(`Unknown operator ${operator}`);
      return operators[operator](row[key], bound, condition);
    });
  });
}

const primaryKey = (model) =>
  ({ rateLimit: "key", analyticsSalt: "day", setting: "key" })[model] ?? "id";

/** `tables` maps delegate names ("session") to rows. */
export function fakeDb(tables = {}) {
  const calls = [];
  const fail = new Map();
  const rows = (model) => (tables[model] ??= []);

  const methods = (model) => ({
    findMany: ({ where, take, orderBy } = {}) => {
      const key = orderBy ? Object.keys(orderBy)[0] : primaryKey(model);
      return rows(model)
        .filter((row) => matches(row, where))
        .sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0))
        .slice(0, take)
        .map((row) => ({ ...row }));
    },
    findUnique: ({ where }) => rows(model).find((row) => matches(row, where)) ?? null,
    count: ({ where } = {}) => rows(model).filter((row) => matches(row, where)).length,
    deleteMany: ({ where } = {}) => {
      const before = rows(model).length;
      tables[model] = rows(model).filter((row) => !matches(row, where));
      return { count: before - tables[model].length };
    },
    upsert: ({ where, create, update }) => {
      const row = rows(model).find((entry) => matches(entry, where));
      // A copy through JSON, as a Json column would store it.
      if (!row) rows(model).push(JSON.parse(JSON.stringify(create)));
      else Object.assign(row, JSON.parse(JSON.stringify(update)));
      return row;
    },
    update: ({ where, data }) => {
      const row = rows(model).find((entry) => matches(entry, where));
      // As in Prisma, an undefined value leaves the column alone.
      for (const [field, value] of Object.entries(data))
        if (value !== undefined) row[field] = value;
      return row;
    },
  });

  const db = new Proxy(
    {},
    {
      get(_, name) {
        if (name === "then") return undefined;
        if (name === "$transaction") return async (run) => run(db);
        if (name.startsWith("$"))
          return async () => {
            calls.push({ model: name, method: name });
          };
        const own = methods(name);
        return new Proxy(
          {},
          {
            get(_, method) {
              return async (args) => {
                calls.push({ model: name, method, args });
                const error = fail.get(`${name}.${method}`);
                if (error) throw error;
                if (!own[method]) throw new Error(`fakeDb has no ${name}.${method}`);
                return own[method](args);
              };
            },
          },
        );
      },
    },
  );

  return {
    db,
    calls,
    fail,
    table: rows,
    writes: () => calls.filter((call) => !reads.includes(call.method)),
  };
}
