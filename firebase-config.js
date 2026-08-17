const firebaseConfig = {
  apiKey: "AIzaSyCbq1hciExmxarwgDWF-xtKX7AtNOrYzlU",
  authDomain: "mcaffe-loyalty.firebaseapp.com",
  projectId: "mcaffe-loyalty",
  storageBucket: "mcaffe-loyalty.firebasestorage.app",
  messagingSenderId: "869325513470",
  appId: "1:869325513470:web:86521a5fdd66ba11623baf"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const BRANCHES = {
  ahli: "البنك الأهلي",
  fransi: "البنك الفرنسي",
  sabb: "ساب",
  main: "اكاديمية وعد"
};

const DEFAULT_BRANCH = "main";

const REWARD_EVERY = 6;

const CRYPT_KEY = 'M-Caffe#Loyalty@2026#Private';

function _decrypt($s) {
  const out = atob($s);
  let r = '';
  for (let i = 0; i < out.length; i++) {
    r += String.fromCharCode(out.charCodeAt(i) ^ CRYPT_KEY.charCodeAt(i % CRYPT_KEY.length));
  }
  return r;
}

function _encrypt($s) {
  let o = '';
  for (let i = 0; i < $s.length; i++) {
    o += String.fromCharCode($s.charCodeAt(i) ^ CRYPT_KEY.charCodeAt(i % CRYPT_KEY.length));
  }
  return btoa(o);
}

const STAFF = (() => {
  const raw = {
    main: "fRh2UV9fXRp+XQ==",
    ahli: "fRh1UVBSVBV8Vg==",
    fransi: "fRhzUV5eVxR9WQ==",
    sabb: "fRh3VlVVURp5Vg=="
  };
  const out = {};
  Object.keys(raw).forEach((k) => { out[k] = _decrypt(raw[k]); });
  return out;
})();

const ADMIN_PHONE = _decrypt("fRh2UlZfXBZ+Xg==");
