// dispatcher.js
const { Pool } = require('pg');
const axios = require('axios');
const crypto = require('crypto');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

const SECRET_KEY = process.env.SECRET_KEY || 'shared-webhook-secret';
const TARGET_URL = process.env.TARGET_URL || 'http://mock-receiver:4000/receive';

// Exponential backoff calculation
function calculateBackoff(retryCount) {
  const baseDelayMs = 2000; // 2 seconds
  const maxDelayMs = 3600000; // 1 hour
  
  // Calculate exponential backoff with jitter
  let delay = baseDelayMs * Math.pow(2, retryCount);
  
  // Add random jitter (± 15%)
  const jitter = delay * 0.3 * (Math.random() - 0.5);
  delay += jitter;
  
  // Cap at maximum delay
  return Math.min(delay, maxDelayMs);
}

// Create signature for verification
function createSignature(payload, eventId, timestamp) {
  const data = `${JSON.stringify(payload)}${eventId}${timestamp}`;
  return crypto
    .createHmac('sha256', SECRET_KEY)
    .update(data)
    .digest('hex');
}

async function fetchPendingEvents() {
  const result = await pool.query(`
    UPDATE webhook_events
    SET in_progress = true
    WHERE id IN (
      SELECT id FROM webhook_events
      WHERE in_progress = false
      AND next_retry_time <= $1
      LIMIT 10
    )
    RETURNING *;
  `, [Date.now()]);
  
  return result.rows;
}

async function attemptDelivery(event) {
  const { id, payload, timestamp } = event;
  
  try {
    // Create signature for verification
    const signature = createSignature(payload, id, timestamp);
    
    // Send the webhook
    const response = await axios({
      method: 'post',
      url: TARGET_URL,
      data: payload,
      headers: {
        'X-Webhook-Signature': signature,
        'X-Webhook-ID': id,
        'X-Webhook-Timestamp': timestamp
      },
      timeout: 5000 // 5 second timeout
    });
    
    if (response.status >= 200 && response.status < 300) {
      console.log(`Successfully delivered event: ${id}`);
      return true;
    }
    
    throw new Error(`Received status ${response.status}`);
  } catch (error) {
    console.error(`Delivery failed for event ${id}: ${error.message}`);
    return false;
  }
}

async function processEvent(event) {
  const success = await attemptDelivery(event);
  
  if (success) {
    // Remove successfully delivered event
    await pool.query('DELETE FROM webhook_events WHERE id = $1', [event.id]);
  } else {
    // Update retry information
    const retryCount = event.retry_count + 1;
    const backoffMs = calculateBackoff(retryCount);
    const nextRetryTime = Date.now() + backoffMs;
    
    console.log(`Event ${event.id}: Retry ${retryCount} scheduled in ${backoffMs}ms`);
    
    await pool.query(`
      UPDATE webhook_events
      SET retry_count = $1,
          next_retry_time = $2,
          in_progress = false,
          last_error = $3
      WHERE id = $4
    `, [retryCount, nextRetryTime, error.message, event.id]);
  }
}

// Main processing loop
async function processEvents() {
  try {
    const events = await fetchPendingEvents();
    
    // Process events in parallel
    const promises = events.map(processEvent);
    await Promise.all(promises);
  } catch (error) {
    console.error('Error in event processing loop:', error);
  }
  
  // Schedule next check
  setTimeout(processEvents, 1000);
}

// Start processing
processEvents();