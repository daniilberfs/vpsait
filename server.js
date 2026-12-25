const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;

// Папка для БД: если есть /app/data (Volume на Railway) — используем её
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/app/data') ? '/app/data' : path.join(__dirname, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'app.db');
const db = new Database(dbPath);

// Создаём таблицу
db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

app.use(express.json());

// API: получить все записи
app.get('/api/items', (req, res) => {
  const items = db.prepare('SELECT * FROM items ORDER BY id DESC').all();
  res.json(items);
});

// API: добавить запись
app.post('/api/items', (req, res) => {
  const { title, description } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Введите название' });
  }
  const info = db.prepare('INSERT INTO items (title, description) VALUES (?, ?)')
    .run(String(title).trim(), String(description || '').trim());
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(item);
});

// API: удалить запись
app.delete('/api/items/:id', (req, res) => {
  db.prepare('DELETE FROM items WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Проверка состояния
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: dbPath });
});

// Раздача статики, если папка public всё же есть
app.use(express.static(path.join(__dirname, 'public')));

// Главная страница (встроена прямо в код)
const HTML_PAGE = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Мой сайт — vpsait</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; background: #f4f6f9; color: #111; }
    h1 { margin-bottom: 8px; }
    p.sub { color: #666; margin-top: 0; margin-bottom: 24px; }
    form { display: flex; flex-direction: column; gap: 10px; background: #fff; padding: 20px; border-radius: 12px; box-shadow: 0 2px 10px rgba(0,0,0,.06); }
    input, textarea, button { padding: 12px; font-size: 16px; border-radius: 8px; border: 1px solid #ccc; font-family: inherit; }
    button { background: #2563eb; color: #fff; border: none; cursor: pointer; font-weight: 600; }
    button:hover { background: #1d4ed8; }
    ul { list-style: none; padding: 0; margin-top: 24px; }
    li { background: #fff; margin-bottom: 10px; padding: 14px 16px; border-radius: 10px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
    .del { background: #ef4444; padding: 8px 12px; font-size: 14px; }
    .del:hover { background: #dc2626; }
    .meta { font-size: 12px; color: #777; margin-top: 6px; }
    .desc { margin-top: 4px; color: #333; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>Мой сайт работает</h1>
  <p class="sub">Добавьте запись — она сохранится в базе данных SQLite.</p>

  <form id="form">
    <input id="title" placeholder="Название" required />
    <textarea id="description" placeholder="Описание" rows="3"></textarea>
    <button type="submit">Добавить</button>
  </form>

  <ul id="list"></ul>

  <script>
    var form = document.getElementById('form');
    var list = document.getElementById('list');

    function escapeHtml(s) {
      return String(s || '').replace(/[&<>"']/g, function(c) {
        return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
      });
    }

    function load() {
      fetch('/api/items')
        .then(function(r) { return r.json(); })
        .then(function(items) {
          list.innerHTML = items.map(function(i) {
            return '<li>' +
              '<div>' +
                '<strong>' + escapeHtml(i.title) + '</strong>' +
                '<div class="desc">' + escapeHtml(i.description) + '</div>' +
                '<div class="meta">' + escapeHtml(i.created_at) + '</div>' +
              '</div>' +
              '<button class="del" onclick="removeItem(' + i.id + ')">Удалить</button>' +
            '</li>';
          }).join('');
        });
    }

    window.removeItem = function(id) {
      fetch('/api/items/' + id, { method: 'DELETE' }).then(load);
    };

    form.addEventListener('submit', function(e) {
      e.preventDefault();
      fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: document.getElementById('title').value,
          description: document.getElementById('description').value
        })
      }).then(function() {
        form.reset();
        load();
      });
    });

    load();
  </script>
</body>
</html>`;

app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(HTML_PAGE);
});

// Для любых других GET-запросов тоже отдаём страницу, чтобы не было Cannot GET
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(HTML_PAGE);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('Сервер запущен на порту ' + PORT);
  console.log('База данных: ' + dbPath);
});
