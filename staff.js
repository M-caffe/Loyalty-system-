const $ = (id) => document.getElementById(id);

let activeBranch = null;
let activeRole = null;
let activePhone = null;
let unsubscribe = null;

function normalizePhone(raw) {
  let p = String(raw).trim().replace(/[\s\-()]/g, '');
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('966')) p = p.slice(3);
  else if (p.startsWith('0')) p = p.slice(1);
  return '966' + p;
}

function isValidPhone(raw) {
  return /^9665\d{8}$/.test(normalizePhone(raw));
}

const SESSION_KEY = 'mcaffe_staff_session';

const STAFF_BY_PHONE = {};
Object.entries(STAFF).forEach(([branch, phone]) => {
  STAFF_BY_PHONE[normalizePhone(phone)] = { role: branch, branch };
});
STAFF_BY_PHONE[normalizePhone(ADMIN_PHONE)] = { role: 'all', branch: null };

function getSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return null;
    if (s.role === 'all') {
      if (s.branch && BRANCHES[s.branch]) return s;
      return { role: 'all', phone: s.phone, branch: null, at: s.at };
    }
    if (s.role && STAFF[s.role]) return s;
    return null;
  } catch (err) {
    return null;
  }
}

function saveSession(role, phone, branch) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ role, phone, branch, at: Date.now() }));
}

function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) =>
    s.classList.toggle('active', s.id === 'screen-' + id)
  );
}

function updateRoleUI() {
  const isAdmin = activeRole === 'all';
  $('btn-change-branch').classList.toggle('hidden', !isAdmin);
}

function startDashboard(branch, role) {
  activeBranch = branch;
  activeRole = role === undefined ? activeRole : role;
  const label = BRANCHES[branch] || branch;
  $('dash-branch').textContent = label;
  $('branch-chip').textContent = '📍 ' + label;
  $('branch-chip').classList.remove('hidden');
  updateRoleUI();
  showScreen('dashboard');
  subscribe();
}

function showBranchSelect() {
  const list = $('branch-options');
  list.innerHTML = '';
  Object.entries(BRANCHES).forEach(([key, label]) => {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.textContent = label;
    btn.addEventListener('click', () => {
      saveSession('all', activePhone, key);
      startDashboard(key, 'all');
    });
    list.appendChild(btn);
  });
  showScreen('select');
}

function subscribe() {
  if (unsubscribe) unsubscribe();

  const q = db.collection('requests')
    .where('branch', '==', activeBranch)
    .where('status', '==', 'pending')
    .orderBy('createdAt', 'desc');

  unsubscribe = q.onSnapshot(
    renderRequests,
    (err) => {
      console.error(err);
      const msg = err && err.message ? err.message : '';
      if (msg.includes('index') || msg.includes('FAILED_PRECONDITION')) {
        showIndexError(msg);
      } else {
        toast('حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.');
      }
    }
  );
}

let toastTimer;
function toast(msg, type) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show ' + (type || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

function setBusy(btn, busy, busyText) {
  if (busy) {
    btn.dataset.original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = busyText;
  } else {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.original || btn.innerHTML;
  }
}

function formatPhone(phone) {
  const p = String(phone);
  if (p.startsWith('966')) return '0' + p.slice(3);
  return p;
}

