import React, { useState, useEffect } from 'react';
import { db } from './firebase';
import { collection, onSnapshot, doc, writeBatch, getDocs, setDoc, updateDoc, addDoc, query, where } from 'firebase/firestore';
import toast from 'react-hot-toast';

export default function AdminPanel({ user, tournament }) {
  const [players, setPlayers] = useState([]);
  const [allMatches, setAllMatches] = useState([]);
  const [pendingMatches, setPendingMatches] = useState([]);
  
  const [groupLink, setGroupLink] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');

  const [tourName, setTourName] = useState('');
  const [tourAbout, setTourAbout] = useState('');
  const [tourRules, setTourRules] = useState('');

  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [newAdminEmail, setNewAdminEmail] = useState('');

  const [manualPlayer1, setManualPlayer1] = useState('');
  const [manualPlayer2, setManualPlayer2] = useState('');
  const [manualRound, setManualRound] = useState('دور الـ 16');

  useEffect(() => {
    if (tournament) {
      setTourName(tournament.name || '');
      setTourAbout(tournament.aboutText || '');
      setTourRules(tournament.rulesText || '');
      setGroupLink(tournament.groupLink || '');
    }
  
    const unsubPlayers = onSnapshot(collection(db, "players"), (snap) => setPlayers(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    const unsubMatches = onSnapshot(collection(db, "matches"), (snap) => {
      const matchesData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllMatches(matchesData);
      setPendingMatches(matchesData.filter(m => m.status === 'pending'));
    });
    return () => { unsubPlayers(); unsubMatches(); };
  }, [tournament]);

  const pushNotification = async (message) => {
    await addDoc(collection(db, "notifications"), { text: message, time: new Date().toISOString() });
  };

  const handleStartGroups = async () => {
    if(!window.confirm("هل أنت متأكد من إغلاق التسجيل وبدء دور المجموعات؟ (سيتم توليد جميع المباريات الممكنة لكل مجموعة تلقائياً)")) return;

    const batch = writeBatch(db);
    const tourRef = doc(db, "settings", "current_tournament");
    batch.set(tourRef, { status: 'groups' }, { merge: true });

    const groups = {};
    players.forEach(p => {
      if (p.group && p.group.trim() !== "") {
        if (!groups[p.group]) groups[p.group] = [];
        groups[p.group].push(p);
      }
    });

    Object.keys(groups).forEach(groupName => {
      const groupPlayers = groups[groupName];
      for (let i = 0; i < groupPlayers.length; i++) {
        for (let j = i + 1; j < groupPlayers.length; j++) {
          const matchRef = doc(collection(db, "matches"));
          batch.set(matchRef, {
            player1: groupPlayers[i],
            player2: groupPlayers[j],
            stage: 'group',
            groupName: groupName,
            status: 'scheduled',
            score1: null,
            score2: null,
            screenshot: null
          });
        }
      }
    });

    try {
      await batch.commit();
      await pushNotification("🚀 تم إغلاق التسجيل وتوزيع جميع مباريات دور المجموعات رسمياً!");
      toast.success("تم بدء دور المجموعات وتوليد جميع الماتشات بنجاح!");
    } catch (error) {
      toast.error("حدث خطأ أثناء توليد المباريات، تأكد من اتصالك بالإنترنت.");
    }
  };
  
  const handleDrawGroups = async () => {
    if (!window.confirm("هل تريد سحب القرعة وتوزيع اللاعبين عشوائياً على 4 مجموعات (A, B, C, D)؟")) return;
    
    const batch = writeBatch(db);
    const shuffledPlayers = [...players].sort(() => 0.5 - Math.random());
    const groupNames = ['A', 'B', 'C', 'D'];

    shuffledPlayers.forEach((player, index) => {
      const assignedGroup = groupNames[index % groupNames.length];
      const playerRef = doc(db, "players", player.id);
      batch.update(playerRef, { group: assignedGroup });
    });

    try {
      await batch.commit();
      toast.success("تم إجراء القرعة وتوزيع اللاعبين على المجموعات بنجاح! 🎲");
    } catch (error) {
      toast.error("حدث خطأ أثناء سحب القرعة.");
    }
  };
  
  const handleCancelTournament = async () => {
    const confirmCancel = window.prompt('اكتب "تأكيد" لحذف جميع اللاعبين والمباريات وتصفير النظام وبدء موسم جديد:');
    if (confirmCancel !== 'تأكيد') return;

    const batch = writeBatch(db);

    const sortedPlayers = [...players].sort((a, b) => (b.points || 0) - (a.points || 0));
    const topPlayers = sortedPlayers.slice(0, 3).map(p => ({ name: p.realName, points: p.points }));
    
    if (topPlayers.length > 0) {
      const archiveRef = doc(collection(db, "seasons_archive"));
      batch.set(archiveRef, {
        seasonName: tourName || "موسم غير مسمى",
        date: new Date().toISOString(),
        topPlayers: topPlayers
      });
    }

    const matchesSnap = await getDocs(collection(db, "matches"));
    matchesSnap.forEach(d => batch.delete(doc(db, "matches", d.id)));

    const playersSnap = await getDocs(collection(db, "players"));
    playersSnap.forEach(d => batch.delete(doc(db, "players", d.id)));

    batch.set(doc(db, "settings", "current_tournament"), { status: 'registration' }, { merge: true });
    await batch.commit();
    toast.success("تم أرشفة الموسم وتصفير النظام بالكامل وبدء موسم جديد! 🔄");
  };

  const handleUpdateTournamentInfo = async (e) => {
    e.preventDefault();
    try {
      await updateDoc(doc(db, "settings", "current_tournament"), {
        name: tourName,
        aboutText: tourAbout,
        rulesText: tourRules
      });
      toast.success("تم تحديث بيانات وقوانين البطولة بنجاح! 📝");
    } catch(err) {
      toast.error("حدث خطأ أثناء حفظ التعديلات.");
    }
  };

  const handleApprove = async (match) => {
    // التحقق من نتيجة التعادل في خروج المغلوب قبل اعتماد النتيجة
    if (match.stage === 'knockout') {
      const s1 = Number(match.score1 || 0);
      const s2 = Number(match.score2 || 0);
      const p1 = Number(match.penalties1 || 0);
      const p2 = Number(match.penalties2 || 0);

      if (s1 === s2 && p1 === p2) {
        toast.error("❌ لا يمكن اعتماد تعادل في خروج المغلوب! يرجى إدخال نتيجة ضربات الجزاء.");
        return;
      }
    }

    const batch = writeBatch(db);
    const matchRef = doc(db, "matches", match.id);
    batch.set(matchRef, { status: 'completed' }, { merge: true });

    let winnerName = "تعادل";
    if (match.score1 > match.score2) winnerName = match.player1.realName;
    else if (match.score2 > match.score1) winnerName = match.player2.realName;

    // 1. حساب النقاط لو المباراة في دور المجموعات
    if (match.stage === 'group' || !match.stage) {
      const p1Id = match.player1.uid || match.player1.id;
      const p2Id = match.player2.uid || match.player2.id;
      
      const p1Ref = doc(db, "players", p1Id);
      const p2Ref = doc(db, "players", p2Id);
      
      let p1Points = match.score1 > match.score2 ? 3 : match.score1 === match.score2 ? 1 : 0;
      let p2Points = match.score2 > match.score1 ? 3 : match.score1 === match.score2 ? 1 : 0;
      
      const p1Data = players.find(p => p.uid === p1Id || p.id === p1Id) || match.player1;
      const p2Data = players.find(p => p.uid === p2Id || p.id === p2Id) || match.player2;
      
      batch.set(p1Ref, { points: (p1Data.points || 0) + p1Points, goalsFor: (p1Data.goalsFor || 0) + Number(match.score1), goalsAgainst: (p1Data.goalsAgainst || 0) + Number(match.score2), matchesPlayed: (p1Data.matchesPlayed || 0) + 1 }, { merge: true });
      batch.set(p2Ref, { points: (p2Data.points || 0) + p2Points, goalsFor: (p2Data.goalsFor || 0) + Number(match.score2), goalsAgainst: (p2Data.goalsAgainst || 0) + Number(match.score1), matchesPlayed: (p2Data.matchesPlayed || 0) + 1 }, { merge: true });
    }

    // 2. الترقي الآلي لو المباراة في خروج المغلوب
    if (match.stage === 'knockout') {
      let winner, loser;
      const s1 = Number(match.score1 || 0);
      const s2 = Number(match.score2 || 0);
      const p1 = Number(match.penalties1 || 0);
      const p2 = Number(match.penalties2 || 0);

      if (s1 > s2 || (s1 === s2 && p1 > p2)) {
        winner = match.player1;
        loser = match.player2;
      } else {
        winner = match.player2;
        loser = match.player1;
      }

      await advanceWinner(match, winner, loser);
    }

    await batch.commit();
    
    const msg = winnerName === "تعادل" 
      ? `⚽ تعادل ${match.player1.realName} و ${match.player2.realName} بنتيجة ${match.score1}-${match.score2}`
      : `🔥 فاز ${winnerName} في مباراته بنتيجة ${Math.max(match.score1, match.score2)}-${Math.min(match.score1, match.score2)}!`;
    await pushNotification(msg);
    toast.success("تم اعتماد النتيجة وإرسال إشعار للجميع! ✅");
  };

  const handleReject = async (matchId) => {
    await setDoc(doc(db, "matches", matchId), { status: 'scheduled', score1: null, score2: null, screenshot: null }, { merge: true });
    toast.error("تم رفض النتيجة.");
  };

  const handleCreateManualKnockoutMatch = async (e) => {
    e.preventDefault();
    if (!manualPlayer1 || !manualPlayer2) return toast.error("يجب اختيار اللاعبين!");
    if (manualPlayer1 === manualPlayer2) return toast.error("لا يمكن اختيار نفس اللاعب للطرفين!");

    const p1 = players.find(p => p.id === manualPlayer1);
    const p2 = players.find(p => p.id === manualPlayer2);

    try {
      const matchRef = doc(collection(db, "matches"));
      await setDoc(matchRef, {
        player1: p1,
        player2: p2,
        stage: 'knockout',
        round: manualRound,
        status: 'scheduled',
        score1: null,
        score2: null,
        screenshot: null
      });
      toast.success(`تم إنشاء مباراة ${manualRound} بين ${p1.realName} و ${p2.realName} بنجاح! ✅`);
      await pushNotification(`⚔️ مباراة جديدة في ${manualRound}: ${p1.realName} ضد ${p2.realName}`);
      setManualPlayer1('');
      setManualPlayer2('');
    } catch (error) {
      toast.error("حدث خطأ أثناء إنشاء المباراة.");
    }
  };

  const handleAddPlayerManually = async (e) => {
    e.preventDefault();
    if (!newPlayerName) return toast.error("أكمل اسم اللاعب!");

    try {
      const fakeUid = 'manual_' + new Date().getTime();
      await setDoc(doc(db, "players", fakeUid), {
        uid: fakeUid,
        realName: newPlayerName,
        phone: newPlayerPhone || "لا يوجد",
        email: "إضافة يدوية من المدير",
        group: "",
        points: 0, goalsFor: 0, goalsAgainst: 0, matchesPlayed: 0
      });
      toast.success("تم إضافة اللاعب يدوياً بنجاح! 👤");
      setNewPlayerName(''); setNewPlayerPhone('');
    } catch (error) {
      toast.error("حدث خطأ أثناء الإضافة.");
    }
  };

  const handleUpdatePlayer = async (e) => {
    e.preventDefault();
    try {
      await updateDoc(doc(db, "players", editingPlayer.id), {
        realName: editingPlayer.realName,
        phone: editingPlayer.phone
      });
      toast.success("تم تحديث بيانات اللاعب بنجاح! 📝");
      setEditingPlayer(null);
    } catch (error) {
      toast.error("حدث خطأ أثناء التحديث.");
    }
  };

  const handleAdjustPoints = async (playerId, currentPoints, adjustment) => {
    if (!window.confirm(`هل أنت متأكد من ${adjustment > 0 ? 'إضافة' : 'خصم'} ${Math.abs(adjustment)} نقطة لهذا اللاعب؟`)) return;
    try {
      const newPoints = (currentPoints || 0) + adjustment;
      await updateDoc(doc(db, "players", playerId), { points: newPoints });
      toast.success(`تم تعديل النقاط بنجاح! الرصيد الجديد: ${newPoints}`);
    } catch (error) {
      toast.error("حدث خطأ أثناء تعديل النقاط.");
    }
  };

  const handleAddAdminEmail = async () => {
    if (!newAdminEmail) return;
    const currentAdmins = tournament?.admins || ["talaatbashar2010@gmail.com"];
    if (currentAdmins.includes(newAdminEmail)) return toast.error("موجود بالفعل.");
    await updateDoc(doc(db, "settings", "current_tournament"), { admins: [...currentAdmins, newAdminEmail] });
    setNewAdminEmail(''); toast.success("تم إضافة المدير!");
  };

  const handleRemoveAdmin = async (emailToRemove) => {
    if(emailToRemove === "talaatbashar2010@gmail.com") return toast.error("لا يمكن حذف الإيميل الأساسي!");
    const currentAdmins = tournament?.admins || [];
    const newAdmins = currentAdmins.filter(e => e !== emailToRemove);
    await updateDoc(doc(db, "settings", "current_tournament"), { admins: newAdmins });
    toast.success("تم سحب صلاحية المدير.");
  };

  const adminEmails = tournament?.admins || ["talaatbashar2010@gmail.com"];
  if (!adminEmails.includes(user?.email)) {
    return <div className="card" style={{color: 'red', textAlign: 'center'}}>لوحة مخصصة للمديرين فقط.</div>;
  }

  const handleSaveGroupLink = async () => {
    try {
      await updateDoc(doc(db, "settings", "current_tournament"), { groupLink });
      toast.success("تم حفظ رابط جروب البطولة بنجاح!");
    } catch (error) {
      toast.error("حدث خطأ أثناء الحفظ.");
    }
  };

  const handleAddContact = async (e) => {
    e.preventDefault();
    if (!newContactName || !newContactPhone) return toast.error("أدخل الاسم والرقم!");
    
    try {
      const currentContacts = tournament?.contacts || [];
      await updateDoc(doc(db, "settings", "current_tournament"), {
        contacts: [...currentContacts, { name: newContactName, phone: newContactPhone }]
      });
      setNewContactName('');
      setNewContactPhone('');
      toast.success("تم إضافة رقم الواتساب بنجاح!");
    } catch (error) {
      toast.error("حدث خطأ أثناء إضافة الرقم.");
    }
  };

  const handleRemoveContact = async (indexToRemove) => {
    try {
      const currentContacts = tournament?.contacts || [];
      const updatedContacts = currentContacts.filter((_, index) => index !== indexToRemove);
      await updateDoc(doc(db, "settings", "current_tournament"), { contacts: updatedContacts });
      toast.success("تم حذف الرقم بنجاح!");
    } catch (error) {
      toast.error("حدث خطأ أثناء الحذف.");
    }
  };

// 1. دالة لتحديد أول وثاني كل مجموعة تلقائياً بناءً على النقاط والأهداف
const getGroupTopTwo = (groupName) => {
  const groupPlayers = players.filter(p => p.group === groupName);
  
  const sorted = groupPlayers.sort((a, b) => {
    const pointsDiff = (b.points || 0) - (a.points || 0);
    if (pointsDiff !== 0) return pointsDiff;

    const aDiff = (a.goalsFor || 0) - (a.goalsAgainst || 0);
    const bDiff = (b.goalsFor || 0) - (b.goalsAgainst || 0);
    const gdDiff = bDiff - aDiff;
    if (gdDiff !== 0) return gdDiff;

    return (b.goalsFor || 0) - (a.goalsFor || 0);
  });

  return {
    first: sorted[0] || null,
    second: sorted[1] || null
  };
};

// 2. دالة توليد مباريات الأدوار الإقصائية وتوزيع اللاعبين ديناميكياً
const startKnockoutStage = async () => {
  const activeGroups = [...new Set(players.filter(p => p.group).map(p => p.group))].sort();
  
  if (activeGroups.length === 0) {
    return toast.error("لا يوجد لاعبين موزعون على مجموعات حالياً!");
  }

  const qualified = {};

  for (const g of activeGroups) {
    const { first, second } = getGroupTopTwo(g);
    if (!first || !second) {
      toast.error(`المجموعة ${g} لا تحتوي على لاعبين كافيين للتأهل (تحتاج لاعبين على الأقل)!`);
      return;
    }
    qualified[g] = { first, second };
  }

  const batch = writeBatch(db);
  let matchups = [];

  if (activeGroups.length === 2) {
    const [g1, g2] = activeGroups;
    matchups = [
      { id: 'S1', p1: qualified[g1].first, p2: qualified[g2].second, next: 'Final', round: 'نصف النهائي' },
      { id: 'S2', p1: qualified[g2].first, p2: qualified[g1].second, next: 'Final', round: 'نصف النهائي' }
    ];
  } 
  else if (activeGroups.length === 4) {
    const [g1, g2, g3, g4] = activeGroups;
    matchups = [
      { id: 'Q1', p1: qualified[g1].first, p2: qualified[g2].second, next: 'S1', round: 'ربع النهائي' },
      { id: 'Q2', p1: qualified[g3].first, p2: qualified[g4].second, next: 'S1', round: 'ربع النهائي' },
      { id: 'Q3', p1: qualified[g2].first, p2: qualified[g1].second, next: 'S2', round: 'ربع النهائي' },
      { id: 'Q4', p1: qualified[g4].first, p2: qualified[g3].second, next: 'S2', round: 'ربع النهائي' }
    ];
  } 
  else {
    return toast.error("النظام يدعم حالياً إما مجموعتين (نصف نهائي مباشر) أو 4 مجموعات لضمان توازن شجرة الأدوار.");
  }

  // التعديل الهام تم هنا: تمرير الكائن بالكامل لتجنب مشاكل العرض أو الـ uid المفقود
  matchups.forEach(m => {
    const matchRef = doc(collection(db, "matches"));
    batch.set(matchRef, {
      matchId: m.id,
      nextMatchId: m.next,
      player1: m.p1, 
      player2: m.p2,
      stage: 'knockout',
      round: m.round,
      status: 'scheduled',
      score1: null,
      score2: null,
      penalties1: null,
      penalties2: null,
      createdAt: Date.now()
    });
  });

  const tourRef = doc(db, "settings", "current_tournament");
  batch.update(tourRef, { status: 'knockout' });

  try {
    await batch.commit();
    await pushNotification("⚔️ بدأت الآن مرحلة خروج المغلوب الحاسمة وتم توزيع اللاعبين!");
    toast.success("🏆 تم إطلاق أدوار خروج المغلوب بنجاح وتحويل حالة البطولة!");
  } catch (err) {
    console.error(err);
    toast.error("حدث خطأ أثناء حفظ المباريات في قاعدة البيانات.");
  }
};

// 3. دالة الترقية التلقائية للفائز (تأخذ الفائز وترسله للمباراة التالية)
const advanceWinner = async (completedMatch, winner, loser) => {
  const batch = writeBatch(db);

  if (completedMatch.round === 'ربع النهائي') {
    const nextMatchId = completedMatch.nextMatchId; 
    const q = query(collection(db, "matches"), where("matchId", "==", nextMatchId));
    const snap = await getDocs(q);

    if (snap.empty) {
      const newMatchRef = doc(collection(db, "matches"));
      batch.set(newMatchRef, {
        matchId: nextMatchId,
        nextMatchId: 'Final',
        player1: winner,
        player2: { id: 'pending', realName: 'في انتظار الطرف الثاني...' },
        stage: 'knockout',
        round: 'نصف النهائي',
        status: 'scheduled',
        score1: null,
        score2: null,
      });
    } else {
      const matchDoc = snap.docs[0];
      batch.update(doc(db, "matches", matchDoc.id), {
        player2: winner
      });
    }
  }

  else if (completedMatch.round === 'نصف النهائي') {
    const finalQ = query(collection(db, "matches"), where("matchId", "==", "Final"));
    const finalSnap = await getDocs(finalQ);

    if (finalSnap.empty) {
      const newFinalRef = doc(collection(db, "matches"));
      batch.set(newFinalRef, {
        matchId: 'Final',
        player1: winner,
        player2: { id: 'pending', realName: 'في انتظار الطرف الثاني...' },
        stage: 'knockout',
        round: 'النهائي',
        status: 'scheduled',
        score1: null,
        score2: null,
      });
    } else {
      const finalDoc = finalSnap.docs[0];
      batch.update(doc(db, "matches", finalDoc.id), {
        player2: winner
      });
    }

    const thirdQ = query(collection(db, "matches"), where("matchId", "==", "ThirdPlace"));
    const thirdSnap = await getDocs(thirdQ);

    if (thirdSnap.empty) {
      const newThirdRef = doc(collection(db, "matches"));
      batch.set(newThirdRef, {
        matchId: 'ThirdPlace',
        player1: loser,
        player2: { id: 'pending', realName: 'في انتظار الطرف الثاني...' },
        stage: 'knockout',
        round: 'تحديد المركز الثالث',
        status: 'scheduled',
        score1: null,
        score2: null,
      });
    } else {
      const thirdDoc = thirdSnap.docs[0];
      batch.update(doc(db, "matches", thirdDoc.id), {
        player2: loser
      });
    }
  }

  else if (completedMatch.round === 'النهائي') {
    const winnersRef = doc(db, "settings", "official_winners");
    batch.set(winnersRef, {
      champion: winner,
      secondPlace: loser
    }, { merge: true });
  }

  else if (completedMatch.round === 'تحديد المركز الثالث') {
    const winnersRef = doc(db, "settings", "official_winners");
    batch.set(winnersRef, {
      thirdPlace: winner
    }, { merge: true });
  }

  await batch.commit();
};

  return (
    <div>
    {/* التعديل: إخفاء كارت توليد المباريات إذا كنا في مرحلة خروج المغلوب لتجنب التكرار والتخريب */}
    {tournament?.status !== 'knockout' && (
      <div className="card" style={{ borderTop: '4px solid var(--secondary-color)', textAlign: 'center', padding: '20px' }}>
        <h2>🏆 إطلاق أدوار خروج المغلوب الرسمية</h2>
        <p style={{ fontSize: '13px', color: '#94a3b8', marginBottom: '15px' }}>
          تأكد من انتهاء كافة مباريات المجموعات قبل الضغط على الزر لتوزيع المتأهلين بشكل صحيح.
        </p>
        <button 
          onClick={startKnockoutStage} 
          style={{ background: 'var(--secondary-color)', color: 'white', fontWeight: 'bold', padding: '12px 24px', borderRadius: '8px' }}
        >
          🔥 توليد ربع النهائي وتوزيع المسارات تلقائياً
        </button>
      </div>
    )}

    <div className="card" style={{ borderTop: '4px solid #25D366' }}>
        <h2>📞 إعدادات التواصل (صفحة عنا)</h2>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>رابط جروب البطولة:</label>
          <div style={{ display: 'flex', gap: '10px' }}>
            <input 
              type="text" 
              placeholder="ضع رابط الواتساب أو الفيس بوك هنا..." 
              value={groupLink} 
              onChange={e => setGroupLink(e.target.value)} 
              style={{ flex: 1, padding: '10px', borderRadius: '6px' }} 
            />
            <button onClick={handleSaveGroupLink} style={{ background: '#25D366' }}>💾 حفظ الرابط</button>
          </div>
        </div>

        <hr style={{ borderColor: 'var(--border-color)', margin: '20px 0' }} />

        <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>إضافة أرقام المديرين (واتساب):</label>
        <form onSubmit={handleAddContact} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '15px' }}>
          <input type="text" placeholder="اسم المدير (مثال: كابتن أحمد)" value={newContactName} onChange={e => setNewContactName(e.target.value)} style={{ flex: '1 1 200px', padding: '10px' }} required />
          <input type="text" placeholder="رقم الهاتف" value={newContactPhone} onChange={e => setNewContactPhone(e.target.value)} style={{ flex: '1 1 200px', padding: '10px' }} required />
          <button type="submit" style={{ background: '#10b981', flex: '1 1 100px' }}>➕ إضافة</button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {(tournament?.contacts || []).map((contact, index) => (
            <div key={index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-color)', padding: '10px 15px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
              <div>
                <strong>{contact.name}</strong> - <span dir="ltr">{contact.phone}</span>
              </div>
              <button type="button" onClick={() => handleRemoveContact(index)} style={{ background: '#ef4444', padding: '5px 10px', fontSize: '12px' }}>🗑️ حذف</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ borderTop: '4px solid #ef4444' }}>
        <h2>⚙️ الإدارة الرئيسية والتحكم في البطولة</h2>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
           {tournament?.status && tournament.status !== 'registration'&& (
           <>
             <button onClick={handleDrawGroups} style={{ background: '#8b5cf6', flex: '1 1 200px' }}>
                🎲 سحب القرعة الآلية وتوزيع المجموعات
             </button>
             <button onClick={handleStartGroups} style={{ background: '#3b82f6', flex: '1 1 200px' }}>
                🚀 إغلاق التسجيل وبدء البطولة
             </button>
           </>
          )}

          {tournament?.status === 'groups' && (
            <button onClick={startKnockoutStage} style={{ background: '#f59e0b', flex: '1 1 200px' }}>
              ⚔️ إنهاء المجموعات وتوليد خروج المغلوب تلقائياً
            </button>
          )}

          {/* التعديل: إظهار رسالة واضحة للمدير توضح حالة البطولة عند الدخول في مرحلة خروج المغلوب */}
          {tournament?.status === 'knockout' && (
            <div style={{ flex: '1 1 100%', textAlign: 'center', background: '#ecfdf5', color: '#10b981', padding: '15px', borderRadius: '8px', border: '1px solid #10b981', fontWeight: 'bold' }}>
              ✅ البطولة الآن في مرحلة خروج المغلوب الحاسمة. تابع النتائج وقم باعتمادها من الأسفل!
            </div>
          )}

          <button onClick={handleCancelTournament} style={{ background: '#ef4444', flex: '1 1 200px' }}>
            ⚠️ تصفير وأرشفة النظام (موسم جديد)
          </button>
        </div>
      </div>

      <div className="card" style={{ borderTop: '4px solid #8b5cf6' }}>
        <h2>📝 إعدادات ونصوص البطولة</h2>
        <form onSubmit={handleUpdateTournamentInfo} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div>
            <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>اسم البطولة / الموسم:</label>
            <input type="text" value={tourName} onChange={e => setTourName(e.target.value)} required style={{ width: '100%', padding: '10px', borderRadius: '6px' }} />
          </div>
          <div>
            <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>عن البطولة (وصف عام):</label>
            <textarea value={tourAbout} onChange={e => setTourAbout(e.target.value)} rows="3" style={{ width: '100%', padding: '10px', borderRadius: '6px', resize: 'vertical' }} />
          </div>
          <div>
            <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>قوانين وشروط البطولة:</label>
            <textarea value={tourRules} onChange={e => setTourRules(e.target.value)} rows="4" placeholder="اكتب قوانين البطولة هنا ليراها اللاعبون..." style={{ width: '100%', padding: '10px', borderRadius: '6px', resize: 'vertical' }} />
          </div>
          <button type="submit" style={{ background: '#8b5cf6' }}>💾 حفظ نصوص البطولة</button>
        </form>
      </div>

      <div className="card" style={{ borderTop: '4px solid #0ea5e9' }}>
        <h2>👤 إضافة لاعب يدوياً</h2>
        <form onSubmit={handleAddPlayerManually} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <input type="text" placeholder="اسم اللاعب" value={newPlayerName} onChange={e => setNewPlayerName(e.target.value)} style={{ flex: '1 1 200px', padding: '10px', borderRadius: '6px' }} required />
          <input type="text" placeholder="رقم الهاتف" value={newPlayerPhone} onChange={e => setNewPlayerPhone(e.target.value)} style={{ flex: '1 1 200px', padding: '10px', borderRadius: '6px' }} />
          <button type="submit" style={{ background: '#0ea5e9', flex: '1 1 100%' }}>➕ إضافة اللاعب</button>
        </form>
      </div>

      <div className="card" style={{ borderTop: '4px solid #14b8a6' }}>
        <h2>👥 المشتركون في البطولة ({players.length})</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {players.map(player => (
            <div key={player.id} style={{ padding: '15px', background: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
              {editingPlayer?.id === player.id ? (
                <form onSubmit={handleUpdatePlayer} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <input type="text" value={editingPlayer.realName} onChange={e => setEditingPlayer({...editingPlayer, realName: e.target.value})} required placeholder="اسم اللاعب" />
                  <input type="text" value={editingPlayer.phone} onChange={e => setEditingPlayer({...editingPlayer, phone: e.target.value})} required placeholder="رقم الهاتف" />
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="submit" style={{ background: '#10b981', flex: 1 }}>حفظ التعديلات ✅</button>
                    <button type="button" onClick={() => setEditingPlayer(null)} style={{ background: '#ef4444', flex: 1 }}>إلغاء ❌</button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <strong style={{ fontSize: '16px', color: 'var(--primary-color)' }}>{player.realName}</strong>
                    <span style={{ margin: '0 10px', background: 'var(--primary-color)', color: 'white', padding: '2px 8px', borderRadius: '10px', fontSize: '12px' }}>النقاط: {player.points || 0}</span>
                    <br/>
                    <span style={{ fontSize: '13px', color: 'gray' }}>📱 {player.phone} | ✉️ {player.email}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '5px' }}>
                    <button onClick={() => handleAdjustPoints(player.id, player.points, 3)} style={{ background: '#10b981', padding: '5px 10px', fontSize: '12px' }}>+3 نقاط</button>
                    <button onClick={() => handleAdjustPoints(player.id, player.points, -3)} style={{ background: '#ef4444', padding: '5px 10px', fontSize: '12px' }}>-3 نقاط</button>
                    <button onClick={() => setEditingPlayer(player)} style={{ background: '#f59e0b', padding: '5px 10px', fontSize: '12px' }}>✏️ تعديل</button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {players.length === 0 && <p style={{ textAlign: 'center' }}>لا يوجد لاعبين مسجلين حتى الآن.</p>}
        </div>
      </div>

      <div className="card" style={{ borderTop: '4px solid #6366f1' }}>
        <h2>⚔️ تحديد المتأهلين ومباريات خروج المغلوب (يدوياً)</h2>
        <form onSubmit={handleCreateManualKnockoutMatch} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={manualPlayer1} onChange={e => setManualPlayer1(e.target.value)} required style={{ flex: '1 1 200px', padding: '8px', borderRadius: '6px' }}>
            <option value="">اختر اللاعب الأول...</option>
            {players.map(p => <option key={p.id} value={p.id}>{p.realName}</option>)}
          </select>
          <span style={{fontWeight: 'bold', margin: '0 10px'}}>ضد</span>
          <select value={manualPlayer2} onChange={e => setManualPlayer2(e.target.value)} required style={{ flex: '1 1 200px', padding: '8px', borderRadius: '6px' }}>
            <option value="">اختر اللاعب الثاني...</option>
            {players.map(p => <option key={p.id} value={p.id}>{p.realName}</option>)}
          </select>
          <select value={manualRound} onChange={e => setManualRound(e.target.value)} style={{ flex: '1 1 150px', padding: '8px', borderRadius: '6px' }}>
             <option value="دور الـ 16">دور الـ 16</option>
             <option value="ربع النهائي">ربع النهائي</option>
             <option value="نصف النهائي">نصف النهائي</option>
             <option value="تحديد المركز الثالث">تحديد المركز الثالث</option>
             <option value="النهائي">النهائي</option>
          </select>
          <button type="submit" style={{ background: '#6366f1', flex: '1 1 100%' }}>
            ⚙️ إنشاء المباراة
          </button>
        </form>
      </div>

      <div className="card" style={{ borderTop: '4px solid #10b981' }}>
        <h2>🔑 قائمة مديري النظام (Admins)</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
          {adminEmails.map(admin => (
            <div key={admin} style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--bg-color)', padding: '10px', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
              <span>{admin} {admin === "talaatbashar2010@gmail.com" && "👑 (مؤسس)"}</span>
              {admin !== "talaatbashar2010@gmail.com" && (
                <button onClick={() => handleRemoveAdmin(admin)} style={{ background: 'transparent', color: '#ef4444', padding: '0', boxShadow: 'none' }}>🗑️ حذف</button>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <input type="email" placeholder="اكتب إيميل الـ Gmail" value={newAdminEmail} onChange={e => setNewAdminEmail(e.target.value)} style={{ flex: '1' }} />
          <button onClick={handleAddAdminEmail} style={{ background: '#3b82f6' }}>إضافة مدير</button>
        </div>
      </div>

      <div className="card" style={{ borderTop: '4px solid #f59e0b' }}>
        <h2>🛡️ مراجعة النتائج المعلقة ({pendingMatches.length})</h2>
        {pendingMatches.map(match => (
          <div key={match.id} style={{ marginBottom: '15px', padding: '15px', border: '1px solid var(--border-color)', borderRadius: '12px', background: 'var(--bg-color)' }}>
            <div style={{ fontSize: '18px', fontWeight: 'bold', textAlign: 'center', marginBottom: '10px' }}>
              {match.player1.realName} <span style={{ color: '#ef4444' }}>{match.score1} - {match.score2}</span> {match.player2.realName}
            </div>
            {match.screenshot && <img src={match.screenshot} alt="إثبات" style={{ width: '100%', maxWidth: '200px', display: 'block', margin: '0 auto 10px', borderRadius: '8px' }} />}
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => handleApprove(match)} style={{ background: '#10b981', flex: 1 }}>✅ اعتماد (وإرسال إشعار)</button>
              <button onClick={() => handleReject(match.id)} style={{ background: '#ef4444', flex: 1 }}>❌ رفض</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}