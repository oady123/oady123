// قاعدة البيانات: SQLite عبر الوحدة المدمجة node:sqlite (ملف حقيقي دائم، بلا تبعيات أصلية)
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'souq.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  singular    TEXT    NOT NULL,
  icon        TEXT    NOT NULL DEFAULT '🏪',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shops (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  name         TEXT    NOT NULL,
  image        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  owner_name   TEXT    NOT NULL DEFAULT '',
  phone        TEXT    NOT NULL,
  address      TEXT    NOT NULL DEFAULT '',
  lat          REAL,
  lng          REAL,
  maps_url     TEXT    NOT NULL DEFAULT '',
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  visible      INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_shops_category ON shops(category_id, status, visible);
`);

// بذور الأقسام الأولية (تُضاف مرة واحدة فقط إذا كانت القاعدة فارغة)
const seedCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
if (seedCount === 0) {
  const seed = [
    ['البقالات والسوبرماركت', 'بقالة', '🛒'],
    ['الخضروات والفواكه', 'محل خضروات وفواكه', '🥬'],
    ['اللحوم والدواجن', 'محل لحوم ودواجن', '🍗'],
    ['المطاعم', 'مطعم', '🍽️'],
    ['المياه والمشروبات', 'محل مياه ومشروبات', '💧'],
    ['الملابس والأحذية', 'محل ملابس وأحذية', '👕'],
    ['الإلكترونيات والجوالات', 'محل إلكترونيات وجوالات', '📱'],
    ['الأثاث والأدوات المنزلية', 'محل أثاث وأدوات منزلية', '🛋️'],
    ['مواد البناء', 'محل مواد بناء', '🧱'],
    ['الصيدليات', 'صيدلية', '💊'],
    ['العقارات', 'مكتب عقارات', '🏠'],
    ['خدمات أخرى', 'مزود خدمة', '🧰'],
  ];
  const ins = db.prepare('INSERT INTO categories (name, singular, icon, sort_order) VALUES (?, ?, ?, ?)');
  seed.forEach(([name, singular, icon], i) => ins.run(name, singular, icon, i + 1));
}

module.exports = { db, DATA_DIR };
