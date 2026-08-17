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

const urlParams = new URLSearchParams(window.location.search);
const branchKey = urlParams.get('branch') || DEFAULT_BRANCH;
const branchName = BRANCHES[branchKey] || BRANCHES[DEFAULT_BRANCH];

const $ = (id) => document.getElementById(id);
const screens = Array.from(document.querySelectorAll('.screen'));

let currentCustomer = null;
let justRegistered = false;

function showScreen(id) {
  screens.forEach((s) => s.classList.toggle('active', s.id === 'screen-' + id));
  window.scrollTo(0, 0);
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

async function findCustomer(phone) {
  const snap = await db.collection('customers')
    .where('phone', '==', phone)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

async function hasPendingRequest(customerId) {
  const snap = await db.collection('requests')
    .where('customerId', '==', customerId)
    .where('status', '==', 'pending')
    .limit(1)
    .get();
  return !snap.empty;
}

function renderCustomer() {
  $('customer-name').textContent = 'أهلاً ' + currentCustomer.name;
  $('customer-visits').textContent = currentCustomer.visits % REWARD_EVERY;
  $('visits-word').textContent = 'من ' + REWARD_EVERY;
  $('customer-branch').textContent = branchName;
  $('reg-success').classList.toggle('hidden', !justRegistered);
  $('reg-title').classList.toggle('hidden', !justRegistered);
  $('customer-greeting').classList.toggle('hidden', justRegistered);
  $('visits-label').textContent = justRegistered ? 'عدد زياراتك الحالية' : 'عدد زياراتك';
}

function renderSent() {
  $('sent-name').textContent = currentCustomer.name;
  $('sent-visits').textContent = (currentCustomer.visits % REWARD_EVERY) + ' من ' + REWARD_EVERY + ' زيارة';
}

async function registerCustomer() {
  const name = $('new-name').value.trim();
  const rawPhone = $('new-phone').value.trim();

  if (!name) return toast('يرجى إدخال الاسم');
  if (!isValidPhone(rawPhone)) return toast('رقم الجوال غير صحيح. مثال: 0501234567');

  const phone = normalizePhone(rawPhone);
  const btn = $('btn-register');
  setBusy(btn, true, 'جاري التسجيل...');

  try {
    const existing = await findCustomer(phone);
    if (existing) {
      $('exist-phone').value = rawPhone;
      $('new-existing-note').classList.remove('hidden');
      toast('هذا الرقم مسجل مسبقًا');
      return;
    }

    const docRef = await db.collection('customers').add({
      name,
      phone,
      visits: 0,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    currentCustomer = { id: docRef.id, name, phone, visits: 0 };
    justRegistered = true;
    renderCustomer();
    showScreen('customer');
    refreshRewards();
  } catch (err) {
    console.error(err);
    toast('حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.');
  } finally {
    setBusy(btn, false);
  }
}

async function continueCustomer() {
  const rawPhone = $('exist-phone').value.trim();

  if (!isValidPhone(rawPhone)) return toast('رقم الجوال غير صحيح. مثال: 0501234567');

  const btn = $('btn-continue');
  setBusy(btn, true, 'جاري البحث...');

  try {
    const customer = await findCustomer(normalizePhone(rawPhone));
    if (!customer) {
      showScreen('notfound');
      return;
    }
    currentCustomer = customer;
    justRegistered = false;
    renderCustomer();
    showScreen('customer');
    refreshRewards();
  } catch (err) {
    console.error(err);
    toast('حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.');
  } finally {
    setBusy(btn, false);
  }
}

async function sendRequest() {
  const btn = $('btn-send');
  setBusy(btn, true, 'جاري الإرسال...');

  try {
    if (await hasPendingRequest(currentCustomer.id)) {
      showScreen('duplicate');
      return;
    }

    await db.collection('requests').add({
      customerId: currentCustomer.id,
      name: currentCustomer.name,
      phone: currentCustomer.phone,
      visits: currentCustomer.visits,
      branch: branchKey,
      branchName,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    renderSent();
    showScreen('sent');
  } catch (err) {
    console.error(err);
    toast('حدث خطأ في الاتصال. يرجى المحاولة مرة أخرى.');
  } finally {
    setBusy(btn, false);
  }
}

let confettiAnim = null;

async function refreshRewards() {
  if (!currentCustomer || !currentCustomer.id) return;
  try {
    const snap = await db.collection('rewards')
      .where('customerId', '==', currentCustomer.id)
      .get();
    const avail = [];
    const unNotified = [];
    snap.forEach((doc) => {
      const r = doc.data();
      if (r.status === 'available') {
        avail.push(doc.id);
        if (!r.notificationShown) unNotified.push(doc.id);
      }
    });

    const card = $('reward-card');
    if (avail.length) {
      card.classList.remove('hidden');
      $('reward-line').textContent = 'لديك كوب قهوة مجاني ☕';
      $('reward-sub').textContent = 'يمكنك استخدام مكافأتك في أي زيارة قادمة. اطلبها من الموظف.';
    } else {
      card.classList.add('hidden');
    }

    if (!unNotified.length) return;
    showRewardModal();
    const batch = db.batch();
    unNotified.forEach((rid) =>
      batch.update(db.collection('rewards').doc(rid), { notificationShown: true })
    );
    batch.commit().catch((err) => console.error(err));
  } catch (err) {
    console.error(err);
  }
}

function showRewardModal() {
  if (!currentCustomer) return;
  $('rw-name').textContent = currentCustomer.name;
  $('rw-trigger').textContent = 'أكملت ' + REWARD_EVERY + ' زيارة';
  $('reward-modal').classList.remove('hidden');
  burstConfetti();
}

function burstConfetti() {
  const canvas = $('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => {
    canvas.width = innerWidth * DPR;
    canvas.height = innerHeight * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const COLORS = ['#4D7E7D', '#D2CBBE', '#525233', '#20251F', '#FFFFFF'];
  const parts = [];
  for (let i = 0; i < 130; i++) {
    parts.push({
      x: Math.random() * innerWidth,
      y: -30 - Math.random() * innerHeight * 0.6,
      w: 6 + Math.random() * 6,
      h: 9 + Math.random() * 7,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      vy: 2.2 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 2.2,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.22
    });
  }

  if (confettiAnim) cancelAnimationFrame(confettiAnim);
  const start = performance.now();
  const DURATION = 3000;

  const frame = (now) => {
    const t = now - start;
    if (t > DURATION) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      confettiAnim = null;
      return;
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach((p) => {
      p.y += p.vy;
      p.x += p.vx + Math.sin((p.y + p.rot) * 0.05) * 0.9;
      p.rot += p.vr;
      if (p.y > innerHeight) { p.y = -30; p.x = Math.random() * innerWidth; }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    confettiAnim = requestAnimationFrame(frame);
  };
  confettiAnim = requestAnimationFrame(frame);
}

$('btn-new').addEventListener('click', () => {
  $('new-existing-note').classList.add('hidden');
  showScreen('new');
});

$('btn-existing').addEventListener('click', () => showScreen('existing'));
$('btn-register').addEventListener('click', registerCustomer);
$('btn-continue').addEventListener('click', continueCustomer);
$('btn-send').addEventListener('click', sendRequest);

$('btn-goto-new').addEventListener('click', () => {
  $('new-existing-note').classList.add('hidden');
  showScreen('new');
});

$('btn-use-existing').addEventListener('click', () => showScreen('existing'));

$('btn-done').addEventListener('click', () => {
  currentCustomer = null;
  justRegistered = false;
  showScreen('home');
});

$('btn-duplicate-ok').addEventListener('click', () => showScreen('home'));

$('btn-reward-ok').addEventListener('click', () => {
  if (confettiAnim) {
    cancelAnimationFrame(confettiAnim);
    confettiAnim = null;
  }
  $('reward-modal').classList.add('hidden');
});

document.querySelectorAll('[data-back]').forEach((b) =>
  b.addEventListener('click', () => showScreen('home'))
);

['name', 'phone'].forEach((id) =>
  $('new-' + id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') registerCustomer();
  })
);

$('exist-phone').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') continueCustomer();
});
