import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { collection, onSnapshot, doc, setDoc, writeBatch, updateDoc, arrayUnion } from 'firebase/firestore';
import toast from 'react-hot-toast';

const getDefaultLogo = () => {
  return "https://cdn-icons-png.flaticon.com/512/808/808522.png";
};

export default function Matches({ user, tournament }) {
  const [allMatches, setAllMatches] = useState([]);
  const [players, setPlayers] = useState([]); 
  const [uploadingMatchId, setUploadingMatchId] = useState(null);
  const [score1, setScore1] = useState('');
  const [score2, setScore2] = useState('');
  
  const [penalties1, setPenalties1] = useState('');
  const [penalties2, setPenalties2] = useState('');


  const [imageFile, setImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showGroupsArchive, setShowGroupsArchive] = useState(false);
  
  const [chatMatchId, setChatMatchId] = useState(null);
  const [h2hMatchId, setH2hMatchId] = useState(null);
  const [commentText, setCommentText] = useState('');

  const [activeGroupTab, setActiveGroupTab] = useState('all');

const [winners, setWinners] = useState(null);

useEffect(() => {
  const unsubWinners = onSnapshot(doc(db, "settings", "official_winners"), (docSnap) => {
    if (docSnap.exists()) {
      setWinners(docSnap.data());
    }
  });
  return () => unsubWinners();
}, []);

  useEffect(() => {
    const unsubscribeMatches = onSnapshot(collection(db, "matches"), (snapshot) => {
      setAllMatches(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubscribePlayers = onSnapshot(collection(db, "players"), (snapshot) => {
      setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubscribeMatches();
      unsubscribePlayers();
    };
  }, []);

  const adminEmails = tournament?.admins || ["talaatbashar2010@gmail.com"];
  const isAdmin = adminEmails.includes(user?.email);

  const handleReportTamper = async (matchId) => {
    if(!window.confirm("هل أنت متأكد من الإبلاغ عن نتيجة خاطئة؟")) return;
    try {
      await updateDoc(doc(db, "matches", matchId), {
        reported: true,
        reportedBy: user.email || user.uid
      });
      toast.success("تم إرسال البلاغ للإدارة بنجاح وجاري المراجعة.");
    } catch (error) {
      toast.error("حدث خطأ أثناء إرسال البلاغ.");
    }
  };

  const handleUploadResult = async (e, match) => {
    e.preventDefault();
    if (!imageFile && !isAdmin) return toast.error("السكرين شوت إجبارية!");
    
    const s1 = Number(score1);
    const s2 = Number(score2);

    if (match.stage === 'knockout' && s1 === s2 && (penalties1 === '' || penalties2 === '')) {
      return toast.error("مباريات خروج المغلوب لا تقبل التعادل! يرجى إضافة أهداف ركلات الترجيح لحسم الفائز.");
    }

    setLoading(true);
    let screenshotUrl = match.screenshot || null;

    if (imageFile) {
      const formData = new FormData();
      formData.append('image', imageFile);
      const imgbbKey = process.env.REACT_APP_IMGBB_KEY || "1426cef4ec3f344b177e3ef4db3d6a69"; 

      try {
        const res = await fetch(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, { method: 'POST', body: formData });
        const data = await res.json();
        screenshotUrl = data.data.url;
      } catch (err) {
        toast.error("حدث خطأ أثناء رفع الصورة، حاول مجدداً.");
        setLoading(false);
        return;
      }
    }

    try {
      const finalStatus = isAdmin ? 'completed' : 'pending';

      const matchPayload = {
        ...match,
        score1: s1,
        score2: s2,
        penalties1: penalties1 !== '' ? Number(penalties1) : null,
        penalties2: penalties2 !== '' ? Number(penalties2) : null,
        screenshot: screenshotUrl,
        status: finalStatus,
        submittedBy: user.uid
      };

      if (isAdmin) {
        const batch = writeBatch(db);
        const matchRef = doc(db, "matches", match.id);
        
        batch.set(matchRef, matchPayload);

        if (match.stage === 'group' || !match.stage) {
          const p1Ref = doc(db, "players", match.player1.uid);
          const p2Ref = doc(db, "players", match.player2.uid);
          let p1Points = 0, p2Points = 0;
          if (s1 > s2) p1Points = 3;
          else if (s2 > s1) p2Points = 3;
          else { p1Points = 1; p2Points = 1; }

          const p1Data = players.find(p => p.uid === match.player1.uid);
          const p2Data = players.find(p => p.uid === match.player2.uid);

          if (p1Data && p2Data) {
            batch.set(p1Ref, {
              points: (p1Data.points || 0) + p1Points,
              goalsFor: (p1Data.goalsFor || 0) + s1,
              goalsAgainst: (p1Data.goalsAgainst || 0) + s2,
              matchesPlayed: (p1Data.matchesPlayed || 0) + 1
            }, { merge: true });

            batch.set(p2Ref, {
              points: (p2Data.points || 0) + p2Points,
              goalsFor: (p2Data.goalsFor || 0) + s2,
              goalsAgainst: (p2Data.goalsAgainst || 0) + s1,
              matchesPlayed: (p2Data.matchesPlayed || 0) + 1
            }, { merge: true });
          }
        }
        
        await batch.commit();
        toast.success("تم إدخال النتيجة واعتمادها فوراً وتحديث الترتيب بصفتك أدمن! ✅");
      } else {
        await setDoc(doc(db, "matches", match.id), matchPayload);
        toast.success("تم رفع النتيجة بنجاح وفي انتظار مراجعة الإدارة. ⏳");
      }

      setUploadingMatchId(null);
      setImageFile(null);
      setScore1('');
      setScore2('');
      setPenalties1('');
      setPenalties2('');
    } catch (err) {
      toast.error("حدث خطأ أثناء حفظ النتيجة، حاول مجدداً.");
    }
    setLoading(false);
  };

  const handleSendComment = async (e, matchId) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;

    try {
      const matchRef = doc(db, "matches", matchId);
      await updateDoc(matchRef, {
        comments: arrayUnion({
          uid: user.uid,
          name: user.displayName?.split(' ')[0] || 'لاعب',
          text: commentText,
          time: new Date().toISOString()
        })
      });
      setCommentText('');
    } catch (error) {
      toast.error("حدث خطأ أثناء إرسال التعليق.");
    }
  };

  const validPlayers = players.filter(p => (p.matchesPlayed || 0) > 0);
  const topAttackPlayer = validPlayers.length ? [...validPlayers].sort((a, b) => (b.goalsFor || 0) - (a.goalsFor || 0))[0] : null;
  const topDefensePlayer = validPlayers.length ? [...validPlayers].sort((a, b) => (a.goalsAgainst || 0) - (b.goalsAgainst || 0))[0] : null;
  
  let biggestWinMatch = null;
  let maxGoalDiff = -1;
  allMatches.forEach(m => {
    if (m.status === 'completed') {
      const diff = Math.abs((m.score1 || 0) - (m.score2 || 0));
      if (diff > maxGoalDiff) {
        maxGoalDiff = diff;
        biggestWinMatch = m;
      }
    }
  });

  const groupsList = [...new Set(players.filter(p => p.group).map(p => p.group))].sort();

  const renderStandings = () => {
    const groups = {};
    players.forEach(p => {
      if (p.group) {
        if (!groups[p.group]) groups[p.group] = [];
        groups[p.group].push(p);
      }
    });

    return Object.keys(groups).sort()
      .filter(g => activeGroupTab === 'all' || g === activeGroupTab) 
      .map(groupName => {
      const sortedPlayers = groups[groupName].sort((a, b) => {
        if (b.points !== a.points) return (b.points || 0) - (a.points || 0);
        const gdA = (a.goalsFor || 0) - (a.goalsAgainst || 0);
        const gdB = (b.goalsFor || 0) - (b.goalsAgainst || 0);
        if (gdB !== gdA) return gdB - gdA;
        return (b.goalsFor || 0) - (a.goalsFor || 0);
      });

      return (
        <div key={groupName} className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '20px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
          <h3 style={{ backgroundColor: 'var(--primary-color)', color: 'white', padding: '15px', margin: 0, textAlign: 'center' }}>
            المجموعة {groupName}
          </h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--border-color)' }}>
                  <th style={{ padding: '12px' }}>المركز</th>
                  <th>اللاعب</th>
                  <th>لعب</th>
                  <th>فارق</th>
                  <th>النقاط</th>
                </tr>
              </thead>
              <tbody>
                {sortedPlayers.map((p, index) => {
                  const isTopTwo = index < 2;
                  return (
                    <tr key={p.uid} style={{ 
                      borderBottom: '1px solid var(--border-color)', 
                      backgroundColor: isTopTwo ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                      boxShadow: isTopTwo ? 'inset 0 0 10px rgba(16, 185, 129, 0.15)' : 'none'
                    }}>
                      <td style={{ padding: '12px', fontWeight: 'bold' }}>
                        {index + 1} {isTopTwo && '⭐'}
                      </td>
                      <td style={{ fontWeight: 'bold' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                          <img src={getDefaultLogo()} alt="logo" style={{ width: '20px', height: '20px', objectFit: 'contain' }} />
                          <span style={{ color: isTopTwo ? '#10b981' : 'inherit' }}>{p.realName}</span>
                        </div>
                      </td>
                      <td>{p.matchesPlayed || 0}</td>
                      <td dir="ltr" style={{ color: ((p.goalsFor || 0) - (p.goalsAgainst || 0)) > 0 ? '#10b981' : ((p.goalsFor || 0) - (p.goalsAgainst || 0)) < 0 ? '#ef4444' : 'inherit' }}>
                        {(p.goalsFor || 0) - (p.goalsAgainst || 0)}
                      </td>
                      <td style={{ fontWeight: 'bold', color: 'var(--primary-color)', fontSize: '18px' }}>{p.points || 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    });
  };

  const renderMatchCard = (match) => {
    if (!match || !match.player1 || !match.player2) return null;
    
    const p1Full = players.find(p => p.uid === match.player1.uid);
    const p2Full = players.find(p => p.uid === match.player2.uid);
    
    const isParticipant = user?.uid === match.player1.uid || user?.uid === match.player2.uid;
    const canUpload = (isParticipant || isAdmin) && match.status === 'scheduled';
    const isOpponent = isParticipant && user?.uid !== match.submittedBy && match.status === 'pending';

    let opponentPhone = null;
    let opponentName = "";
    if (user?.uid === match.player1.uid) {
      opponentPhone = p2Full?.phone;
      opponentName = match.player2.realName;
    } else if (user?.uid === match.player2.uid) {
      opponentPhone = p1Full?.phone;
      opponentName = match.player1.realName;
    }

    return (
      <div key={match.id} className="card" style={{ padding: '15px', margin: '0', background: 'var(--card-bg, #fff)', border: match.reported ? '2px solid #ef4444' : '1px solid var(--border-color)', borderRadius: '12px', transition: 'transform 0.2s' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ fontSize: '16px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <img src={getDefaultLogo()} alt="logo" style={{ width: '25px', height: '25px', objectFit: 'contain' }} />
              <span>{match.player1.realName}</span>
            </div>

            <span style={{ margin: '0 5px', color: '#3b82f6', fontWeight: 'bold', background: 'rgba(59, 130, 246, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>
              {match.status === 'scheduled' ? 'ضد' : `${match.score1} - ${match.score2}`}
            </span> 

            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span>{match.player2.realName}</span>
              <img src={getDefaultLogo()} alt="logo" style={{ width: '25px', height: '25px', objectFit: 'contain' }} />
            </div>
          </div>

          <div>
            <span style={{ padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold', background: match.status === 'completed' ? '#10b981' : match.status === 'pending' ? '#f59e0b' : '#64748b', color: 'white' }}>
              {match.status === 'completed' ? 'مكتملة' : match.status === 'pending' ? 'جاري المراجعة' : 'مجدولة'}
            </span>
          </div>
        </div>

        {match.penalties1 !== null && match.penalties1 !== undefined && (
          <div style={{ textAlign: 'center', fontSize: '13px', color: '#f59e0b', marginTop: '10px', fontWeight: 'bold' }}>
            (حُسمت بركلات الترجيح: {match.penalties1} - {match.penalties2})
          </div>
        )}

        {opponentPhone && opponentPhone !== "لا يوجد" && match.status === 'scheduled' && (
          <div style={{ marginTop: '10px' }}>
            <a 
              href={`https://wa.me/${opponentPhone.replace(/\D/g, '')}`} 
              target="_blank" 
              rel="noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#25D366', color: 'white', padding: '6px 12px', borderRadius: '6px', textDecoration: 'none', fontSize: '13px', fontWeight: 'bold' }}
            >
              🟢 تواصل مع {opponentName} لتنسيق الميعاد
            </a>
          </div>
        )}

        {canUpload && uploadingMatchId !== match.id && (
          <button style={{ marginTop: '15px', background: isAdmin ? '#3b82f6' : 'var(--primary-color)', width: '100%' }} onClick={() => setUploadingMatchId(match.id)}>
            {isAdmin ? '📤 رفع النتيجة والهدافين (كأدمن)' : '📤 رفع النتيجة والهدافين'}
          </button>
        )}

        {isOpponent && !match.reported && (
          <button onClick={() => handleReportTamper(match.id)} style={{ marginTop: '10px', background: '#ef4444', width: '100%', padding: '8px' }}>
            ⚠️ إبلاغ الإدارة عن نتيجة خاطئة
          </button>
        )}
        
        {match.reported && (
          <div style={{ marginTop: '10px', color: '#ef4444', textAlign: 'center', fontWeight: 'bold', fontSize: '13px', padding: '8px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: '6px' }}>
            🚨 تم الإبلاغ عن هذه النتيجة وهي قيد المراجعة
          </div>
        )}

        {uploadingMatchId === match.id && (
          <form onSubmit={(e) => handleUploadResult(e, match)} style={{ marginTop: '15px', borderTop: '1px dashed var(--border-color)', paddingTop: '15px' }}>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
              <input type="number" placeholder={`أهداف ${match.player1.realName}`} required value={score1} onChange={e => setScore1(e.target.value)} />
              <input type="number" placeholder={`أهداف ${match.player2.realName}`} required value={score2} onChange={e => setScore2(e.target.value)} />
            </div>

            {match.stage === 'knockout' && score1 !== '' && score2 !== '' && score1 === score2 && (
              <div style={{ display: 'flex', gap: '10px', marginBottom: '10px', border: '1px dashed #f59e0b', padding: '10px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.05)' }}>
                <input type="number" placeholder="ركلات ترجيح المضيف" required value={penalties1} onChange={e => setPenalties1(e.target.value)} style={{ flex: 1, textAlign: 'center', borderColor: '#f59e0b' }} />
                <input type="number" placeholder="ركلات ترجيح الضيف" required value={penalties2} onChange={e => setPenalties2(e.target.value)} style={{ flex: 1, textAlign: 'center', borderColor: '#f59e0b' }} />
              </div>
            )}

            <input type="file" accept="image/*" required={!isAdmin} onChange={e => setImageFile(e.target.files[0])} style={{ marginBottom: '10px', width: '100%' }} />
            {isAdmin && <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 10px 0' }}>💡 السكرين شوت اختيارية للمدير العام.</p>}
            
            <div style={{ display: 'flex', gap: '5px' }}>
              <button type="submit" disabled={loading} style={{ background: '#10b981', flex: 2 }}>{isAdmin ? 'اعتماد فوراً' : 'إرسال للمراجعة'}</button>
              <button type="button" style={{ background: '#ef4444', flex: 1 }} onClick={() => setUploadingMatchId(null)}>إلغاء</button>
            </div>
          </form>
        )}

        {/* نظام المواجهات المباشرة H2H */}
        <div style={{ marginTop: '12px', borderTop: '1px solid var(--border-color)', paddingTop: '10px', display: 'flex', gap: '10px' }}>
          
          <button 
            onClick={() => {
              setH2hMatchId(h2hMatchId === match.id ? null : match.id);
              setChatMatchId(null); // نقفل الشات لو مفتوح
            }}
            style={{ flex: 1, background: 'var(--card-bg)', color: '#f59e0b', border: '1px solid #f59e0b', padding: '6px', fontSize: '13px' }}
          >
            ⚔️ تاريخ المواجهات
          </button>

          <button 
            onClick={() => {
              setChatMatchId(chatMatchId === match.id ? null : match.id);
              setH2hMatchId(null); // نقفل الـ H2H لو مفتوح
            }}
            style={{ position: 'relative', flex: 1, background: 'var(--card-bg)', color: 'var(--primary-color)', border: '1px solid var(--primary-color)', padding: '6px', fontSize: '13px' }}
          >
            💬 دردشة ({(match.comments || []).length})
            {(match.comments || []).length > 0 && (
              <span style={{ position: 'absolute', top: '-4px', right: '-4px', width: '10px', height: '10px', background: '#ef4444', borderRadius: '50%' }}></span>
            )}
          </button>
        </div>

        {/* عرض بيانات المواجهات المباشرة */}
        {h2hMatchId === match.id && (() => {
          // حساب المواجهات المباشرة برمجياً من الماتشات المحملة
          const h2hMatches = allMatches.filter(m => 
            m.status === 'completed' && 
            ((m.player1.uid === match.player1.uid && m.player2.uid === match.player2.uid) || 
             (m.player1.uid === match.player2.uid && m.player2.uid === match.player1.uid))
          );
          
          let p1Wins = 0, p2Wins = 0, draws = 0;
          h2hMatches.forEach(m => {
             const isP1Player1 = m.player1.uid === match.player1.uid;
             if (m.score1 > m.score2) { isP1Player1 ? p1Wins++ : p2Wins++; } 
             else if (m.score2 > m.score1) { !isP1Player1 ? p1Wins++ : p2Wins++; } 
             else { draws++; }
          });

          return (
            <div style={{ marginTop: '10px', background: 'rgba(245, 158, 11, 0.1)', padding: '15px', borderRadius: '8px', border: '1px dashed #f59e0b', textAlign: 'center' }}>
              <h4 style={{ margin: '0 0 10px 0', color: '#f59e0b' }}>📊 تاريخ المواجهات (لعبوا {h2hMatches.length})</h4>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '14px' }}>
                <span style={{ color: p1Wins > p2Wins ? '#10b981' : 'inherit' }}>{match.player1.realName}: {p1Wins} فوز</span>
                <span style={{ color: 'gray' }}>تعادل: {draws}</span>
                <span style={{ color: p2Wins > p1Wins ? '#10b981' : 'inherit' }}>{match.player2.realName}: {p2Wins} فوز</span>
              </div>
            </div>
          );
        })()}

          {chatMatchId === match.id && (
            <div style={{ marginTop: '10px', background: 'rgba(0,0,0,0.02)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
              <div style={{ maxHeight: '180px', overflowY: 'auto', marginBottom: '10px', display: 'flex', flexDirection: 'column', gap: '8px', padding: '5px' }}>
                {(match.comments || []).map((c, i) => {
                  const isMe = c.uid === user?.uid;
                  return (
                    <div key={i} style={{ 
                      alignSelf: isMe ? 'flex-start' : 'flex-end', 
                      background: isMe ? 'var(--primary-color)' : 'var(--border-color)', 
                      color: isMe ? 'white' : 'inherit',
                      padding: '8px 12px', 
                      borderRadius: '12px',
                      maxWidth: '85%',
                      fontSize: '13px',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                    }}>
                      <strong style={{ display: 'block', fontSize: '11px', opacity: 0.8 }}>{c.name}</strong>
                      <span>{c.text}</span>
                    </div>
                  );
                })}
                {(match.comments || []).length === 0 && <p style={{ fontSize: '12px', color: 'gray', textAlign: 'center' }}>لا توجد رسائل بعد. اتفق مع خصمك هنا أو توقع الفائز! 🔥</p>}
              </div>
              
              {user ? (
                <form onSubmit={(e) => handleSendComment(e, match.id)} style={{ display: 'flex', gap: '5px' }}>
                  <input 
                    type="text" 
                    placeholder="اكتب رسالة فورية..." 
                    value={commentText} 
                    onChange={(e) => setCommentText(e.target.value)} 
                    style={{ flex: 1, padding: '8px', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-color)' }}
                  />
                  <button type="submit" style={{ padding: '8px 15px', fontSize: '12px' }}>إرسال</button>
                </form>
              ) : (
                <p style={{ fontSize: '12px', color: '#ef4444', textAlign: 'center' }}>سجل دخولك للانضمام إلى الدردشة.</p>
              )}
            </div>
          )}
        </div>
    );
  };

  if (!tournament) {
    return (
      <div className="card" style={{ textAlign: 'center', marginTop: '20px' }}>
        <h2>جاري تحميل بيانات البطولة... ⏳</h2>
      </div>
    );
  }

  if (tournament.status === 'registration') {
    return (
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>البطولة لم تبدأ بعد، انتظر حتى يتم توزيع المجموعات.</h2>
      </div>
    );
  }

  const groupMatches = allMatches.filter(m => m.stage === 'group' || !m.stage);
  const knockoutMatches = allMatches.filter(m => m.stage === 'knockout');

  return (
    <div>
      {validPlayers.length > 0 && (
        <div style={{ marginBottom: '25px' }}>
          <h2>🏆 الأفضل وتكريمات البطولة الحالية</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '15px' }}>
            {topAttackPlayer && (
              <div className="card" style={{ borderTop: '4px solid #f59e0b', textAlign: 'center', padding: '15px', background: 'rgba(245, 158, 11, 0.05)' }}>
                <span style={{ fontSize: '24px' }}>🔥</span>
                <h4 style={{ margin: '5px 0' }}>أقوى خط هجوم</h4>
                <strong>{topAttackPlayer.realName}</strong>
                <div style={{ fontSize: '12px', color: 'gray' }}>سجل: {topAttackPlayer.goalsFor || 0} أهداف</div>
              </div>
            )}
            {topDefensePlayer && (
              <div className="card" style={{ borderTop: '4px solid #10b981', textAlign: 'center', padding: '15px', background: 'rgba(16, 185, 129, 0.05)' }}>
                <span style={{ fontSize: '24px' }}>🛡️</span>
                <h4 style={{ margin: '5px 0' }}>الجدار الدفاعي</h4>
                <strong>{topDefensePlayer.realName}</strong>
                <div style={{ fontSize: '12px', color: 'gray' }}>استقبل: {topDefensePlayer.goalsAgainst || 0} فقط</div>
              </div>
            )}
            {biggestWinMatch && (
              <div className="card" style={{ borderTop: '4px solid #6366f1', textAlign: 'center', padding: '15px', background: 'rgba(99, 102, 241, 0.05)' }}>
                <span style={{ fontSize: '24px' }}>⭐</span>
                <h4 style={{ margin: '5px 0' }}>صاحب الفوز الأكبر</h4>
                <strong style={{ fontSize: '13px' }}>{biggestWinMatch.player1.realName} {biggestWinMatch.score1} - {biggestWinMatch.score2} {biggestWinMatch.player2.realName}</strong>
                <div style={{ fontSize: '12px', color: 'gray', marginTop: '4px' }}>بفارق {maxGoalDiff} أهداف</div>
              </div>
            )}
          </div>
        </div>
         )}
        {winners && (winners.champion || winners.secondPlace || winners.thirdPlace) && (
  <div className="card" style={{ 
    background: 'linear-gradient(135deg, #1e1b4b, #311042)', 
    border: '2px solid #fbbf24', 
    borderRadius: '16px', 
    padding: '25px', 
    textAlign: 'center',
    marginBottom: '30px',
    boxShadow: '0 10px 30px rgba(251, 191, 36, 0.15)'
  }}>
    <h2 style={{ color: '#fbbf24', marginBottom: '20px', fontSize: '26px' }}>🏆 لوحة شرف أبطال الموسم 🏆</h2>
    
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: '20px', marginTop: '30px', minHeight: '180px' }}>
      
      {/* المركز الثاني */}
      {winners.secondPlace && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontWeight: 'bold', fontSize: '15px', color: '#cbd5e1', marginBottom: '8px' }}>
            🥈 {winners.secondPlace.realName}
          </div>
          <div style={{ 
            background: '#94a3b8', 
            width: '80px', 
            height: '100px', 
            borderRadius: '8px 8px 0 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '24px',
            fontWeight: 'bold',
            color: '#1e293b'
          }}>
            2
          </div>
        </div>
      )}

      {/* البطل - المركز الأول */}
      {winners.champion && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontSize: '30px', marginBottom: '5px' }}>👑</div>
          <div style={{ fontWeight: 'bold', fontSize: '18px', color: '#fbbf24', marginBottom: '8px' }}>
            🥇 {winners.champion.realName}
          </div>
          <div style={{ 
            background: 'linear-gradient(to top, #f59e0b, #fef08a)', 
            width: '100px', 
            height: '140px', 
            borderRadius: '8px 8px 0 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '32px',
            fontWeight: 'bold',
            color: '#78350f',
            boxShadow: '0 0 20px rgba(245, 158, 11, 0.5)'
          }}>
            1
          </div>
        </div>
      )}

      {/* المركز الثالث */}
      {winners.thirdPlace && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#b45309', marginBottom: '8px' }}>
            🥉 {winners.thirdPlace.realName}
          </div>
          <div style={{ 
            background: '#cd7f32', // لون برونزي دافئ
            width: '80px', 
            height: '70px', 
            borderRadius: '8px 8px 0 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '20px',
            fontWeight: 'bold',
            color: '#fff'
          }}>
            3
          </div>
        </div>
      )}

    </div>
  </div>
)}

      {tournament?.status === 'groups' && (
        <>
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '20px', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
            <button onClick={() => setActiveGroupTab('all')} style={{ background: activeGroupTab === 'all' ? 'var(--primary-color)' : 'var(--card-bg)', color: activeGroupTab === 'all' ? 'white' : 'var(--text-color)', whiteSpace: 'nowrap', borderRadius: '20px', padding: '8px 16px', border: '1px solid var(--border-color)' }}>الكل</button>
            {groupsList.map(g => (
               <button key={g} onClick={() => setActiveGroupTab(g)} style={{ background: activeGroupTab === g ? 'var(--primary-color)' : 'var(--card-bg)', color: activeGroupTab === g ? 'white' : 'var(--text-color)', whiteSpace: 'nowrap', borderRadius: '20px', padding: '8px 16px', border: '1px solid var(--border-color)' }}>مجموعة {g}</button>
            ))}
          </div>

          <h2>📊 جدول ترتيب المجموعات</h2>
          {renderStandings()}
          <h2 style={{ marginTop: '30px' }}>📅 مباريات دور المجموعات</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '15px', marginTop: '15px' }}>
            {groupMatches
              .filter(m => activeGroupTab === 'all' || m.player1?.group === activeGroupTab || m.player2?.group === activeGroupTab)
              .map(match => renderMatchCard(match))}
          </div>
        </>
      )}

      {tournament?.status === 'knockout' && (
        <>
          <div className="card" style={{ background: 'linear-gradient(135deg, #7f1d1d, #450a0a)', color: 'white', textAlign: 'center', marginBottom: '25px', boxShadow: '0 0 15px rgba(239, 68, 68, 0.3)' }}>
            <h2 style={{ margin: 0 }}>⚔️ مرحلة الحسم وخروج المغلوب ⚔️</h2>
          </div>

          <h2>🌳 شجرة الأدوار الإقصائية المترابطة</h2>
          <div style={{ display: 'flex', gap: '25px', overflowX: 'auto', padding: '20px 5px', alignItems: 'center', direction: 'rtl' }}>
            {['دور الـ 16', 'ربع النهائي', 'نصف النهائي', 'تحديد المركز الثالث','النهائي'].map((roundName, roundIdx) => {
              const roundMatches = knockoutMatches.filter(m => m.round === roundName);
              if (roundMatches.length === 0) return null;
              return (
                <div key={roundName} style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                  <div style={{ minWidth: '300px', display: 'flex', flexDirection: 'column', gap: '25px', background: 'rgba(255,255,255,0.02)', padding: '15px', borderRadius: '16px', border: '1px solid var(--border-color)', relative: 'relative' }}>
                    <h3 style={{ backgroundColor: 'var(--primary-color)', color: 'white', padding: '10px', borderRadius: '8px', margin: '0', textAlign: 'center', fontSize: '15px', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                      {roundName}
                    </h3>
                    {roundMatches.map(match => renderMatchCard(match))}
                  </div>
                  {roundName !== 'النهائي' && (
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      <div style={{ width: '20px', height: '2px', backgroundColor: 'var(--primary-color)', opacity: 0.5 }}></div>
                      <div style={{ fontSize: '12px', color: 'var(--primary-color)', fontWeight: 'bold' }}>◀</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ textAlign: 'center', marginTop: '30px' }}>
            <button 
              onClick={() => setShowGroupsArchive(!showGroupsArchive)} 
              style={{ background: '#4b5563', color: 'white', padding: '12px 24px', borderRadius: '8px', cursor: 'pointer', border: 'none', fontWeight: 'bold' }}
            >
              {showGroupsArchive ? '👁️ إخفاء أرشيف المجموعات' : '👁️ عرض أرشيف المجموعات'}
            </button>
          </div>

          {showGroupsArchive && (
            <div style={{ marginTop: '25px', borderTop: '2px dashed var(--border-color)', paddingTop: '25px' }}>
              <h2 style={{ color: '#f59e0b' }}>📊 أرشيف الترتيب النهائي للمجموعات</h2>
              {renderStandings()}
              <h2 style={{ marginTop: '30px', color: '#f59e0b' }}>📅 أرشيف نتائج مباريات المجموعات</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '15px', marginTop: '20px' }}>
                {groupMatches.map(match => renderMatchCard(match))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
