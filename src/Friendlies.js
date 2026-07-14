import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { collection, onSnapshot, doc, updateDoc, writeBatch, addDoc, deleteDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import Tesseract from 'tesseract.js';

export default function Friendlies({ user }) {
  const [friendlyMatches, setFriendlyMatches] = useState([]);
  const [players, setPlayers] = useState([]);
  const [uploadingMatchId, setUploadingMatchId] = useState(null);
  
  const [score1, setScore1] = useState('');
  const [score2, setScore2] = useState('');
  const [screenshot, setScreenshot] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  
  // تايمر حي للمباريات المفتوحة
  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    // تحديث التايمر كل ثانية
    const timer = setInterval(() => setCurrentTime(Date.now()), 1000);

    const unsubMatches = onSnapshot(collection(db, "friendly_matches"), (snapshot) => {
      setFriendlyMatches(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubPlayers = onSnapshot(collection(db, "players"), (snapshot) => {
      setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      clearInterval(timer);
      unsubMatches(); 
      unsubPlayers(); 
    };
  }, []);

  const currentPlayer = players.find(p => p.uid === user?.uid);

  // 1. إنشاء تحدي جديد مع منع التكرار
  const handleCreateMatch = async () => {
    if (!currentPlayer) return toast.error("يجب أن تكون مسجلاً لإنشاء مباراة!");
    
    // التحقق: هل اللاعب لديه تحدي مفتوح أو مباراة جارية؟
    const hasActiveMatch = friendlyMatches.some(m =>
      (m.status === 'open' || m.status === 'playing') &&
      (m.player1?.uid === user.uid || m.player2?.uid === user.uid)
    );

    if (hasActiveMatch) {
      return toast.error("لديك تحدي قيد الانتظار أو مباراة جارية بالفعل! لا يمكنك إنشاء المزيد.", {
        icon: '⚠️',
      });
    }
    
    try {
      await addDoc(collection(db, "friendly_matches"), {
        player1: currentPlayer,
        player2: null,
        status: 'open',
        createdAt: new Date().toISOString()
      });
      toast.success("تم طرح التحدي بنجاح! ⚔️");
    } catch (error) {
      toast.error("حدث خطأ أثناء طرح التحدي.");
    }
  };

  // 2. إلغاء/حذف التحدي
  const handleDeleteMatch = async (matchId, isAutoDelete = false) => {
    try {
      await deleteDoc(doc(db, "friendly_matches", matchId));
      if (!isAutoDelete) toast.success("تم إلغاء التحدي.");
    } catch (error) {
      console.error("Error deleting match", error);
    }
  };

  // 3. قبول التحدي
  const handleAcceptMatch = async (matchId, player1Uid) => {
    if (!currentPlayer) return toast.error("يجب أن تكون مسجلاً للعب!");
    if (player1Uid === user.uid) return toast.error("لا يمكنك اللعب ضد نفسك!");

    // منع اللاعب الثاني أيضاً إذا كان مشغولاً
    const hasActiveMatch = friendlyMatches.some(m =>
      (m.status === 'open' || m.status === 'playing') &&
      (m.player1?.uid === user.uid || m.player2?.uid === user.uid)
    );

    if (hasActiveMatch) {
      return toast.error("أنت مشغول في تحدي آخر حالياً!");
    }

    try {
      await updateDoc(doc(db, "friendly_matches", matchId), {
        player2: currentPlayer,
        status: 'playing'
      });
      toast.success("تم قبول التحدي! بالتوفيق لكما. 🔥");
    } catch (error) {
      toast.error("حدث خطأ أثناء قبول التحدي.");
    }
  };

  // 4. التحقق الآلي بالذكاء الاصطناعي واعتماد النتيجة فوراً
  const handleVerifyAndSubmit = async (e, match) => {
    e.preventDefault();
    if (score1 === '' || score2 === '') return toast.error("أدخل النتيجة أولاً!");
    if (!screenshot) return toast.error("الرجاء رفع صورة إثبات النتيجة (اسكرين شوت)!");

    setIsVerifying(true);
    setOcrProgress(0);
    const toastId = toast.loading("جاري فحص الصورة ومطابقة الأرقام ذكياً...");

    try {
      const result = await Tesseract.recognize(
        screenshot,
        'eng',
        {
          logger: m => {
            if (m.status === 'recognizing text') {
              setOcrProgress(Math.round(m.progress * 100));
            }
          }
        }
      );

      const extractedText = result.data.text;
      const numbersInImage = extractedText.match(/\d+/g) || [];
      const s1 = score1.toString();
      const s2 = score2.toString();

      const matchScore1 = numbersInImage.includes(s1);
      const matchScore2 = numbersInImage.includes(s2);

      if (matchScore1 && matchScore2) {
        const batch = writeBatch(db);
        const numS1 = Number(score1);
        const numS2 = Number(score2);

        batch.update(doc(db, "friendly_matches", match.id), {
          score1: numS1,
          score2: numS2,
          status: 'completed',
          verifiedAutomatically: true,
          submittedBy: user.uid
        });

        let p1Points = numS1 > numS2 ? 3 : numS1 === numS2 ? 1 : 0;
        let p2Points = numS2 > numS1 ? 3 : numS1 === numS2 ? 1 : 0;

        const p1Data = players.find(p => p.uid === match.player1.uid);
        const p2Data = players.find(p => p.uid === match.player2.uid);

        if (p1Data && p2Data) {
          batch.set(doc(db, "players", match.player1.uid), {
            friendlyPoints: (p1Data.friendlyPoints || 0) + p1Points,
            friendlyGoalsFor: (p1Data.friendlyGoalsFor || 0) + numS1,
            friendlyGoalsAgainst: (p1Data.friendlyGoalsAgainst || 0) + numS2,
            friendlyMatchesPlayed: (p1Data.friendlyMatchesPlayed || 0) + 1
          }, { merge: true });

          batch.set(doc(db, "players", match.player2.uid), {
            friendlyPoints: (p2Data.friendlyPoints || 0) + p2Points,
            friendlyGoalsFor: (p2Data.friendlyGoalsFor || 0) + numS2,
            friendlyGoalsAgainst: (p2Data.friendlyGoalsAgainst || 0) + numS1,
            friendlyMatchesPlayed: (p2Data.friendlyMatchesPlayed || 0) + 1
          }, { merge: true });
        }

        await batch.commit();
        toast.success("تمت المطابقة الذكية بنجاح واعتماد النتيجة! 🎉", { id: toastId });
        
        setUploadingMatchId(null);
        setScore1('');
        setScore2('');
        setScreenshot(null);
      } else {
        toast.error("فشل التحقق! الأرقام المدخلة لا تطابق النتيجة الظاهرة في الصورة.", { id: toastId, duration: 5000 });
      }
    } catch (error) {
      console.error(error);
      toast.error("حدث خطأ أثناء معالجة الصورة. حاول مرة أخرى.", { id: toastId });
    } finally {
      setIsVerifying(false);
    }
  };

  const rankedPlayers = [...players]
    .filter(p => (p.friendlyMatchesPlayed || 0) > 0)
    .sort((a, b) => {
      if ((a.friendlyPoints || 0) !== (b.friendlyPoints || 0)) {
        return (b.friendlyPoints || 0) - (a.friendlyPoints || 0);
      }
      const gdA = (a.friendlyGoalsFor || 0) - (a.friendlyGoalsAgainst || 0);
      const gdB = (b.friendlyGoalsFor || 0) - (b.friendlyGoalsAgainst || 0);
      if (gdA !== gdB) return gdB - gdA;
      return (a.friendlyMatchesPlayed || 0) - (b.friendlyMatchesPlayed || 0);
    });

  return (
    <div>
      {/* رأس الصفحة وزر الإنشاء */}
      <div className="card" style={{ borderTop: '4px solid #8b5cf6', textAlign: 'center', marginBottom: '25px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: '-20px', left: '-20px', opacity: 0.1, fontSize: '100px' }}>🎮</div>
        <h2>ميدان الوديات 🤖</h2>
        <p style={{ color: 'gray', fontSize: '14px', maxWidth: '80%', margin: '0 auto 15px auto' }}>قم بطرح تحدي، العب، وارفع النتيجة ليعتمدها الذكاء الاصطناعي فوراً في جدول الترتيب العام!</p>
        <button onClick={handleCreateMatch} style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)', padding: '12px 25px', fontSize: '16px', boxShadow: '0 4px 15px rgba(139, 92, 246, 0.4)' }}>
          ⚔️ إنشاء تحدي جديد الآن
        </button>
      </div>

      {/* تحديات بانتظار منافس (مع التايمر الذكي) */}
      <h2 style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '10px' }}>
        🟢 تحديات متاحة
      </h2>
      
      {friendlyMatches.filter(m => m.status === 'open').length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '30px', borderStyle: 'dashed', borderColor: 'var(--border-color)', color: 'gray' }}>
          لا توجد تحديات متاحة حالياً. كُن أول من يطرح تحدي! 🎯
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '15px', marginBottom: '25px' }}>
          {friendlyMatches.filter(m => m.status === 'open').map(match => {
            const matchTime = new Date(match.createdAt).getTime();
            const timePassed = currentTime - matchTime;
            const MAX_TIME = 10 * 60 * 1000; // 10 دقائق
            const timeLeft = MAX_TIME - timePassed;

            if (timeLeft <= 0) {
              handleDeleteMatch(match.id, true);
              return null;
            }

            const minutes = Math.floor(timeLeft / 60000);
            const seconds = Math.floor((timeLeft % 60000) / 1000);
            const progressPercentage = Math.max(0, (timeLeft / MAX_TIME) * 100);
            
            // تغيير لون شريط التقدم بناءً على الوقت
            const progressColor = progressPercentage > 50 ? '#10b981' : progressPercentage > 20 ? '#f59e0b' : '#ef4444';

            return (
              <div key={match.id} className="card" style={{ padding: '0', border: '1px solid #10b981', overflow: 'hidden' }}>
                <div style={{ padding: '20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '5px' }}>
                    {match.player1.realName}
                  </div>
                  <div style={{ color: 'gray', fontSize: '13px' }}>يبحث عن منافس لجلده... 🤫</div>
                  
                  {/* التايمر الرقمي */}
                  <div style={{ color: progressColor, fontSize: '15px', marginTop: '15px', fontWeight: 'bold', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '5px' }}>
                    ⏳ ينتهي خلال: <span style={{ fontFamily: 'monospace', fontSize: '18px' }}>{minutes}:{seconds < 10 ? '0' : ''}{seconds}</span>
                  </div>

                  {user?.uid !== match.player1.uid ? (
                    <button onClick={() => handleAcceptMatch(match.id, match.player1.uid)} style={{ width: '100%', background: '#10b981', marginTop: '15px', fontWeight: 'bold' }}>
                      🎮 اقبل التحدي
                    </button>
                  ) : (
                    <button onClick={() => handleDeleteMatch(match.id)} style={{ width: '100%', background: '#ef4444', marginTop: '15px' }}>
                      ❌ مسح الانتظار
                    </button>
                  )}
                </div>
                
                {/* شريط التقدم المرئي للتايمر */}
                <div style={{ width: '100%', height: '5px', backgroundColor: 'var(--bg-color)' }}>
                  <div style={{ 
                    width: `${progressPercentage}%`, 
                    height: '100%', 
                    backgroundColor: progressColor,
                    transition: 'width 1s linear, background-color 0.5s ease'
                  }}></div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* مباريات جارية */}
      {friendlyMatches.filter(m => m.status === 'playing').length > 0 && (
        <>
          <h2 style={{ color: '#f59e0b', marginTop: '30px' }}>⏳ مباريات مشتعلة الآن</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '15px', marginBottom: '25px' }}>
            {friendlyMatches.filter(m => m.status === 'playing').map(match => {
              const isParticipant = user?.uid === match.player1.uid || user?.uid === match.player2.uid;

              return (
                <div key={match.id} className="card" style={{ padding: '15px', border: '1px solid #f59e0b', background: 'linear-gradient(180deg, rgba(245,158,11,0.05) 0%, transparent 100%)' }}>
                  <div style={{ textAlign: 'center', fontWeight: 'bold', marginBottom: '15px', fontSize: '18px' }}>
                    {match.player1.realName} <span style={{ color: '#f59e0b', margin: '0 10px', fontSize: '14px' }}>VS</span> {match.player2.realName}
                  </div>

                  {isParticipant && uploadingMatchId !== match.id && (
                    <button onClick={() => setUploadingMatchId(match.id)} style={{ width: '100%', background: '#f59e0b', color: '#000', fontWeight: 'bold' }}>
                      📸 انتهت؟ ارفع النتيجة
                    </button>
                  )}

                  {uploadingMatchId === match.id && (
                    <form onSubmit={(e) => handleVerifyAndSubmit(e, match)} style={{ marginTop: '10px', borderTop: '1px dashed var(--border-color)', paddingTop: '15px' }}>
                      <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
                        <div style={{ flex: 1 }}>
                          <label style={{ fontSize: '11px', color: 'gray' }}>أهداف {match.player1.realName}</label>
                          <input type="number" required value={score1} onChange={e => setScore1(e.target.value)} disabled={isVerifying} className="modern-input" style={{ textAlign: 'center', fontSize: '20px' }} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <label style={{ fontSize: '11px', color: 'gray' }}>أهداف {match.player2.realName}</label>
                          <input type="number" required value={score2} onChange={e => setScore2(e.target.value)} disabled={isVerifying} className="modern-input" style={{ textAlign: 'center', fontSize: '20px' }} />
                        </div>
                      </div>
                      
                      <div style={{ marginBottom: '15px', background: 'var(--bg-color)', padding: '10px', borderRadius: '8px', border: '1px dashed #8b5cf6' }}>
                        <label style={{ display: 'block', marginBottom: '5px', fontSize: '13px', fontWeight: 'bold', color: '#8b5cf6' }}>📸 أرفق الاسكرين شوت:</label>
                        <input type="file" accept="image/*" onChange={e => setScreenshot(e.target.files[0])} disabled={isVerifying} style={{ width: '100%', fontSize: '13px' }} required />
                      </div>

                      {isVerifying && (
                        <div style={{ textAlign: 'center', marginBottom: '15px', fontSize: '14px', color: '#8b5cf6', fontWeight: 'bold' }}>
                          🤖 جاري فحص الصورة ذكياً: {ocrProgress}%
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button type="submit" disabled={isVerifying} style={{ background: '#10b981', flex: 2, fontWeight: 'bold' }}>
                          {isVerifying ? 'الذكاء يعمل...' : '⚡ فحص واعتماد'}
                        </button>
                        <button type="button" disabled={isVerifying} style={{ background: 'transparent', border: '1px solid #ef4444', color: '#ef4444', flex: 1 }} onClick={() => setUploadingMatchId(null)}>إلغاء</button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* جدول الترتيب المحسن */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '25px', borderRadius: '12px', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}>
        <h3 style={{ background: 'linear-gradient(90deg, #8b5cf6, #3b82f6)', color: 'white', padding: '15px', margin: 0, textAlign: 'center', letterSpacing: '1px' }}>
          📊 تصنيف وحوش الوديات 
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', whiteSpace: 'nowrap' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--border-color)' }}>
                <th style={{ padding: '15px 10px' }}>المركز</th>
                <th>اللاعب</th>
                <th>لعب</th>
                <th>فارق الأهداف</th>
                <th>كفاءة %</th>
                <th>النقاط</th>
              </tr>
            </thead>
            <tbody>
              {rankedPlayers.map((p, index) => {
                // حساب الكفاءة (النقاط المحصلة من إجمالي الممكن)
                const totalPossiblePoints = (p.friendlyMatchesPlayed || 1) * 3;
                const efficiency = Math.round(((p.friendlyPoints || 0) / totalPossiblePoints) * 100);
                
                // ميداليات للمراكز الثلاثة الأولى
                let rankBadge = index + 1;
                if (index === 0) rankBadge = '🥇';
                if (index === 1) rankBadge = '🥈';
                if (index === 2) rankBadge = '🥉';

                return (
                  <tr key={p.uid} style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: index === 0 ? 'rgba(255, 215, 0, 0.05)' : 'transparent' }}>
                    <td style={{ padding: '12px', fontWeight: 'bold', fontSize: index < 3 ? '22px' : '16px' }}>{rankBadge}</td>
                    <td style={{ fontWeight: 'bold', color: index === 0 ? '#fbbf24' : 'inherit' }}>{p.realName}</td>
                    <td>{p.friendlyMatchesPlayed || 0}</td>
                    <td dir="ltr" style={{ fontWeight: 'bold', color: ((p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)) > 0 ? '#10b981' : ((p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)) < 0 ? '#ef4444' : 'inherit' }}>
                      {((p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)) > 0 ? '+' : ''}{(p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)}
                    </td>
                    <td style={{ color: efficiency >= 70 ? '#10b981' : efficiency < 40 ? '#ef4444' : '#f59e0b', fontWeight: 'bold' }}>
                      {efficiency}%
                    </td>
                    <td style={{ fontWeight: '900', color: '#8b5cf6', fontSize: '20px' }}>{p.friendlyPoints || 0}</td>
                  </tr>
                );
              })}
              {rankedPlayers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: '40px 20px', color: 'gray', fontStyle: 'italic' }}>
                    لم يتم اعتماد أي مباريات حتى الآن.. الميدان في انتظاركم! ⚽
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}