// الواجهة العامة لسوق مأرب: الأقسام، المحلات، وإضافة محل جديد
(() => {
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  // ---------- أدوات ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function toast(msg, ms = 3200) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (toastEl.hidden = true), ms);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, opts);
    let data = null;
    try { data = await res.json(); } catch (_) { /* ليس JSON */ }
    if (!res.ok) throw new Error((data && data.error) || 'تعذر إكمال الطلب');
    return data;
  }

  // رقم واتساب: إزالة الرموز، وإضافة رمز اليمن عند الحاجة
  function whatsappNumber(phone) {
    let d = String(phone).replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    else if (d.startsWith('0')) d = '967' + d.slice(1);
    else if (!d.startsWith('967') && d.length <= 9) d = '967' + d;
    return d;
  }

  function mapLink(shop) {
    if (shop.maps_url) return shop.maps_url;
    if (shop.lat != null && shop.lng != null) {
      return `https://www.google.com/maps/search/?api=1&query=${shop.lat},${shop.lng}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.address || shop.name + ' مأرب')}`;
  }

  // ---------- الصفحة الرئيسية ----------
  async function renderHome() {
    app.innerHTML = '<div class="loader">جارِ التحميل…</div>';
    const cats = await api('/api/categories');
    app.innerHTML = `
      <section class="hero">
        <h1>أهلاً بك في سوق مأرب</h1>
        <p>اختر القسم الذي تبحث عنه، وتعرّف على المحلات ومواقعها وأرقام التواصل معها.</p>
      </section>
      <nav class="cat-grid" aria-label="أقسام المحلات">
        ${cats.map((c) => `
          <a class="cat-card" href="#/c/${c.id}">
            <span class="cat-icon" aria-hidden="true">${esc(c.icon)}</span>
            <span class="cat-name">${esc(c.name)}</span>
            <span class="cat-count">${c.shop_count} محل</span>
          </a>`).join('')}
      </nav>`;
  }

  // ---------- صفحة القسم ----------
  async function renderCategory(id) {
    app.innerHTML = '<div class="loader">جارِ التحميل…</div>';
    const { category, shops } = await api(`/api/categories/${id}/shops`);
    document.title = `${category.name} · سوق مأرب`;
    app.innerHTML = `
      <div class="page-head">
        <a href="#/" class="back" aria-label="رجوع">‹ الرئيسية</a>
        <h1><span aria-hidden="true">${esc(category.icon)}</span> ${esc(category.name)}</h1>
      </div>
      <a class="btn btn-primary btn-block" href="#/c/${id}/new">إضافة ${esc(category.singular)} جديدة</a>
      <div class="shop-list">
        ${shops.length ? shops.map(shopCard).join('') : `
          <div class="empty">
            <p>لا توجد محلات معروضة في هذا القسم حتى الآن.</p>
            <p>كن أول من يضيف ${esc(category.singular)}!</p>
          </div>`}
      </div>`;
  }

  function shopCard(s) {
    const wa = `https://wa.me/${whatsappNumber(s.phone)}`;
    return `
      <article class="shop-card">
        <img class="shop-img" src="/uploads/${encodeURIComponent(s.image)}" alt="صورة ${esc(s.name)}" loading="lazy" />
        <div class="shop-body">
          <h2>${esc(s.name)}</h2>
          ${s.description ? `<p class="shop-desc">${esc(s.description)}</p>` : ''}
          ${s.owner_name ? `<p class="meta">صاحب المحل: ${esc(s.owner_name)}</p>` : ''}
          ${s.address ? `<p class="meta">📍 ${esc(s.address)}</p>` : ''}
          <div class="actions">
            <a class="btn btn-primary btn-sm" href="tel:${esc(s.phone)}">📞 اتصال</a>
            <a class="btn btn-wa btn-sm" href="${wa}" target="_blank" rel="noopener">واتساب</a>
            <a class="btn btn-ghost btn-sm" href="${esc(mapLink(s))}" target="_blank" rel="noopener">الموقع على الخريطة</a>
          </div>
        </div>
      </article>`;
  }

  // ---------- نموذج إضافة محل ----------
  async function renderNewShop(catId) {
    const cats = await api('/api/categories');
    const cat = cats.find((c) => String(c.id) === String(catId));
    if (!cat) return (location.hash = '#/');
    document.title = `إضافة ${cat.singular} · سوق مأرب`;

    app.innerHTML = `
      <div class="page-head">
        <a href="#/c/${catId}" class="back">‹ رجوع</a>
        <h1>إضافة ${esc(cat.singular)} جديدة</h1>
      </div>
      <p class="notice">تُراجع الإدارة كل محل قبل نشره، وسيظهر في الدليل بعد الموافقة.</p>

      <form id="shopForm" class="form" novalidate>
        <input type="hidden" name="category_id" value="${catId}" />
        <input type="hidden" name="lat" />
        <input type="hidden" name="lng" />
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true" />

        <label class="field">
          <span>اسم ${esc(cat.singular)} <b class="req">*</b></span>
          <input name="name" maxlength="120" required autocomplete="off" />
        </label>

        <label class="field">
          <span>صورة ${esc(cat.singular)} <b class="req">*</b></span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required />
          <small>JPG أو PNG أو WebP، بحد أقصى 5 ميغابايت</small>
          <img id="preview" class="preview" alt="" hidden />
        </label>

        <label class="field">
          <span>وصف مختصر</span>
          <textarea name="description" rows="3" maxlength="1000" placeholder="مثال: بقالة تفتح حتى الساعة 12 ليلاً"></textarea>
        </label>

        <label class="field">
          <span>اسم صاحب ${esc(cat.singular)} <small>(اختياري)</small></span>
          <input name="owner_name" maxlength="120" />
        </label>

        <label class="field">
          <span>رقم الهاتف <b class="req">*</b></span>
          <input name="phone" type="tel" inputmode="tel" maxlength="30" placeholder="77xxxxxxx" required />
        </label>

        <fieldset class="field location">
          <legend>موقع ${esc(cat.singular)}</legend>
          <button type="button" id="geoBtn" class="btn btn-ghost btn-block">📍 تحديد موقعي الحالي</button>
          <p id="geoStatus" class="meta" aria-live="polite"></p>
          <label class="field">
            <span>أو اكتب العنوان يدوياً</span>
            <textarea name="address" rows="2" maxlength="300" placeholder="مثال: شارع الزراعة، بجوار مسجد ..."></textarea>
          </label>
        </fieldset>

        <label class="field">
          <span>رابط الموقع من خرائط Google <small>(اختياري)</small></span>
          <input name="maps_url" type="url" inputmode="url" maxlength="500" placeholder="https://maps.app.goo.gl/..." />
        </label>

        <p class="form-error" id="formError" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="submitBtn">حفظ وإضافة ${esc(cat.singular)}</button>
      </form>`;

    const form = document.getElementById('shopForm');
    const fileInput = form.elements.image;
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      const prev = document.getElementById('preview');
      if (!f) { prev.hidden = true; return; }
      prev.src = URL.createObjectURL(f);
      prev.hidden = false;
    });

    const geoBtn = document.getElementById('geoBtn');
    const geoStatus = document.getElementById('geoStatus');
    geoBtn.addEventListener('click', () => {
      if (!navigator.geolocation) { geoStatus.textContent = 'المتصفح لا يدعم تحديد الموقع'; return; }
      geoStatus.textContent = 'جارِ تحديد الموقع…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          form.elements.lat.value = pos.coords.latitude.toFixed(6);
          form.elements.lng.value = pos.coords.longitude.toFixed(6);
          geoStatus.textContent = `تم تحديد الموقع ✓ (${form.elements.lat.value}، ${form.elements.lng.value})`;
        },
        () => { geoStatus.textContent = 'تعذر تحديد الموقع. اكتب العنوان يدوياً أو فعّل إذن الموقع'; },
        { enableHighAccuracy: true, timeout: 15000 }
      );
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('formError');
      errBox.hidden = true;
      if (form.elements.website.value) return; // حقل مصيدة للروبوتات

      const fd = new FormData(form);
      const file = fileInput.files[0];
      if (!fd.get('name')?.trim()) return showErr('أدخل اسم المحل');
      if (!file) return showErr('ارفع صورة المحل');
      if (file.size > 5 * 1024 * 1024) return showErr('حجم الصورة يجب ألا يتجاوز 5 ميغابايت');
      const phone = String(fd.get('phone') || '').replace(/\D/g, '');
      if (phone.length < 7) return showErr('أدخل رقم هاتف صحيحاً');
      if (!fd.get('address')?.trim() && !fd.get('lat') && !fd.get('maps_url')) {
        return showErr('حدد موقع المحل أو اكتب عنوانه أو أضف رابط الخريطة');
      }
      fd.delete('website');

      const btn = document.getElementById('submitBtn');
      btn.disabled = true;
      btn.textContent = 'جارِ الحفظ…';
      try {
        const r = await api('/api/shops', { method: 'POST', body: fd });
        toast(r.message);
        location.hash = `#/c/${catId}`;
      } catch (err) {
        showErr(err.message);
        btn.disabled = false;
        btn.textContent = `حفظ وإضافة ${cat.singular}`;
      }

      function showErr(msg) {
        errBox.textContent = msg;
        errBox.hidden = false;
        errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  // ---------- التوجيه ----------
  async function route() {
    const hash = location.hash.replace(/^#/, '') || '/';
    window.scrollTo(0, 0);
    document.title = 'سوق مأرب';
    try {
      let m;
      if ((m = hash.match(/^\/c\/(\d+)\/new$/))) await renderNewShop(m[1]);
      else if ((m = hash.match(/^\/c\/(\d+)$/))) await renderCategory(m[1]);
      else await renderHome();
    } catch (err) {
      app.innerHTML = `<div class="empty"><p>${esc(err.message)}</p><a class="btn btn-ghost" href="#/">العودة للرئيسية</a></div>`;
    }
  }

  window.addEventListener('hashchange', route);
  route();

  // ---------- تثبيت PWA ----------
  let deferredPrompt = null;
  const installBtn = document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => (installBtn.hidden = true));

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
