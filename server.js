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
// Эндпоинт для получения сообщений из Telegram
app.get('/api/get-from-telegram', async (req, res) => {
  try {
    // Получаем последние обновления от Telegram API
    const response = await axios.get(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getUpdates`,
      {
        params: {
          offset: process.env.LAST_UPDATE_ID || 0, // Начинаем с последнего прочитанного
          timeout: 1
        }
      }
    );

    const messages = [];
    if (response.data.result.length > 0) {
      // Запоминаем ID последнего обновления, чтобы не получать его снова
      const lastUpdate = response.data.result[response.data.result.length - 1];
      process.env.LAST_UPDATE_ID = lastUpdate.update_id + 1;

      for (const update of response.data.result) {
        // Проверяем, что сообщение из нашего чата/канала
        if (update.message && update.message.chat.id.toString() === process.env.TELEGRAM_CHAT_ID) {
          messages.push({
            id: update.update_id,
            user: update.message.from.first_name,
            message: update.message.text,
            time: new Date(update.message.date * 1000).toLocaleTimeString('ru-RU', { 
              hour: '2-digit', 
              minute: '2-digit' 
            })
          });
        }
      }
    }

    res.json({ messages });
  } catch (error) {
    console.error('Get Telegram messages error:', error);
    res.json({ messages: [] });
  }
});
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
