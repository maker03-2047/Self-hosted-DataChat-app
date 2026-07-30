const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const Database = require('better-sqlite3');

const PORT = process.env.PORT || 3000;
const MEDIA_DIR = process.env.MEDIA_DIR || path.join(__dirname, 'media');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(MEDIA_DIR, 'avatars'), { recursive: true });

// ---------- Database ----------
const db = new Database(path.join(DATA_DIR, 'chat.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  avatar TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  content_type TEXT NOT NULL,     -- text | image | video | audio | file
  content TEXT,                   -- text body OR relative media path
  file_name TEXT,
  font_family TEXT DEFAULT 'inherit',
  font_color TEXT DEFAULT '#111111',
  font_size TEXT DEFAULT '15px',
  bold INTEGER DEFAULT 0,
  italic INTEGER DEFAULT 0,
  timestamp TEXT NOT NULL,        -- user-editable display date/time (ISO)
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
);
`);

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

function uuid() {
  return crypto.randomUUID();
}
const crypto = require('crypto');

function safeUnlink(relOrAbsPath) {
  if (!relOrAbsPath) return;
  const full = path.isAbsolute(relOrAbsPath) ? relOrAbsPath : path.join(MEDIA_DIR, relOrAbsPath);
  try { fs.unlinkSync(full); } catch (err) { /* already gone, ignore */ }
}
function safeRemoveDir(dirPath) {
  try { fs.rmSync(dirPath, { recursive: true, force: true }); } catch (err) { /* already gone, ignore */ }
}

// ---------- App ----------
const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/media', express.static(MEDIA_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Uploads (chat message media) ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const chatId = req.params.chatId;
      let sub = 'files';
      if (file.mimetype.startsWith('image/')) sub = 'images';
      else if (file.mimetype.startsWith('video/')) sub = 'videos';
      else if (file.mimetype.startsWith('audio/')) sub = 'audio';
      const dir = path.join(MEDIA_DIR, chatId, sub);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      cb(null, uuid() + ext);
    }
  }),
  limits: { fileSize: 1024 * 1024 * 1024 } // 1GB
});

const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, path.join(MEDIA_DIR, 'avatars'));
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '.png';
      cb(null, req.params.id + '-' + Date.now() + ext);
    }
  }),
  limits: { fileSize: 15 * 1024 * 1024 }
});

// ---------- Settings ----------
app.get('/api/settings', (req, res) => {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'app_name'").get();
  res.json({ app_name: row ? row.value : 'Keepsake' });
});

app.put('/api/settings', (req, res) => {
  const { app_name } = req.body;
  if (!app_name || !app_name.trim()) return res.status(400).json({ error: 'app_name required' });
  db.prepare("INSERT INTO settings (key, value) VALUES ('app_name', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(app_name.trim());
  res.json({ app_name: app_name.trim() });
});

// ---------- Chats ----------
app.get('/api/chats', (req, res) => {
  res.json(db.prepare('SELECT * FROM chats ORDER BY created_at DESC').all());
});

app.post('/api/chats', (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  const id = uuid();
  db.prepare('INSERT INTO chats (id, name) VALUES (?, ?)').run(id, name.trim());
  res.json(db.prepare('SELECT * FROM chats WHERE id = ?').get(id));
});

app.put('/api/chats/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'not found' });
  const name = (req.body.name ?? existing.name).trim();
  db.prepare('UPDATE chats SET name = ? WHERE id = ?').run(name, req.params.id);
  res.json(db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id));
});

app.delete('/api/chats/:id', (req, res) => {
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM messages WHERE chat_id = ?').run(req.params.id);
  db.prepare('DELETE FROM chats WHERE id = ?').run(req.params.id);
  if (chat && chat.avatar) safeUnlink(chat.avatar);
  safeRemoveDir(path.join(MEDIA_DIR, req.params.id));
  res.json({ ok: true });
});

app.post('/api/chats/:id/avatar', uploadAvatar.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  const existing = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id);
  if (existing && existing.avatar) safeUnlink(existing.avatar);
  const rel = path.relative(MEDIA_DIR, req.file.path).split(path.sep).join('/');
  db.prepare('UPDATE chats SET avatar = ? WHERE id = ?').run(rel, req.params.id);
  res.json(db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id));
});

// ---------- Messages ----------
app.get('/api/chats/:chatId/messages', (req, res) => {
  res.json(
    db.prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY timestamp ASC, created_at ASC')
      .all(req.params.chatId)
  );
});

app.post('/api/chats/:chatId/messages', (req, res) => {
  const { sender, content, font_family, font_color, font_size, bold, italic, timestamp } = req.body;
  if (!content || !content.trim()) return res.status(400).json({ error: 'content required' });
  const id = uuid();
  const ts = timestamp || new Date().toISOString();
  db.prepare(`
    INSERT INTO messages (id, chat_id, sender, content_type, content, font_family, font_color, font_size, bold, italic, timestamp)
    VALUES (?, ?, ?, 'text', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, req.params.chatId, sender || 'Me', content,
    font_family || 'inherit', font_color || '#111111', font_size || '15px',
    bold ? 1 : 0, italic ? 1 : 0, ts
  );
  res.json(db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
});

app.post('/api/chats/:chatId/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  const { sender, timestamp } = req.body;
  const id = uuid();
  const rel = path.relative(MEDIA_DIR, req.file.path).split(path.sep).join('/');
  let content_type = 'file';
  if (req.file.mimetype.startsWith('image/')) content_type = 'image';
  else if (req.file.mimetype.startsWith('video/')) content_type = 'video';
  else if (req.file.mimetype.startsWith('audio/')) content_type = 'audio';
  const ts = timestamp || new Date().toISOString();
  db.prepare(`
    INSERT INTO messages (id, chat_id, sender, content_type, content, file_name, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.params.chatId, sender || 'Me', content_type, rel, req.file.originalname, ts);
  res.json(db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
});

app.put('/api/messages/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'not found' });
  const { content, font_family, font_color, font_size, bold, italic, timestamp, sender } = req.body;
  db.prepare(`
    UPDATE messages SET
      content = ?, font_family = ?, font_color = ?, font_size = ?,
      bold = ?, italic = ?, timestamp = ?, sender = ?
    WHERE id = ?
  `).run(
    content ?? existing.content,
    font_family ?? existing.font_family,
    font_color ?? existing.font_color,
    font_size ?? existing.font_size,
    bold !== undefined ? (bold ? 1 : 0) : existing.bold,
    italic !== undefined ? (italic ? 1 : 0) : existing.italic,
    timestamp ?? existing.timestamp,
    sender ?? existing.sender,
    req.params.id
  );
  res.json(db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id));
});

app.delete('/api/messages/:id', (req, res) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM messages WHERE id = ?').run(req.params.id);
  if (msg && msg.content_type !== 'text') safeUnlink(msg.content);
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`Self-hosted chat running on port ${PORT}`));
