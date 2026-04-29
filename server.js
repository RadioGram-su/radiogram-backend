require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== Middleware =====
app.use(cors());
app.use(express.json());

// ===== Runtime state =====
let lastUpdateId = Number(process.env.LAST_UPDATE_ID || 0);

// Общий буфер сообщений для веб-чата (в памяти процесса)
const sharedMessages = [];
const MAX_MESSAGES = 150;

function nowTime() {
  return new Date().toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function pushSharedMessage(msg) {
  sharedMessages.push(msg);
  if (sharedMessages.length > MAX_MESSAGES) {
    sharedMessages.splice(0, sharedMessages.length - MAX_MESSAGES);
  }
}

function extractTextFromUpdate(update) {
  // Поддержка разных типов апдейтов Telegram
  const m =
    update.message ||
    update.channel_post ||
    update.edited_message ||
    update.edited_channel_post;

  if (!m) return null;

  const text = (m.text || m.caption || '').trim();
  if (!text) return null;

  const chatId = m.chat?.id != null ? String(m.chat.id) : '';
  const user =
    m.from?.first_name ||
    m.from?.username ||
    m.chat?.title ||
    'Listener';

  return {
    id: update.update_id,
    chatId,
    user,
    message: text,
    time: new Date((m.date || Math.floor(Date.now() / 1000)) * 1000).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit'
    })
  };
}

// ===== Health =====
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'radiogram-backend' });
});

// ===== Send message from website =====
app.post('/api/send-to-telegram', async (req, res) => {
  try {
    const userRaw = req.body?.user;
    const messageRaw = req.body?.message;

    const user = (userRaw || 'Listener').toString().trim().slice(0, 24);
    const message = (messageRaw || '').toString().trim().slice(0, 1200);

    if (!message) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }

    // 1) Сохраняем в общий буфер сразу (чтобы веб-чаты видели моментально)
    pushSharedMessage({
      id: `web-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      user,
      message,
      time: nowTime(),
      source: 'web'
    });

    // 2) Дублируем в Telegram
    await axios.post(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: process.env.TELEGRAM_CHAT_ID,
        text: `${user}: ${message}`
      },
      { timeout: 10000 }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('send-to-telegram error:', error?.response?.data || error.message);
    return res.status(500).json({ success: false, error: 'failed to send' });
  }
});

// ===== Fetch shared chat feed =====
app.get('/api/get-from-telegram', async (req, res) => {
  try {
    // Подтягиваем новые апдейты из Telegram и добавляем в общий буфер
    const tgRes = await axios.get(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getUpdates`,
      {
        params: {
          offset: lastUpdateId + 1,
          timeout: 1,
          allowed_updates: ['message', 'channel_post', 'edited_message', 'edited_channel_post']
        },
        timeout: 10000
      }
    );

    const updates = tgRes.data?.result || [];
    if (updates.length > 0) {
      lastUpdateId = updates[updates.length - 1].update_id;
    }

    const targetChatId = String(process.env.TELEGRAM_CHAT_ID || '');

    for (const upd of updates) {
      const parsed = extractTextFromUpdate(upd);
      if (!parsed) continue;

      // Если задан TELEGRAM_CHAT_ID, фильтруем только его
      if (targetChatId && parsed.chatId !== targetChatId) continue;

      // Защита от дублей
      const exists = sharedMessages.some((m) => String(m.id) === String(parsed.id));
      if (exists) continue;

      pushSharedMessage({
        id: parsed.id,
        user: parsed.user,
        message: parsed.message,
        time: parsed.time,
        source: 'telegram'
      });
    }

    // Возвращаем последние 100 сообщений
    return res.json({ messages: sharedMessages.slice(-100) });
  } catch (error) {
    console.error('get-from-telegram error:', error?.response?.data || error.message);
    // Даже если Telegram недоступен — отдаём веб-буфер
    return res.json({ messages: sharedMessages.slice(-100) });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
