import { portfolio } from '../src/portfolio.js';

export function makeDatabase() {
  const records = { ...structuredClone(portfolio), inquiries: [], categories: [
    { id: 'painting', name: 'Painting', nameKey: 'painting' },
    { id: 'drawing', name: 'Drawing', nameKey: 'drawing' },
    { id: 'students', name: 'Student work', nameKey: 'student work' }
  ], settings: [], adminSessions: [] };
  const matches = (record, filter) => Object.entries(filter).every(([key, value]) => key === '$or' ? value.some(item => matches(record, item)) : record[key] === value);
  const db = { command: async () => ({ ok: 1 }), collection: name => ({
    find: (filter = {}) => ({ toArray: async () => records[name].filter(record => matches(record, filter)) }),
    findOne: async filter => structuredClone(records[name].find(record => matches(record, filter)) || null),
    countDocuments: async (filter = {}) => records[name].filter(record => matches(record, filter)).length,
    insertOne: async record => {
      if (records[name].some(item => item.id === record.id || (record.nameKey && item.nameKey === record.nameKey))) throw Object.assign(new Error('Duplicate'), { code: 11000 });
      records[name].push(structuredClone(record)); return { acknowledged: true };
    },
    deleteOne: async filter => { const index = records[name].findIndex(record => matches(record, filter)); if (index >= 0) records[name].splice(index, 1); return { deletedCount: index >= 0 ? 1 : 0 }; },
    updateOne: async (filter, update, options = {}) => {
      const record = records[name].find(record => matches(record, filter));
      if (record) Object.assign(record, update.$set);
      else if (options.upsert) records[name].push({ ...filter, ...update.$set });
      return { acknowledged: true };
    }
  }) };
  return { db, records };
}
