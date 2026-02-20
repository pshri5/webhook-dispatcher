const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { queueMessage } = require('./queue');

const app = express();
app.use(express.json());

/*
1. post requesst with payload as well as event details and metadata
2. push the request to persistent queue
*/
app.post('/events', async (req, res) => {
  try {
    const payload = req.body;
    

    const eventId = uuidv4();
    const event = {
      id: eventId,
      payload,
      timestamp: Date.now(),
      retryCount: 0,
      nextRetryTime: Date.now() 
    };
    

    await queueMessage(event);
    
    res.status(202).json({ 
      status: 'accepted',
      eventId 
    });
  } catch (error) {
    console.error('Error processing request:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Ingestion API listening on port ${PORT}`);
});