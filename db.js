const { getDatabase } = require('@netlify/database');

const db = getDatabase();
const pool = db.pool;

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params)
};
