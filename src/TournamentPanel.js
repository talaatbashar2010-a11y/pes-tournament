import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { doc, setDoc, collection, onSnapshot, query, where, getDocs } from 'firebase/firestore';
import toast from 'react-hot-toast';

export default function TournamentPanel({ user, tournament }) {
  const [realName, setRealName] = useState('');
  const [phone, setPhone] = useState('');
  const [isRegistered, setIsRegistered] = useState(false);
  const [players, setPlayers] = useState([]);

  useEffect(() => {
    if (user) {
      const checkRegistration = async () => {
        const q = query(collection(db, "players"), where("uid", "==", user.uid));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          setIsRegistered(true);
        }
      };
      checkRegistration();
    }

    const unsub = onSnapshot(collection(db, "players"), (snapshot) => {
      setPlayers(snapshot.docs.map(doc => doc.data()));
    });
    return () => unsub();
  }, [user]);

  const handleRegister = async (e) => {
    e.preventDefault();

    try {
      await setDoc(doc(db, "players", user.uid), {
        uid: user.uid,
        realName,
        phone,
        email: user.email,
        group: "",
        points: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        matchesPlayed: 0
      });
      setIsRegistered(true);
      toast.success("تم تسجيلك في البطولة بنجاح! 🎉");
    } catch (error) {
      toast.error("حدث خطأ أثناء التسجيل.");
    }
  };

  const defaultAvatar = "https://cdn-icons-png.flaticon.com/512/149/149071.png";

  return (
    <div>
      <div className="card" style={{ textAlign: 'center', position: 'relative', overflow: 'hidden', padding: '30px 20px' }}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '5px', background: 'linear-gradient(90deg, #3b82f6, #8b5cf6, #ec4899)' }}></div>
        <h1 style={{ margin: '0 0 10px 0', fontSize: '28px', background: 'linear-gradient(45deg, var(--primary-color), var(--secondary-color))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          🏆 {tournament?.name || 'البطولة الحالية'}
        </h1>
        <div style={{ display: 'inline-block', padding: '6px 16px', background: tournament?.status === 'registration' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)', color: tournament?.status === 'registration' ? '#10b981' : '#ef4444', borderRadius: '20px', fontWeight: 'bold', fontSize: '14px', border: `1px solid ${tournament?.status === 'registration' ? '#10b981' : '#ef4444'}` }}>
          {tournament?.status === 'registration' ? '✅ باب التسجيل مفتوح' : '❌ التسجيل مغلق'}
        </div>
      </div>

      {tournament?.status === 'registration' && !isRegistered && (
        <div className="card" style={{ borderTop: '4px solid #10b981', padding: '30px 20px' }}>
          <div style={{ textAlign: 'center', marginBottom: '25px' }}>
            <h2 style={{ margin: 0, color: 'var(--text-color)' }}>📝 استمارة الانضمام للبطولة</h2>
            <p style={{ color: 'gray', fontSize: '14px', marginTop: '5px' }}>أكمل بياناتك بالأسفل لحجز مقعدك</p>
          </div>

          <form onSubmit={handleRegister}>
            <div className="modern-form-group">
              <label>👤 الاسم الحقيقي / اللقب (كما سيظهر في الجداول)</label>
              <input type="text" className="modern-input" placeholder="اكتب اسمك هنا..." value={realName} onChange={(e) => setRealName(e.target.value)} required />
            </div>

            <div className="modern-form-group">
              <label>📱 رقم الموبايل / واتساب</label>
              <input type="tel" className="modern-input" placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} required dir="ltr" style={{ textAlign: 'right' }} />
            </div>
            
            <button type="submit" style={{ width: '100%', background: 'linear-gradient(135deg, #10b981, #059669)', fontSize: '15px', padding: '12px', marginTop: '10px' }}>
              🚀 تأكيد الانضمام للبطولة
            </button>
          </form>
        </div>
      )}

      <div className="card">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
          📋 قائمة المشاركين <span style={{ background: 'var(--primary-color)', color: 'white', padding: '2px 10px', borderRadius: '12px', fontSize: '14px' }}>{players.length}</span>
        </h2>
        
        {players.length === 0 ? (
          <p style={{ textAlign: 'center', color: 'gray', padding: '20px' }}>لا يوجد لاعبين مسجلين حتى الآن. كُن أنت الأول! 🥇</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '12px' }}>
          {players.map((p, i) => {
               // المنطق الحسابي لطاقات اللاعب
               let attRate = (p.matchesPlayed || 0) > 0 ? (p.goalsFor || 0) / p.matchesPlayed : 0;
               let defRate = (p.matchesPlayed || 0) > 0 ? (p.goalsAgainst || 0) / p.matchesPlayed : 0;
               
               let att = p.matchesPlayed === 0 ? 50 : Math.min(99, Math.round(attRate * 30));
               let def = p.matchesPlayed === 0 ? 50 : Math.max(20, Math.round(99 - (defRate * 25)));
               let ovr = Math.round((att + def) / 2);
               
               let cardClass = 'fut-bronze';
               if (ovr >= 85) cardClass = 'fut-gold';
               else if (ovr >= 70) cardClass = 'fut-silver';

               return (
                <div key={i} className={`fut-card ${cardClass}`}>
                  <div className="fut-ovr">{ovr}</div>
                  <div className="fut-name">{p.realName}</div>
                  <div className="fut-stats">
                    <span>⚔️ {att}</span>
                    <span>🛡️ {def}</span>
                  </div>
                </div>
               )
            })}
          </div>
        )}
      </div>

      {isRegistered && (
        <div className="card" style={{ textAlign: 'center', borderTop: '4px solid #3b82f6', padding: '40px 20px' }}>
          <div style={{ fontSize: '40px', marginBottom: '10px' }}>🎉</div>
          <h2 style={{ color: 'var(--primary-color)', margin: '0 0 10px 0' }}>أنت مسجل بالفعل في البطولة!</h2>
          <p style={{ color: 'gray' }}>انتظر حتى يقوم المدير بتوزيع المجموعات وبدء المباريات. استعد للمنافسة! ⚽</p>
        </div>
      )}
    </div>
  );
}