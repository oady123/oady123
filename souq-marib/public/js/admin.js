// لوحة إدارة سوق مأرب: مراجعة المحلات قبل النشر، والتحكم في المحلات والأقسام
(() => {
  const root = document.getElementById('root');
  const logoutBtn = document.getElementById('logoutBtn');
  const toastEl = document.getElementById('toast');
  const TOKEN_KEY = 'souqMaribAdminToken';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const state = { tab: 'pending', categories: [], filters: { status: '', category_id: '', q: '' } };

  function toast(msg, ms = 3000) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (toastEl.hidden = true), ms);
  }

  async function api(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) headers['x-admin-token'] = token;
    const res = await fetch(url, { ...opts, headers });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (res.status === 401 && !url.endsWith('/login')) {
      sessionStorage.removeItem(TOKEN_KEY);
      renderLogin('انتهت الجلسة، سجّل الدخول من جديد');
      throw new Error('unauthorized');
    }
    if (!res.ok) throw new Error((data && data.error) || 'تعذر إكمال الطلب');
    return data;
  }

  const statusLabel = { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض' };

  // ---------- تسجيل الدخول ----------
  function renderLogin(notice = '') {
    logoutBtn.hidden = true;
    root.innerHTML = `
      <section class="login-box">
        <h1>تسجيل دخول المدير</h1>
        ${notice ? `<p class="notice">${esc(notice)}</p>` : ''}
        <form id="loginForm" class="form">
          <label class="field">
            <span>كلمة المرور</span>
            <input name="password" type="password" required autocomplete="current-password" />
          </label>
          <p class="form-error" id="loginErr" hidden></p>
          <button class="btn btn-primary btn-block" type="submit">دخول</button>
        </form>
      </section>`;
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = e.target.password.value;
      try {
        const { token } = await api('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        sessionStorage.setItem(TOKEN_KEY, token);
        start();
      } catch (err) {
        const el = document.getElementById('loginErr');
        el.textContent = err.message;
        el.hidden = false;
      }
    });
  }

  // ---------- الهيكل العام ----------
  function shell(active) {
    logoutBtn.hidden = false;
    const tabs = [
      ['pending', 'بانتظار المراجعة'],
      ['shops', 'كل المحلات'],
      ['categories', 'الأقسام'],
    ];
    root.innerHTML = `
      <nav class="tabs" role="tablist">
        ${tabs.map(([k, t]) => `<button role="tab" data-tab="${k}" class="tab ${k === active ? 'active' : ''}">${t}</button>`).join('')}
      </nav>
      <div id="stats" class="stats"></div>
      <section id="panel"></section>`;
    root.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => { state.tab = b.dataset.tab; start(); }));
    loadStats();
  }

  async function loadStats() {
    try {
      const s = await api('/api/admin/stats');
      document.getElementById('stats').innerHTML = `
        <div class="stat"><b>${s.pending}</b><span>بانتظار المراجعة</span></div>
        <div class="stat"><b>${s.approved}</b><span>معتمد ومعروض</span></div>
        <div class="stat"><b>${s.hidden}</b><span>معتمد ومخفي</span></div>
        <div class="stat"><b>${s.rejected}</b><span>مرفوض</span></div>
        <div class="stat"><b>${s.categories}</b><span>قسم</span></div>`;
    } catch (_) {}
  }

  async function loadCategories() {
    state.categories = await api('/api/admin/categories');
    return state.categories;
  }

  // ---------- بطاقة محل في لوحة الإدارة ----------
  function shopRow(s) {
    return `
      <article class="admin-shop ${s.status}" data-id="${s.id}">
        <img class="thumb" src="/uploads/${encodeURIComponent(s.image)}" alt="" loading="lazy" />
        <div class="admin-shop-body">
          <div class="row-between">
            <h3>${esc(s.name)}</h3>
            <span class="badge badge-${s.status}">${statusLabel[s.status]}</span>
          </div>
          <p class="meta">${esc(s.category_name)} · 📞 <span dir="ltr">${esc(s.phone)}</span>${s.owner_name ? ' · ' + esc(s.owner_name) : ''}</p>
          ${s.address ? `<p class="meta">📍 ${esc(s.address)}</p>` : ''}
          ${s.lat != null ? `<p class="meta" dir="ltr">${s.lat}, ${s.lng}</p>` : ''}
          ${s.maps_url ? `<p class="meta"><a href="${esc(s.maps_url)}" target="_blank" rel="noopener">رابط الخريطة</a></p>` : ''}
          ${s.description ? `<p class="shop-desc">${esc(s.description)}</p>` : ''}
          <div class="actions">
            ${s.status !== 'approved' ? `<button class="btn btn-primary btn-sm" data-act="approve">✓ اعتماد ونشر</button>` : ''}
            ${s.status !== 'rejected' ? `<button class="btn btn-danger-ghost btn-sm" data-act="reject">رفض</button>` : ''}
            ${s.status === 'approved' ? `
              <label class="switch">
                <input type="checkbox" data-act="visibility" ${s.visible ? 'checked' : ''} />
                <span>${s.visible ? 'ظاهر' : 'مخفي'}</span>
              </label>` : ''}
            <button class="btn btn-ghost btn-sm" data-act="edit">تعديل</button>
            <button class="btn btn-danger-ghost btn-sm" data-act="delete">حذف</button>
          </div>
        </div>
      </article>`;
  }

  function bindShopActions(container, reload) {
    container.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.type === 'checkbox') return;
      const card = btn.closest('[data-id]');
      const id = card.dataset.id;
      const act = btn.dataset.act;
      try {
        if (act === 'approve') {
          await api(`/api/admin/shops/${id}/status`, json('POST', { status: 'approved' }));
          toast('تم اعتماد المحل ونشره');
        } else if (act === 'reject') {
          if (!confirm('رفض هذا المحل؟ لن يظهر في الدليل.')) return;
          await api(`/api/admin/shops/${id}/status`, json('POST', { status: 'rejected' }));
          toast('تم رفض المحل');
        } else if (act === 'delete') {
          if (!confirm('حذف هذا المحل نهائياً مع صورته؟')) return;
          await api(`/api/admin/shops/${id}`, { method: 'DELETE' });
          toast('تم الحذف');
        } else if (act === 'edit') {
          return openShopEditor(id, reload);
        }
        reload();
      } catch (err) { if (err.message !== 'unauthorized') toast(err.message); }
    });

    container.addEventListener('change', async (e) => {
      const cb = e.target.closest('input[data-act="visibility"]');
      if (!cb) return;
      const id = cb.closest('[data-id]').dataset.id;
      try {
        await api(`/api/admin/shops/${id}/visibility`, json('POST', { visible: cb.checked }));
        toast(cb.checked ? 'أصبح المحل ظاهراً' : 'تم إخفاء المحل');
        reload();
      } catch (err) { cb.checked = !cb.checked; toast(err.message); }
    });
  }

  function json(method, body) {
    return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  }

  // ---------- تبويب: بانتظار المراجعة ----------
  async function renderPending() {
    const panel = document.getElementById('panel');
    panel.innerHTML = '<div class="loader">جارِ التحميل…</div>';
    const list = await api('/api/admin/shops?status=pending');
    panel.innerHTML = `
      <h2>بانتظار المراجعة (${list.length})</h2>
      <p class="notice">راجع البيانات والصورة والموقع قبل الاعتماد. المحل المعتمد يظهر في الموقع فوراً.</p>
      <div class="admin-list">${list.length ? list.map(shopRow).join('') : '<div class="empty"><p>لا توجد طلبات جديدة.</p></div>'}</div>`;
    bindShopActions(panel, () => start());
  }

  // ---------- تبويب: كل المحلات ----------
  async function renderShops() {
    await loadCategories();
    const f = state.filters;
    const panel = document.getElementById('panel');
    panel.innerHTML = `
      <div class="filters">
        <input id="fq" type="search" placeholder="ابحث بالاسم أو الهاتف أو صاحب المحل" value="${esc(f.q)}" />
        <select id="fs">
          <option value="">كل الحالات</option>
          ${Object.entries(statusLabel).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <select id="fc">
          <option value="">كل الأقسام</option>
          ${state.categories.map((c) => `<option value="${c.id}" ${String(f.category_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" id="addShopBtn">+ إضافة محل</button>
      </div>
      <div id="shopList" class="admin-list"><div class="loader">جارِ التحميل…</div></div>`;

    const q = new URLSearchParams();
    if (f.status) q.set('status', f.status);
    if (f.category_id) q.set('category_id', f.category_id);
    if (f.q) q.set('q', f.q);
    const reload = () => renderShops();
    const list = await api('/api/admin/shops?' + q.toString());
    const listEl = document.getElementById('shopList');
    listEl.innerHTML = list.length ? list.map(shopRow).join('') : '<div class="empty"><p>لا توجد نتائج.</p></div>';
    bindShopActions(listEl, reload);

    let qTimer;
    document.getElementById('fq').addEventListener('input', (e) => {
      clearTimeout(qTimer);
      qTimer = setTimeout(() => { f.q = e.target.value.trim(); renderShops(); }, 350);
    });
    document.getElementById('fs').addEventListener('change', (e) => { f.status = e.target.value; renderShops(); });
    document.getElementById('fc').addEventListener('change', (e) => { f.category_id = e.target.value; renderShops(); });
    document.getElementById('addShopBtn').addEventListener('click', () => openShopEditor(null, reload));
  }

  // ---------- نموذج إضافة/تعديل محل (للمدير) ----------
  async function openShopEditor(id, onDone) {
    await loadCategories();
    let shop = null;
    if (id) {
      const list = await api('/api/admin/shops');
      shop = list.find((s) => String(s.id) === String(id));
      if (!shop) return toast('المحل غير موجود');
    }
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.innerHTML = `
      <form method="dialog" class="form modal-form" id="editorForm">
        <div class="row-between">
          <h2>${shop ? 'تعديل بيانات المحل' : 'إضافة محل جديد'}</h2>
          <button type="button" class="btn btn-ghost btn-sm" data-close>إغلاق</button>
        </div>
        <label class="field"><span>القسم</span>
          <select name="category_id" required>
            ${state.categories.map((c) => `<option value="${c.id}" ${shop && shop.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select></label>
        <label class="field"><span>اسم المحل *</span><input name="name" required maxlength="120" value="${esc(shop?.name)}" /></label>
        <label class="field"><span>صورة المحل ${shop ? '(اتركها فارغة للإبقاء على الحالية)' : '*'}</span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" ${shop ? '' : 'required'} />
          ${shop ? `<img class="preview" src="/uploads/${encodeURIComponent(shop.image)}" alt="" />` : ''}
        </label>
        <label class="field"><span>وصف مختصر</span><textarea name="description" rows="3" maxlength="1000">${esc(shop?.description)}</textarea></label>
        <label class="field"><span>صاحب المحل</span><input name="owner_name" maxlength="120" value="${esc(shop?.owner_name)}" /></label>
        <label class="field"><span>رقم الهاتف *</span><input name="phone" type="tel" required maxlength="30" dir="ltr" value="${esc(shop?.phone)}" /></label>
        <label class="field"><span>العنوان</span><textarea name="address" rows="2" maxlength="300">${esc(shop?.address)}</textarea></label>
        <div class="grid-2">
          <label class="field"><span>خط العرض (lat)</span><input name="lat" dir="ltr" value="${shop?.lat ?? ''}" /></label>
          <label class="field"><span>خط الطول (lng)</span><input name="lng" dir="ltr" value="${shop?.lng ?? ''}" /></label>
        </div>
        <label class="field"><span>رابط خرائط Google</span><input name="maps_url" type="url" dir="ltr" maxlength="500" value="${esc(shop?.maps_url)}" /></label>
        ${shop ? `
        <label class="field"><span>الحالة</span>
          <select name="status">
            ${Object.entries(statusLabel).map(([k, v]) => `<option value="${k}" ${shop.status === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select></label>
        <label class="check"><input type="checkbox" name="visible" ${shop.visible ? 'checked' : ''} /> ظاهر في الموقع</label>` : ''}
        <p class="form-error" id="editorErr" hidden></p>
        <button class="btn btn-primary btn-block" type="submit">${shop ? 'حفظ التعديلات' : 'حفظ وإضافة المحل'}</button>
      </form>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());

    dlg.querySelector('#editorForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const fd = new FormData(form);
      if (!shop) {
        fd.delete('status');
      } else {
        fd.set('visible', form.elements.visible?.checked ? 'true' : 'false');
      }
      const file = form.elements.image.files[0];
      if (!file) fd.delete('image');
      try {
        await api(shop ? `/api/admin/shops/${id}` : '/api/admin/shops', {
          // المحل الجديد من المدير يُعتمد مباشرة، والتعديل يتم على المحل نفسه
          method: shop ? 'PATCH' : 'POST',
          body: fd,
        });
        toast(shop ? 'تم حفظ التعديلات' : 'تمت إضافة المحل');
        dlg.close();
        onDone && onDone();
      } catch (err) {
        if (err.message === 'unauthorized') return dlg.close();
        const el = document.getElementById('editorErr');
        el.textContent = err.message;
        el.hidden = false;
      }
    });
  }

  // ---------- تبويب: الأقسام ----------
  async function renderCategories() {
    await loadCategories();
    const panel = document.getElementById('panel');
    panel.innerHTML = `
      <h2>الأقسام</h2>
      <form id="newCat" class="form inline-form">
        <input name="icon" placeholder="🏪" maxlength="8" class="icon-input" aria-label="الأيقونة" />
        <input name="name" placeholder="اسم القسم، مثال: الحلويات" required maxlength="100" />
        <input name="singular" placeholder="اسم العنصر، مثال: محل حلويات" required maxlength="100" />
        <button class="btn btn-primary btn-sm" type="submit">+ إضافة قسم</button>
      </form>
      <div class="cat-admin-list">
        ${state.categories.map((c) => `
          <div class="cat-admin ${c.active ? '' : 'inactive'}" data-id="${c.id}">
            <input class="icon-input" data-f="icon" value="${esc(c.icon)}" maxlength="8" aria-label="الأيقونة" />
            <input data-f="name" value="${esc(c.name)}" aria-label="اسم القسم" />
            <input data-f="singular" value="${esc(c.singular)}" aria-label="اسم العنصر المفرد" />
            <input class="order-input" data-f="sort_order" type="number" value="${c.sort_order}" aria-label="الترتيب" />
            <span class="meta">${c.shop_count} محل</span>
            <label class="check"><input type="checkbox" data-f="active" ${c.active ? 'checked' : ''} /> مفعّل</label>
            <button class="btn btn-primary btn-sm" data-save>حفظ</button>
            <button class="btn btn-danger-ghost btn-sm" data-del>حذف</button>
          </div>`).join('')}
      </div>
      <p class="meta">الأقسام المفعّلة فقط تظهر للزوار. القسم الذي يحتوي على محلات لا يمكن حذفه، أوقفه بدلاً من ذلك.</p>`;

    document.getElementById('newCat').addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      try {
        await api('/api/admin/categories', json('POST', d));
        toast('تمت إضافة القسم');
        renderCategories();
      } catch (err) { if (err.message !== 'unauthorized') toast(err.message); }
    });

    panel.querySelectorAll('.cat-admin').forEach((row) => {
      const id = row.dataset.id;
      row.querySelector('[data-save]').addEventListener('click', async () => {
        const body = {};
        row.querySelectorAll('[data-f]').forEach((el) => {
          body[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
        });
        try {
          await api(`/api/admin/categories/${id}`, json('PATCH', body));
          toast('تم حفظ القسم');
          renderCategories();
        } catch (err) { if (err.message !== 'unauthorized') toast(err.message); }
      });
      row.querySelector('[data-del]').addEventListener('click', async () => {
        if (!confirm('حذف هذا القسم نهائياً؟')) return;
        try {
          await api(`/api/admin/categories/${id}`, { method: 'DELETE' });
          toast('تم حذف القسم');
          renderCategories();
        } catch (err) { if (err.message !== 'unauthorized') toast(err.message); }
      });
    });
  }

  // ---------- التشغيل ----------
  async function start() {
    if (!sessionStorage.getItem(TOKEN_KEY)) return renderLogin();
    try {
      shell(state.tab);
      if (state.tab === 'pending') await renderPending();
      else if (state.tab === 'shops') await renderShops();
      else await renderCategories();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        document.getElementById('panel').innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`;
      }
    }
  }

  logoutBtn.addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch (_) {}
    sessionStorage.removeItem(TOKEN_KEY);
    renderLogin();
  });

  start();
})();
