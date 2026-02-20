const express = require('express');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const SECRET_KEY = process.env.SECRET_KEY || 'shared-webhook-secret';

function verifySignature(payload, eventId, timestamp, signature) {
  const data = `${JSON.stringify(payload)}${eventId}${timestamp}`;
  const expectedSignature = crypto
    .createHmac('sha256', SECRET_KEY)
    .update(data)
    .digest('hex');
    
  return expectedSignature === signature;
}

function shouldFail() {
  return Math.random() < 0.7; //70% failure rate
}

async function randomDelay() {

  const delay = Math.floor(Math.random() * 4900) + 100;
  
  return new Promise(resolve => {
    setTimeout(resolve, delay);
  });
}

app.post('/receive', async (req, res) => {
  try {
    // Extract verification headers
    const signature = req.headers['x-webhook-signature'];
    const eventId = req.headers['x-webhook-id'];
    const timestamp = req.headers['x-webhook-timestamp'];
    const payload = req.body;
    
    console.log(`Received webhook: ${eventId}`);
    
    // Verify the signature
    if (!verifySignature(payload, eventId, timestamp, signature)) {
      console.log(`Authentication failed for event ${eventId}`);
      return res.status(401).json({ error: 'Invalid signature' });
    }
    

    await randomDelay();
    
    if (shouldFail()) {
      console.log(`Simulating failure for webhook: ${eventId}`);
      return res.status(500).json({ error: 'Internal server error (simulated)' });
    }
    
    // Success case
    console.log(`Successfully processed webhook: ${eventId}`);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error in mock receiver:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Mock receiver listening on port ${PORT}`);
});