import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { signInWithPopup, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { doc, onSnapshot, collection, query, orderBy, limit } from "firebase/firestore";
import { auth, provider, db } from './firebase';
import TournamentPanel from './TournamentPanel';
import AdminPanel from './AdminPanel';
import About from './About';
import Matches from './Matches'; 
import { Toaster, toast } from 'react-hot-toast';
import './index.css';
import Friendlies from './Friendlies';

function App() {
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [tournament, setTournament] = useState({ name: "جاري التحميل...", status: "loading" });
  
  // حفظ أحدث إشعار واحد فقط بدلاً من قائمة للأخبار
  const [latestNotification, setLatestNotification] = useState("");
// متغيرات الإيميل والباسورد
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  // دالة تسجيل الدخول وإنشاء الحساب بالإيميل
  const handleEmailAuth = (e) => {
    e.preventDefault();
    if (isSignUp) {
      createUserWithEmailAndPassword(auth, email, password)
        .then(() => {
          setEmail(''); setPassword('');
        })
        .catch((error) => toast.error("حدث خطأ: قد يكون الإيميل مستخدم أو كلمة المرور ضعيفة"));
    } else {
      signInWithEmailAndPassword(auth, email, password)
        .then(() => {
          setEmail(''); setPassword('');
        })
        .catch((error) => toast.error("تأكد من صحة البريد الإلكتروني وكلمة المرور"));
    }
  };
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    const unsubscribeTournament = onSnapshot(
  doc(db, "settings", "current_tournament"),
  (docSnap) => {
    if (docSnap.exists()) {
      setTournament(docSnap.data());
      console.log("✅ تم جلب بيانات البطولة بنجاح:", docSnap.data());
    } else {
      console.warn("⚠️ المستند current_tournament غير موجود أو مكتوب بشكل خاطئ في فايربيز!");
    }
  },
  (error) => {
    console.error("❌ تم منعك من قراءة البيانات من فايربيز! السبب:", error.message);
  }
);
    // جلب أحدث إشعار واحد فقط ليكون الإشعار العصري
    const qNotifs = query(collection(db, "notifications"), orderBy("time", "desc"), limit(1));
    const unsubscribeNotifs = onSnapshot(qNotifs, (snap) => {
      if (!snap.empty) {
        setLatestNotification(snap.docs[0].data().text);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeTournament();
      unsubscribeNotifs();
    };
  }, []);

  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light');
  const loginWithGoogle = () => signInWithPopup(auth, provider).catch(console.error);

  return (
    <Router>
      <Toaster position="top-center" reverseOrder={false} />
      <div className="app-container">
        
        <div className="mobile-header">
          <h2 style={{ margin: 0, fontSize: '18px' }}>🏆 {tournament.name || "البطولات"}</h2>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={toggleTheme} style={{ padding: '8px', fontSize: '12px' }}>
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
            {user ? (
              <button onClick={() => signOut(auth)} style={{ padding: '8px', fontSize: '12px', background: '#ef4444' }}>🚪 خروج</button>
            ) : (
              <button onClick={loginWithGoogle} style={{ padding: '8px', fontSize: '12px', background: '#10b981' }}>🔑 دخول</button>
            )}
          </div>
        </div>

        <button className="menu-toggle desktop-only" onClick={() => setIsSidebarOpen(!isSidebarOpen)}>☰</button>

       <nav className={`sidebar ${isSidebarOpen ? '' : 'closed'}`}>
          <h2 className="desktop-only" style={{ fontSize: '20px', marginBottom: '30px', textAlign: 'center' }}>🏆 إدارة البطولات</h2>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <Link to="/">
              <button style={{ width: '100%', fontSize: '12px' }}>
                <span className="nav-icon">🏠</span>
                <span>الرئيسية</span>
              </button>
            </Link>
            <Link to="/matches">
              <button style={{ width: '100%', fontSize: '12px' }}>
                <span className="nav-icon">⚔️</span>
                <span>المباريات</span>
              </button>
            </Link>
            <Link to="/friendlies">
              <button style={{ width: '100%', fontSize: '12px', background: 'transparent', color: 'var(--text-color)', border: '1px solid #8b5cf6' }}>
                <span className="nav-icon">🤝</span>
                <span>الوديات</span>
              </button>
            </Link>
            <Link to="/admin">
              <button style={{ width: '100%', fontSize: '12px' }}>
                <span className="nav-icon">🛠️</span>
                <span>الإدارة</span>
              </button>
            </Link>
            <Link to="/about">
              <button style={{ width: '100%', fontSize: '12px' }}>
                <span className="nav-icon">ℹ️</span>
                <span>عنا</span>
              </button>
            </Link>
            
            <hr className="desktop-only" style={{ borderColor: 'var(--border-color)', margin: '15px 0' }} />
            
            <button className="desktop-only" onClick={toggleTheme} style={{ width: '100%' }}>
              {theme === 'light' ? '🌙 الوضع الليلي' : '☀️ الوضع النهاري'}
            </button>

            {user ? (
              <button className="desktop-only" onClick={() => signOut(auth)} style={{ width: '100%', background: '#ef4444' }}>
                🚪 خروج
              </button>
            ) : (
              <button className="desktop-only" onClick={loginWithGoogle} style={{ width: '100%', background: '#10b981' }}>
                🔑 دخول بجوجل
              </button>
            )}
          </div>
        </nav>

        <main className={`main-content ${isSidebarOpen ? '' : 'expanded'}`}>
          
          {/* الإشعار العصري الجديد (بديل الشريط المتحرك) */}
          {latestNotification && (
            <div className="modern-ticker">
              <span className="ticker-icon">🔔</span>
              <span className="ticker-text">{latestNotification}</span>
            </div>
          )}

     {!user ? (
            <div className="card" style={{ textAlign: 'center', maxWidth: '400px', margin: '60px auto' }}>
              <h2>🔥 أهلاً بك في منصة صعود التشكيلة</h2>
              <p style={{ color: 'gray', fontSize: '14px' }}>سجل دخولك للمشاركة في البطولة ومتابعة النتائج</p>
              
              {/* فورم الإيميل والباسورد */}
              <form onSubmit={handleEmailAuth} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '20px' }}>
                <input 
                  type="email" 
                  placeholder="البريد الإلكتروني" 
                  className="modern-input" 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)} 
                  required 
                />
                <input 
                  type="password" 
                  placeholder="كلمة المرور (6 أحرف على الأقل)" 
                  className="modern-input" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  required 
                  minLength="6"
                />
                <button type="submit" style={{ width: '100%', background: 'var(--primary-color)' }}>
                  {isSignUp ? '✨ إنشاء حساب جديد' : '🔑 تسجيل الدخول'}
                </button>
              </form>

              <p 
                style={{ cursor: 'pointer', color: 'var(--secondary-color)', fontSize: '13px', marginTop: '15px', fontWeight: 'bold' }} 
                onClick={() => setIsSignUp(!isSignUp)}
              >
                {isSignUp ? 'لديك حساب بالفعل؟ سجل دخولك من هنا' : 'ليس لديك حساب؟ أنشئ حساباً جديداً'}
              </p>

              <hr style={{ margin: '20px 0', borderColor: 'var(--border-color)' }} />
              
              {/* زرار جوجل كبديل سريع */}
              <button onClick={loginWithGoogle} style={{ width: '100%', background: '#ef4444', display: 'flex', justifyContent: 'center', gap: '10px' }}>
                <span>🚀</span> الدخول السريع بحساب جوجل
              </button>
            </div>
          ) : (
            <Routes>
  <Route path="/" element={<TournamentPanel user={user} tournament={tournament} />} />
  <Route path="/matches" element={<Matches user={user} tournament={tournament} />} />
  <Route path="/friendlies" element={<Friendlies user={user} />} />
  <Route path="/admin" element={<AdminPanel user={user} tournament={tournament} />} />
  <Route path="/about" element={<About tournament={tournament} />} />
</Routes>
          )}
        </main>
      </div>
    </Router>
  );
}

export default App;