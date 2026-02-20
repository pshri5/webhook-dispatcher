const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function initializeDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS webhook_events (
        id TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        timestamp BIGINT NOT NULL,
        retry_count INT DEFAULT 0,
        next_retry_time BIGINT NOT NULL,
        in_progress BOOLEAN DEFAULT false,
        last_error TEXT
      );
      
      CREATE INDEX IF NOT EXISTS idx_next_retry ON webhook_events(next_retry_time) 
      WHERE in_progress = false;
    `);
  } finally {
    client.release();
  }
}

async function queueMessage(event) {
  await pool.query(
    'INSERT INTO webhook_events(id, payload, timestamp, retry_count, next_retry_time) VALUES($1, $2, $3, $4, $5)',
    [event.id, event.payload, event.timestamp, event.retryCount, event.nextRetryTime]
  );
  return event.id;
}



module.exports = {
  initializeDB,
  queueMessage,
};