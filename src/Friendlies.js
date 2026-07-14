import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { collection, onSnapshot, doc, updateDoc, writeBatch, addDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import Tesseract from 'tesseract.js';

export default function Friendlies({ user }) {
  const [friendlyMatches, setFriendlyMatches] = useState([]);
  const [players, setPlayers] = useState([]);
  const [uploadingMatchId, setUploadingMatchId] = useState(null);
  
  // حقول إدخال النتيجة والصورة
  const [score1, setScore1] = useState('');
  const [score2, setScore2] = useState('');
  const [screenshot, setScreenshot] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);

  useEffect(() => {
    const unsubMatches = onSnapshot(collection(db, "friendly_matches"), (snapshot) => {
      setFriendlyMatches(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubPlayers = onSnapshot(collection(db, "players"), (snapshot) => {
      setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => { unsubMatches(); unsubPlayers(); };
  }, []);

  const currentPlayer = players.find(p => p.uid === user?.uid);

  // 1. إنشاء تحدي جديد
  const handleCreateMatch = async () => {
    if (!currentPlayer) return toast.error("يجب أن تكون مسجلاً لإنشاء مباراة!");
    
    try {
      await addDoc(collection(db, "friendly_matches"), {
        player1: currentPlayer,
        player2: null,
        status: 'open',
        createdAt: new Date().toISOString()
      });
      toast.success("تم طرح التحدي بنجاح!");
    } catch (error) {
      toast.error("حدث خطأ أثناء طرح التحدي.");
    }
  };

  // 2. قبول التحدي
  const handleAcceptMatch = async (matchId, player1Uid) => {
    if (!currentPlayer) return toast.error("يجب أن تكون مسجلاً للعب!");
    if (player1Uid === user.uid) return toast.error("لا يمكنك اللعب ضد نفسك!");

    try {
      await updateDoc(doc(db, "friendly_matches", matchId), {
        player2: currentPlayer,
        status: 'playing'
      });
      toast.success("تم قبول التحدي! بالتوفيق لكما.");
    } catch (error) {
      toast.error("حدث خطأ أثناء قبول التحدي.");
    }
  };

  // 3. التحقق الآلي بالذكاء الاصطناعي واعتماد النتيجة فوراً
  const handleVerifyAndSubmit = async (e, match) => {
    e.preventDefault();
    if (score1 === '' || score2 === '') return toast.error("أدخل النتيجة أولاً!");
    if (!screenshot) return toast.error("الرجاء رفع صورة إثبات النتيجة (اسكرين شوت)!");

    setIsVerifying(true);
    setOcrProgress(0);
    const toastId = toast.loading("جاري فحص الصورة ومطابقة الأرقام ذكياً...");

    try {
      // تشغيل مكتبة Tesseract لقراءة الصورة
      const result = await Tesseract.recognize(
        screenshot,
        'eng', // لغة الأرقام والإنجليزية الافتراضية لشاشات الألعاب
        {
          logger: m => {
            if (m.status === 'recognizing text') {
              setOcrProgress(Math.round(m.progress * 100));
            }
          }
        }
      );

      const extractedText = result.data.text;
      console.log("النص المستخرج من الصورة:", extractedText);

      // استخراج كافة الأرقام من الصورة باستخدام Regex
      const numbersInImage = extractedText.match(/\d+/g) || [];
      
      const s1 = score1.toString();
      const s2 = score2.toString();

      // التحقق هل الأرقام المدخلة موجودة فعلياً في الصورة؟
      const matchScore1 = numbersInImage.includes(s1);
      const matchScore2 = numbersInImage.includes(s2);

      if (matchScore1 && matchScore2) {
        // إذا تطابقت النتيجة مع الصورة، نعتمدها في قاعدة البيانات فوراً
        const batch = writeBatch(db);
        const numS1 = Number(score1);
        const numS2 = Number(score2);

        // تحديث حالة المباراة مباشرة إلى منتهية
        batch.update(doc(db, "friendly_matches", match.id), {
          score1: numS1,
          score2: numS2,
          status: 'completed',
          verifiedAutomatically: true,
          submittedBy: user.uid
        });

        // احتساب النقاط وتحديث جدول الترتيب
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
        
        // إعادة تعيين الحقول
        setUploadingMatchId(null);
        setScore1('');
        setScore2('');
        setScreenshot(null);
      } else {
        // فشل المطابقة الآلية
        toast.error("فشل التحقق! الأرقام المدخلة لا تطابق النتيجة الظاهرة في الصورة.", { id: toastId, duration: 5000 });
      }
    } catch (error) {
      console.error(error);
      toast.error("حدث خطأ أثناء معالجة الصورة. حاول مرة أخرى.", { id: toastId });
    } finally {
      setIsVerifying(false);
    }
  };

  // ترتيب جدول الترتيب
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
      <div className="card" style={{ borderTop: '4px solid #8b5cf6', textAlign: 'center' }}>
        <h2>🤖 الوديات </h2>
        <p style={{ color: 'gray', fontSize: '14px' }}>قم برفع لقطة شاشة للنتيجة النهائية وسيقوم النظام بمطابقتها واعتمادها فوراً!</p>
        <button onClick={handleCreateMatch} style={{ background: '#8b5cf6', marginTop: '10px' }}>
          ⚔️ إنشاء تحدي جديد
        </button>
      </div>

      {/* تحديات بانتظار منافس */}
      {friendlyMatches.filter(m => m.status === 'open').length > 0 && (
        <>
          <h2 style={{ color: '#10b981' }}>🟢 تحديات متاحة</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '15px', marginBottom: '25px' }}>
            {friendlyMatches.filter(m => m.status === 'open').map(match => (
              <div key={match.id} className="card" style={{ padding: '15px', border: '1px solid #10b981' }}>
                <div style={{ textAlign: 'center', fontWeight: 'bold' }}>
                  {match.player1.realName} يبحث عن منافس...
                </div>
                {user?.uid !== match.player1.uid && (
                  <button onClick={() => handleAcceptMatch(match.id, match.player1.uid)} style={{ width: '100%', background: '#10b981', marginTop: '15px' }}>
                    🎮 قبول التحدي
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {/* مباريات جارية وتنتظر النتيجة والتحقق بالصورة */}
      {friendlyMatches.filter(m => m.status === 'playing').length > 0 && (
        <>
          <h2 style={{ color: '#f59e0b' }}>⏳ مباريات جارية</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '15px', marginBottom: '25px' }}>
            {friendlyMatches.filter(m => m.status === 'playing').map(match => {
              const isParticipant = user?.uid === match.player1.uid || user?.uid === match.player2.uid;

              return (
                <div key={match.id} className="card" style={{ padding: '15px', border: '1px solid #f59e0b' }}>
                  <div style={{ textAlign: 'center', fontWeight: 'bold', marginBottom: '10px' }}>
                    {match.player1.realName} <span style={{ color: '#f59e0b' }}>VS</span> {match.player2.realName}
                  </div>

                  {isParticipant && uploadingMatchId !== match.id && (
                    <button onClick={() => setUploadingMatchId(match.id)} style={{ width: '100%', background: '#f59e0b' }}>
                      📸 رفع النتيجة والاسكرين
                    </button>
                  )}

                  {uploadingMatchId === match.id && (
                    <form onSubmit={(e) => handleVerifyAndSubmit(e, match)} style={{ marginTop: '10px', borderTop: '1px dashed var(--border-color)', paddingTop: '10px' }}>
                      <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
                        <input type="number" placeholder={`أهداف ${match.player1.realName}`} required value={score1} onChange={e => setScore1(e.target.value)} disabled={isVerifying} className="modern-input" />
                        <input type="number" placeholder={`أهداف ${match.player2.realName}`} required value={score2} onChange={e => setScore2(e.target.value)} disabled={isVerifying} className="modern-input" />
                      </div>
                      
                      <div style={{ marginBottom: '12px' }}>
                        <label style={{ display: 'block', marginBottom: '5px', fontSize: '13px', fontWeight: 'bold' }}>رفع صورة شاشة النتيجة:</label>
                        <input type="file" accept="image/*" onChange={e => setScreenshot(e.target.files[0])} disabled={isVerifying} style={{ width: '100%', fontSize: '13px' }} required />
                      </div>

                      {isVerifying && (
                        <div style={{ textAlign: 'center', marginBottom: '10px', fontSize: '13px', color: '#8b5cf6' }}>
                          جاري القراءة والتحليل الذكي: {ocrProgress}%
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '5px' }}>
                        <button type="submit" disabled={isVerifying} style={{ background: '#10b981', flex: 2 }}>
                          {isVerifying ? 'جاري التحقق...' : '⚡ فحص الصورة واعتماد'}
                        </button>
                        <button type="button" disabled={isVerifying} style={{ background: '#ef4444', flex: 1 }} onClick={() => setUploadingMatchId(null)}>إلغاء</button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* جدول الترتيب */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '25px', borderRadius: '12px' }}>
        <h3 style={{ backgroundColor: '#8b5cf6', color: 'white', padding: '15px', margin: 0, textAlign: 'center' }}>
          📊 تصنيف الوديات 
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--border-color)' }}>
                <th style={{ padding: '12px' }}>المركز</th>
                <th>اللاعب</th>
                <th>لعب</th>
                <th>فارق الأهداف</th>
                <th>النقاط</th>
              </tr>
            </thead>
            <tbody>
              {rankedPlayers.map((p, index) => (
                <tr key={p.uid} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '12px', fontWeight: 'bold' }}>{index + 1}</td>
                  <td style={{ fontWeight: 'bold' }}>{p.realName}</td>
                  <td>{p.friendlyMatchesPlayed || 0}</td>
                  <td dir="ltr" style={{ color: ((p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)) > 0 ? '#10b981' : ((p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)) < 0 ? '#ef4444' : 'inherit' }}>
                    {(p.friendlyGoalsFor || 0) - (p.friendlyGoalsAgainst || 0)}
                  </td>
                  <td style={{ fontWeight: 'bold', color: '#8b5cf6', fontSize: '18px' }}>{p.friendlyPoints || 0}</td>
                </tr>
              ))}
              {rankedPlayers.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ padding: '20px', color: 'gray' }}>لا توجد مباريات معتمدة آلياً حتى الآن.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}