// خادم سوق مأرب: واجهات API + تخزين الصور + لوحة الإدارة
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { db } = require('./db');

const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

if (!ADMIN_PASSWORD) {
  console.warn('⚠️  لم يتم ضبط ADMIN_PASSWORD. لوحة الإدارة مغلقة حتى تضبطه.');
}
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// ---------- رفع الصور ----------
const MIME_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + MIME_EXT[file.mimetype]),
  }),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) return cb(new Error('نوع الصورة غير مدعوم. استخدم JPG أو PNG أو WebP'));
    cb(null, true);
  },
});
const uploadImage = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة يجب ألا يتجاوز 5 ميغابايت' : err.message;
    res.status(400).json({ error: msg });
  });

function removeImageFile(filename) {
  if (!filename || filename.includes('/') || filename.includes('..')) return;
  fs.unlink(path.join(UPLOAD_DIR, filename), () => {});
}

// ---------- مساعدات ----------
const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);

function parseCoords(lat, lng) {
  const a = parseFloat(lat);
  const b = parseFloat(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) {
    return { lat: null, lng: null };
  }
  return { lat: a, lng: b };
}

function validateShopInput(body, { requireImage }, file) {
  const errors = [];
  const name = clean(body.name, 120);
  const phone = clean(body.phone, 30);
  const categoryId = parseInt(body.category_id, 10);
  if (!name) errors.push('اسم المحل مطلوب');
  if (!phone || phone.replace(/\D/g, '').length < 7) errors.push('رقم الهاتف مطلوب ويجب أن يكون صحيحاً');
  if (!Number.isInteger(categoryId)) errors.push('القسم غير صالح');
  else {
    const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
    if (!cat) errors.push('القسم غير موجود');
  }
  if (requireImage && !file) errors.push('صورة المحل مطلوبة');
  const coords = parseCoords(body.lat, body.lng);
  const mapsUrl = clean(body.maps_url, 500);
  if (mapsUrl && !/^https?:\/\//i.test(mapsUrl)) errors.push('رابط الخريطة يجب أن يبدأ بـ http أو https');
  if (!clean(body.address) && coords.lat === null && !mapsUrl) {
    errors.push('أدخل موقع المحل: تحديد الموقع أو كتابة العنوان أو رابط الخريطة');
  }
  return {
    errors,
    data: {
      category_id: categoryId,
      name,
      description: clean(body.description, 1000),
      owner_name: clean(body.owner_name, 120),
      phone,
      address: clean(body.address, 300),
      lat: coords.lat,
      lng: coords.lng,
      maps_url: mapsUrl,
    },
  };
}

// ---------- حماية الإدارة ----------
const adminTokens = new Map(); // token -> expiresAt
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function passwordMatches(input) {
  if (!ADMIN_PASSWORD) return false;
  const a = Buffer.from(String(input ?? ''));
  const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireAdmin(req, res, next) {
  const token = req.get('x-admin-token');
  const exp = token && adminTokens.get(token);
  if (!exp || exp < Date.now()) {
    if (token) adminTokens.delete(token);
    return res.status(401).json({ error: 'يجب تسجيل الدخول كمدير' });
  }
  next();
}

// ---------- واجهات عامة ----------
app.get('/api/categories', (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.name, c.singular, c.icon,
      (SELECT COUNT(*) FROM shops s
        WHERE s.category_id = c.id AND s.status = 'approved' AND s.visible = 1) AS shop_count
    FROM categories c
    WHERE c.active = 1
    ORDER BY c.sort_order, c.id
  `).all();
  res.json(rows);
});

app.get('/api/categories/:id/shops', (req, res) => {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ? AND active = 1').get(req.params.id);
  if (!cat) return res.status(404).json({ error: 'القسم غير موجود' });
  const shops = db.prepare(`
    SELECT id, name, image, description, owner_name, phone, address, lat, lng, maps_url
    FROM shops
    WHERE category_id = ? AND status = 'approved' AND visible = 1
    ORDER BY name COLLATE NOCASE
  `).all(cat.id);
  res.json({ category: cat, shops });
});

// إضافة محل من الجمهور: تدخل بحالة "بانتظار المراجعة" ولا تظهر إلا بعد موافقة المدير
app.post('/api/shops', uploadImage, (req, res) => {
  const { errors, data } = validateShopInput(req.body, { requireImage: true }, req.file);
  if (errors.length) {
    if (req.file) removeImageFile(req.file.filename);
    return res.status(400).json({ error: errors.join('، ') });
  }
  const info = db.prepare(`
    INSERT INTO shops (category_id, name, image, description, owner_name, phone, address,
                       lat, lng, maps_url, status, visible)
    VALUES (@category_id, @name, @image, @description, @owner_name, @phone, @address,
            @lat, @lng, @maps_url, 'pending', 0)
  `).run({ ...data, image: req.file.filename });
  res.status(201).json({ id: Number(info.lastInsertRowid), message: 'تم استلام المحل، وسيظهر بعد مراجعة الإدارة' });
});

// ---------- تسجيل الدخول للإدارة ----------
app.post('/api/admin/login', (req, res) => {
  if (!passwordMatches(req.body?.password)) {
    return res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.set(token, Date.now() + TOKEN_TTL_MS);
  res.json({ token });
});

app.post('/api/admin/logout', (req, res) => {
  adminTokens.delete(req.get('x-admin-token'));
  res.json({ ok: true });
});

app.use('/api/admin', (req, res, next) => {
  if (req.path === '/login' || req.path === '/logout') return next();
  requireAdmin(req, res, next);
});

// ---------- الإحصائيات ----------
app.get('/api/admin/stats', (req, res) => {
  const count = (sql) => db.prepare(sql).get().c;
  res.json({
    pending: count("SELECT COUNT(*) AS c FROM shops WHERE status = 'pending'"),
    approved: count("SELECT COUNT(*) AS c FROM shops WHERE status = 'approved'"),
    rejected: count("SELECT COUNT(*) AS c FROM shops WHERE status = 'rejected'"),
    hidden: count("SELECT COUNT(*) AS c FROM shops WHERE status = 'approved' AND visible = 0"),
    categories: count('SELECT COUNT(*) AS c FROM categories'),
  });
});

// ---------- إدارة المحلات ----------
// إضافة مباشرة من المدير: تُعتمد فوراً لأن المدير هو من يراجع
app.post('/api/admin/shops', uploadImage, (req, res) => {
  const { errors, data } = validateShopInput(req.body, { requireImage: true }, req.file);
  if (errors.length) {
    if (req.file) removeImageFile(req.file.filename);
    return res.status(400).json({ error: errors.join('، ') });
  }
  const visible = req.body.visible === 'false' ? 0 : 1;
  const info = db.prepare(`
    INSERT INTO shops (category_id, name, image, description, owner_name, phone, address,
                       lat, lng, maps_url, status, visible)
    VALUES (@category_id, @name, @image, @description, @owner_name, @phone, @address,
            @lat, @lng, @maps_url, 'approved', @visible)
  `).run({ ...data, image: req.file.filename, visible });
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.get('/api/admin/shops', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status && ['pending', 'approved', 'rejected'].includes(req.query.status)) {
    where.push('s.status = ?');
    params.push(req.query.status);
  }
  const catId = parseInt(req.query.category_id, 10);
  if (Number.isInteger(catId)) {
    where.push('s.category_id = ?');
    params.push(catId);
  }
  if (req.query.q) {
    where.push('(s.name LIKE ? OR s.phone LIKE ? OR s.owner_name LIKE ?)');
    const q = `%${clean(req.query.q, 100)}%`;
    params.push(q, q, q);
  }
  const sql = `
    SELECT s.*, c.name AS category_name, c.singular AS category_singular
    FROM shops s JOIN categories c ON c.id = s.category_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, s.created_at DESC
    LIMIT 500`;
  res.json(db.prepare(sql).all(...params));
});

app.patch('/api/admin/shops/:id', uploadImage, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const current = db.prepare('SELECT * FROM shops WHERE id = ?').get(id);
  if (!current) {
    if (req.file) removeImageFile(req.file.filename);
    return res.status(404).json({ error: 'المحل غير موجود' });
  }
  const { errors, data } = validateShopInput(
    { ...current, ...req.body, lat: req.body.lat ?? current.lat, lng: req.body.lng ?? current.lng },
    { requireImage: false },
    req.file
  );
  if (errors.length) {
    if (req.file) removeImageFile(req.file.filename);
    return res.status(400).json({ error: errors.join('، ') });
  }
  const status = ['pending', 'approved', 'rejected'].includes(req.body.status) ? req.body.status : current.status;
  const visible = req.body.visible !== undefined ? (req.body.visible === true || req.body.visible === 'true' || req.body.visible === '1' ? 1 : 0) : current.visible;
  const image = req.file ? req.file.filename : current.image;

  db.prepare(`
    UPDATE shops SET category_id=@category_id, name=@name, image=@image, description=@description,
      owner_name=@owner_name, phone=@phone, address=@address, lat=@lat, lng=@lng,
      maps_url=@maps_url, status=@status, visible=@visible, updated_at=datetime('now')
    WHERE id=@id
  `).run({ ...data, image, status, visible: status === 'approved' ? visible : 0, id });

  if (req.file && req.file.filename !== current.image) removeImageFile(current.image);
  res.json({ ok: true });
});

app.post('/api/admin/shops/:id/status', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const status = req.body?.status;
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة' });
  }
  const info = db.prepare(`
    UPDATE shops SET status = ?, visible = ?, updated_at = datetime('now') WHERE id = ?
  `).run(status, status === 'approved' ? 1 : 0, id);
  if (!info.changes) return res.status(404).json({ error: 'المحل غير موجود' });
  res.json({ ok: true });
});

app.post('/api/admin/shops/:id/visibility', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const visible = req.body?.visible ? 1 : 0;
  const info = db.prepare(`
    UPDATE shops SET visible = ?, updated_at = datetime('now') WHERE id = ? AND status = 'approved'
  `).run(visible, id);
  if (!info.changes) return res.status(400).json({ error: 'يمكن إخفاء المحلات المعتمدة فقط' });
  res.json({ ok: true });
});

app.delete('/api/admin/shops/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const shop = db.prepare('SELECT image FROM shops WHERE id = ?').get(id);
  if (!shop) return res.status(404).json({ error: 'المحل غير موجود' });
  db.prepare('DELETE FROM shops WHERE id = ?').run(id);
  removeImageFile(shop.image);
  res.json({ ok: true });
});

// ---------- إدارة الأقسام ----------
app.get('/api/admin/categories', (req, res) => {
  res.json(db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM shops s WHERE s.category_id = c.id) AS shop_count
    FROM categories c ORDER BY c.sort_order, c.id
  `).all());
});

