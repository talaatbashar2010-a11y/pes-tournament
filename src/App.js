import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { signInWithPopup, onAuthStateChanged, signOut } from "firebase/auth";
import { doc, onSnapshot, collection, query, orderBy, limit } from "firebase/firestore";
import { auth, provider, db } from './firebase';
import TournamentPanel from './TournamentPanel';
import AdminPanel from './AdminPanel';
import About from './About';
import Matches from './Matches'; 
import { Toaster } from 'react-hot-toast';
import './index.css';

function App() {
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [tournament, setTournament] = useState({ name: "صعود التشكيلة", status: "registration" });
  
  // حفظ أحدث إشعار واحد فقط بدلاً من قائمة للأخبار
  const [latestNotification, setLatestNotification] = useState("");

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    const unsubscribeTournament = onSnapshot(doc(db, "settings", "current_tournament"), (docSnap) => {
      if (docSnap.exists()) {
        setTournament(docSnap.data());
      }
    });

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
  }, [theme]);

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
            <Link to="/"><button style={{ width: '100%', fontSize: '12px' }}>🏠<br className="mobile-only-br" />الرئيسية</button></Link>
            <Link to="/matches"><button style={{ width: '100%', fontSize: '12px' }}>⚔️<br className="mobile-only-br" />المباريات</button></Link>
            <Link to="/admin"><button style={{ width: '100%', fontSize: '12px' }}>🛠️<br className="mobile-only-br" />الإدارة</button></Link>
            <Link to="/about"><button style={{ width: '100%', fontSize: '12px' }}>ℹ️<br className="mobile-only-br" />عنا</button></Link>
            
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
            <div className="card" style={{ textAlign: 'center', marginTop: '100px', maxWidth: '500px', margin: '100px auto' }}>
              <h2>🔥 أهلاً بك في منصة صعود التشكيلة</h2>
              <p>سجل دخولك الآن لتتمكن من الانضمام والمشاركة ومتابعة المباريات.</p>
              <button onClick={loginWithGoogle} style={{ fontSize: '18px', padding: '15px 40px', marginTop: '15px' }}>
                🚀 تسجيل الدخول الفوري
              </button>
            </div>
          ) : (
            <Routes>
              <Route path="/" element={<TournamentPanel user={user} tournament={tournament} />} />
              <Route path="/matches" element={<Matches user={user} tournament={tournament} />} />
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