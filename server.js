require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// In-memory cursor for Telegram updates
let lastUpdateId = Number(process.env.LAST_UPDATE_ID || 0);

// Helper
function formatTime(unixSeconds) {
  return new Date(unixSeconds * 1000).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractTextFromUpdate(update) {
  // message (groups/chats), channel_post (channels), edited variants
  const msg =
    update.message ||
    update.channel_post ||
    update.edited_message ||
    update.edited_channel_post;

  if (!msg) return null;

  const chatId = msg.chat?.id != null ? String(msg.chat.id) : '';
  const fromName =
    msg.from?.first_name ||
    msg.from?.username ||
    msg.chat?.title ||
    'Listener';

  let text = msg.text || msg.caption || '';

  // If no text but photo exists, still show placeholder
  if (!text && msg.photo) text = '[photo]';

  if (!text) return null;

  return {
    id: update.update_id,
    chatId,
    user: fromName,
    message: text,
    time: formatTime(msg.date || Math.floor(Date.now() / 1000)),
  };
}

// Send message to Telegram (from website chat)
app.post('/api/send-to-telegram', async (req, res) => {
  try {
    const userRaw = req.body?.user;
    const msgRaw = req.body?.message;

    const user = (userRaw || 'Listener').toString().trim().slice(0, 24);
    const message = (msgRaw || '').toString().trim();

    if (!message) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }

    const text = `RadioGram Chat\n👤 ${user}\n💬 ${message}`;

    await axios.post(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: process.env.TELEGRAM_CHAT_ID,
        text,
      }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Telegram send error:', error?.response?.data || error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// Get messages from Telegram
app.get('/api/get-from-telegram', async (req, res) => {
  try {
    const response = await axios.get(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getUpdates`,
      {
        params: {
          offset: lastUpdateId + 1,
          timeout: 1,
          allowed_updates: ['message', 'channel_post', 'edited_message', 'edited_channel_post'],
        },
      }
    );

    const updates = response.data?.result || [];

    if (updates.length > 0) {
      lastUpdateId = updates[updates.length - 1].update_id;
    }

    const targetChatId = String(process.env.TELEGRAM_CHAT_ID || '');
    const messages = [];

    for (const update of updates) {
      const parsed = extractTextFromUpdate(update);
      if (!parsed) continue;

      // strict chat filter
      if (targetChatId && parsed.chatId !== targetChatId) continue;

      messages.push({
        id: parsed.id,
        user: parsed.user,
        message: parsed.message,
        time: parsed.time,
      });
    }

    return res.json({ messages });
  } catch (error) {
    console.error('Get Telegram messages error:', error?.response?.data || error.message);
    return res.json({ messages: [] });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
