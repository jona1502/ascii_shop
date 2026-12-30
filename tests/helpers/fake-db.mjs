/**
 * A Prisma client in memory that records every call, as far as the cleanup
 * needs it. Conditions on relations are left to the real database.
 */
const reads = ["findMany", "findUnique", "findUniqueOrThrow", "findFirst", "count", "groupBy", "aggregate"];
const relations = ["orders", "sessions", "cart", "customOrders"];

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
  notIn: (value, list) => !list.includes(value),
};

export function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === "AND") return [condition].flat().every((part) => matches(row, part));
    if (key === "OR") return condition.some((part) => matches(row, part));
    if (key === "NOT") return !matches(row, condition);
    if (relations.includes(key)) return true;
    // A to-one relation, which the test puts into the row.
    if (condition?.is)
      return Boolean(row[key]) && matches(row[key], condition.is);
    if (condition === null || typeof condition !== "object" || condition instanceof Date)
      return (row[key] ?? null) === condition;
    return Object.entries(condition).every(([operator, given]) => {
      if (!(operator in operators)) throw new Error(`Unknown operator ${operator}`);
      // A reference to another column of the row, see `fields`.
      const bound = given?.column ? row[given.column] : given;
      // As in SQL, nothing compares with a missing column.
      if (given?.column && bound == null) return false;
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
  // Called before a "model.method" or a "$transaction", to change data in between.
  const before = new Map();
  const options = { databaseNow: undefined };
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
    findUniqueOrThrow: ({ where }) => {
      const row = rows(model).find((entry) => matches(entry, where));
      if (!row) throw new Error(`No ${model} found`);
      return { ...row };
    },
    findFirst: ({ where } = {}) => {
      const row = rows(model).find((entry) => matches(entry, where));
      return row ? { ...row } : null;
    },
    create: ({ data }) => {
      const row = { id: `${model}-${rows(model).length + 1}`, ...data };
      rows(model).push(row);
      return { ...row };
    },
    createMany: ({ data, skipDuplicates }) => {
      let count = 0;
      for (const entry of [data].flat()) {
        const same = (row) =>
          Object.entries(entry).every(([field, value]) =>
            field === "sortOrder" ? true : row[field] === value,
          );
        if (skipDuplicates && rows(model).some(same)) continue;
        rows(model).push({ id: `${model}-${rows(model).length + 1}`, ...entry });
        count++;
      }
      return { count };
    },
    updateMany: ({ where, data }) => {
      const found = rows(model).filter((row) => matches(row, where));
      for (const row of found) Object.assign(row, data);
      return { count: found.length };
    },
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
        if (name === "$transaction")
          return async (run) => {
            before.get(name)?.();
            return run(db);
          };
        if (name.startsWith("$"))
          return async (strings) => {
            calls.push({ model: name, method: name, sql: strings.join("?") });
            // The only raw read is the time of the database.
            if (name === "$queryRaw")
              return [{ now: options.databaseNow ?? new Date() }];
          };
        const own = methods(name);
        return new Proxy(
          {},
          {
            get(_, method) {
              if (method === "fields")
                return new Proxy({}, { get: (_, column) => ({ column }) });
              return async (args) => {
                calls.push({ model: name, method, args });
                const error = fail.get(`${name}.${method}`);
                if (error) throw error;
                before.get(`${name}.${method}`)?.();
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
    before,
    options,
    table: rows,
    writes: () => calls.filter((call) => !reads.includes(call.method)),
  };
}
