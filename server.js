require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public')); // папка с твоим index.html

// Эндпоинт для отправки в Telegram
app.post('/api/send-to-telegram', async (req, res) => {
  try {
    const { user, message } = req.body;
    
    const text = `📻 *RadioGram Chat*\n👤 *${user}*\n📝 ${message}`;
    
    await axios.post(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: process.env.TELEGRAM_CHAT_ID,
        text: text,
        parse_mode: 'Markdown'
      }
    );

    res.json({ success: true });
  } catch (error) {
    console.error('Telegram error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Проверка работы сервера
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});