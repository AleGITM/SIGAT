async function checkDatabase(pool) {
  await pool.query("SELECT 1");
}

module.exports = { checkDatabase };