function formatTime(ts) {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return new Intl.DateTimeFormat('ar', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function renderRequests(snapshot) {
  const list = $('requests-list');
  const empty = $('empty-state');

  const docs = [];
  snapshot.forEach((doc) => docs.push(doc));

  if (!docs.length) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  const rows = await Promise.all(docs.map(async (doc) => {
    const d = doc.data();
    let cust = null;
    let rewardAvailable = false;
    if (d.customerId) {
      try {
        const cs = await db.collection('customers').doc(d.customerId).get();
        if (cs.exists) cust = cs.data();
        const rs = await db.collection('rewards').where('customerId', '==', d.customerId).get();
        rewardAvailable = rs.docs.some((x) => x.data().status === 'available');
      } catch (err) {}
    }
    return { id: doc.id, d, cust, rewardAvailable };
  }));

  list.innerHTML = '';
  rows.forEach(({ id, d, cust, rewardAvailable }) => {
    const visits = cust && typeof cust.visits === 'number' ? cust.visits : (typeof d.visits === 'number' ? d.visits : 0);

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-badge">🔔 طلب جديد</div>
      <div class="card-name">${escapeHtml(d.name)}</div>
      <div class="card-row">📱 <span dir="ltr">${escapeHtml(formatPhone(d.phone))}</span></div>
      <div class="card-row">☕ الزيارات: <strong>${visits % REWARD_EVERY} / ${REWARD_EVERY}</strong></div>
      <div class="card-row reward-avail ${rewardAvailable ? '' : 'hidden'}">🎁 كوب مجاني متاح</div>
      <div class="card-row">📍 ${escapeHtml(d.branchName || BRANCHES[d.branch] || d.branch)}</div>
      <div class="card-row">🕐 ${formatTime(d.createdAt)}</div>
      <button class="btn btn-primary btn-register" data-id="${id}">تسجيل الزيارة</button>
      <button class="btn btn-redeem ${rewardAvailable ? '' : 'hidden'}" data-id="${id}">🎁 تسليم كوب</button>
      <button class="btn-cancel" data-id="${id}">إلغاء الطلب</button>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('.btn-register').forEach((btn) =>
    btn.addEventListener('click', () => registerVisit(btn))
  );
  list.querySelectorAll('.btn-redeem').forEach((btn) =>
    btn.addEventListener('click', () => redeemReward(btn))
  );
  list.querySelectorAll('.btn-cancel').forEach((btn) =>
    btn.addEventListener('click', () => cancelRequest(btn))
  );
}

async function registerVisit(btn) {
  const id = btn.dataset.id;
  setBusy(btn, true, 'جاري التسجيل...');

  let name = '';
  let prevShown = 0;
  let nextShown = 0;
  let rewardCreated = false;

  try {
    const reqRef = db.collection('requests').doc(id);
    const ts = firebase.firestore.FieldValue.serverTimestamp();

    await db.runTransaction(async (tr) => {
      rewardCreated = false;

      const reqSnap = await tr.get(reqRef);
      if (!reqSnap.exists) throw new Error('الطلب غير موجود');
      const req = reqSnap.data();
      if (req.status !== 'pending') throw new Error('تمت معالجة هذا الطلب مسبقًا');
      name = req.name;

      const custRef = db.collection('customers').doc(req.customerId);
      const custSnap = await tr.get(custRef);
      if (!custSnap.exists) throw new Error('العميل غير موجود');
      const prev = typeof custSnap.data().visits === 'number' ? custSnap.data().visits : 0;
      const next = prev + 1;

      if (next % REWARD_EVERY === 0) {
        const rwRef = db.collection('rewards').doc(req.customerId);
        const rwSnap = await tr.get(rwRef);
        if (!rwSnap.exists || rwSnap.data().status !== 'available') {
          rewardCreated = true;
          tr.set(rwRef, {
            customerId: req.customerId,
            status: 'available',
            createdAt: ts,
            branch: req.branch,
            notificationShown: false
          });
        }
      }

      prevShown = prev;
      nextShown = next;

      tr.update(custRef, { visits: next, updatedAt: ts });
      tr.update(reqRef, {
        status: 'completed',
        completedAt: ts,
        previousVisits: prev,
        newVisits: next
      });
    });

    showSuccess(name, prevShown % REWARD_EVERY, nextShown % REWARD_EVERY, rewardCreated);
  } catch (err) {
    console.error(err);
    toast(errText(err));
  } finally {
    setBusy(btn, false);
  }
}

async function cancelRequest(btn) {
  const id = btn.dataset.id;
  if (!confirm('هل تريد إلغاء هذا الطلب؟')) return;

  setBusy(btn, true, 'جاري الإلغاء...');
  try {
    await db.collection('requests').doc(id).update({
      status: 'cancelled',
      cancelledAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    toast('تم إلغاء الطلب', 'success');
  } catch (err) {
    console.error(err);
    toast(errText(err));
  } finally {
    setBusy(btn, false);
  }
}

let pendingRedeem = null;

async function refreshList() {
  if (!activeBranch) return;
  try {
    const q = db.collection('requests')
      .where('branch', '==', activeBranch)
      .where('status', '==', 'pending')
      .orderBy('createdAt', 'desc');
    const snap = await q.get();
    await renderRequests(snap);
  } catch (err) {
    console.error(err);
  }
}

async function redeemReward(btn) {
  const id = btn.dataset.id;
  try {
    const reqSnap = await db.collection('requests').doc(id).get();
    if (!reqSnap.exists) return toast('الطلب غير موجود');
    const req = reqSnap.data();

    const rwSnap = await db.collection('rewards').where('customerId', '==', req.customerId).get();
    const hasAvailable = rwSnap.docs.some((doc) => doc.data().status === 'available');
    if (!hasAvailable) return toast('لا توجد مكافأة متاحة لهذا العميل');

    pendingRedeem = { customerId: req.customerId, name: req.name };
    $('redeem-name').textContent = req.name;
    $('redeem-modal').classList.remove('hidden');
  } catch (err) {
    console.error(err);
    toast(errText(err));
  }
}

async function confirmRedeem() {
  if (!pendingRedeem) return;
  const { customerId, name } = pendingRedeem;
  const btnConfirm = $('btn-redeem-confirm');
  setBusy(btnConfirm, true, 'جاري التسليم...');

  try {
    const rwSnap = await db.collection('rewards').where('customerId', '==', customerId).get();
    const avail = [];
    rwSnap.forEach((doc) => {
      if (doc.data().status === 'available') avail.push(doc.id);
    });
    if (!avail.length) {
      toast('لا توجد مكافأة متاحة لهذا العميل');
      return;
    }

    const ts = firebase.firestore.FieldValue.serverTimestamp();
    const batch = db.batch();
    avail.forEach((rid) =>
      batch.update(db.collection('rewards').doc(rid), { status: 'redeemed', redeemedAt: ts })
    );

    await batch.commit();
    toast('تم تسليم الكوب المجاني لـ ' + name, 'success');
    $('redeem-modal').classList.add('hidden');
    pendingRedeem = null;
    refreshList();
  } catch (err) {
    console.error(err);
    toast(errText(err));
  } finally {
    setBusy(btnConfirm, false);
  }
}

function errText(err) {
  const msg = err && err.message ? err.message : '';
  if (!msg) return 'حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.';
  if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
    return 'خطأ في الصلاحيات. تأكد من نشر قواعد الأمان (firestore.rules) في Firebase Console.';
  }
  return msg.replace(/^Error:\s*/, '').slice(0, 120);
}

function showSuccess(name, previous, newVisits, rewardCreated) {
  $('modal-name').textContent = name;
  $('modal-prev').textContent = previous;
  $('modal-now').textContent = newVisits;
  $('modal-reward').classList.toggle('hidden', !rewardCreated);
  $('success-modal').classList.remove('hidden');
}

function showIndexError(errMsg) {
  const m = errMsg.match(/https:\/\/console\.firebase\.google\.com\/[^\s"'<>]+/);
  const link = m ? m[0] : null;
  const btn = $('index-link');
  if (link) {
    btn.href = link;
    btn.textContent = 'إنشاء الفهرس في Firebase';
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }
  $('index-modal').classList.remove('hidden');
}

function staffLogin() {
  const raw = $('staff-phone').value.trim();
  if (!isValidPhone(raw)) return toast('رقم الجوال غير صحيح. مثال: 0501234567');

  const phone = normalizePhone(raw);
  const entry = STAFF_BY_PHONE[phone];
  if (!entry) return toast('رقم الجوال غير مصرح به للدخول');

  activePhone = phone;
  if (entry.role === 'all') {
    saveSession('all', phone, null);
    activeRole = 'all';
    showBranchSelect();
  } else {
    saveSession(entry.role, phone, entry.role);
    startDashboard(entry.role, entry.role);
  }
}

function staffLogout() {
  clearSession();
  if (unsubscribe) unsubscribe();
  activeBranch = null;
  activeRole = null;
  activePhone = null;
  $('staff-phone').value = '';
  showScreen('login');
}

const session = getSession();
if (session) {
  activePhone = session.phone;
  if (session.branch && BRANCHES[session.branch]) {
    startDashboard(session.branch, session.role);
  } else if (session.role === 'all') {
    activeRole = 'all';
    showBranchSelect();
  } else {
    showScreen('login');
  }
} else {
  showScreen('login');
}

$('btn-staff-login').addEventListener('click', staffLogin);

$('staff-phone').addEventListener('keydown', (e) => {
  if (e.key === 'OK' || e.key === 'Enter') {
    staffLogin();
  }
});

$('btn-logout').addEventListener('click', staffLogout);
$('btn-logout-select').addEventListener('click', staffLogout);
$('btn-change-branch').addEventListener('click', showBranchSelect);

$('modal-close').addEventListener('click', () => {
  $('success-modal').classList.add('hidden');
});

$('index-close').addEventListener('click', () => {
  $('index-modal').classList.add('hidden');
});

$('btn-redeem-confirm').addEventListener('click', confirmRedeem);
$('btn-redeem-cancel').addEventListener('click', () => {
  $('redeem-modal').classList.add('hidden');
  pendingRedeem = null;
});