app.post('/api/admin/categories', (req, res) => {
  const name = clean(req.body?.name, 100);
  const singular = clean(req.body?.singular, 100);
  const icon = clean(req.body?.icon, 8) || '🏪';
  if (!name || !singular) return res.status(400).json({ error: 'اسم القسم واسم العنصر المفرد مطلوبان' });
  const next = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM categories').get().n;
  const info = db.prepare('INSERT INTO categories (name, singular, icon, sort_order) VALUES (?, ?, ?, ?)')
    .run(name, singular, icon, next);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.patch('/api/admin/categories/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const cur = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'القسم غير موجود' });
  const b = req.body || {};
  db.prepare(`UPDATE categories SET name=?, singular=?, icon=?, sort_order=?, active=? WHERE id=?`).run(
    clean(b.name, 100) || cur.name,
    clean(b.singular, 100) || cur.singular,
    clean(b.icon, 8) || cur.icon,
    Number.isInteger(parseInt(b.sort_order, 10)) ? parseInt(b.sort_order, 10) : cur.sort_order,
    b.active === undefined ? cur.active : (b.active ? 1 : 0),
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/categories/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const n = db.prepare('SELECT COUNT(*) AS c FROM shops WHERE category_id = ?').get(id).c;
  if (n > 0) {
    return res.status(409).json({ error: 'لا يمكن حذف قسم يحتوي على محلات. أوقفه بدلاً من حذفه' });
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- الملفات الثابتة ----------
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', fallthrough: false }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));

// ---------- معالج الأخطاء ----------
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'حدث خطأ في الخادم' });
});
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'غير موجود' });
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`سوق مأرب يعمل على المنفذ ${PORT}`);
});
