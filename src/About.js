import React from 'react';

export default function About({ tournament }) {
  const contacts = tournament?.contacts || [];

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto' }}>
      <div className="card" style={{ padding: '20px', marginBottom: '20px', borderTop: '4px solid var(--primary-color)' }}>
        <h2>ℹ️ عن البطولة</h2>
        <p style={{ lineHeight: '1.8', fontSize: '15px' }}>
          {tournament?.aboutText || "لم يتم إضافة تفاصيل عن البطولة بعد."}
        </p>

        <h2 style={{ marginTop: '25px', color: '#f59e0b' }}>📜 القوانين والشروط</h2>
        <p style={{ whiteSpace: 'pre-line', lineHeight: '1.8', fontSize: '15px' }}>
          {tournament?.rulesText || "لم يتم إضافة قوانين بعد."}
        </p>
      </div>

      <div className="card" style={{ padding: '20px', borderTop: '4px solid #25D366' }}>
        <h2 style={{ margin: '0 0 20px 0', textAlign: 'center' }}>📞 التواصل مع الإدارة</h2>

        {tournament?.groupLink && (
          <a 
            href={tournament.groupLink} 
            target="_blank" 
            rel="noreferrer" 
            style={{ 
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', 
              background: '#10b981', color: 'white', padding: '10px', 
              borderRadius: '8px', textDecoration: 'none', fontWeight: 'bold', 
              marginBottom: '15px', fontSize: '15px', transition: '0.2s',
              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.2)'
            }}
          >
            👥 الانضمام لجروب البطولة المباشر
          </a>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {contacts.map((contact, index) => (
            <a 
              key={index} 
              href={`https://wa.me/${contact.phone.replace(/\D/g, '')}`} 
              target="_blank" 
              rel="noreferrer" 
              style={{ 
                display: 'flex', alignItems: 'center', gap: '10px', 
                background: 'var(--bg-color)', border: '1px solid #25D366', 
                color: 'var(--text-color)', padding: '10px 12px', 
                borderRadius: '8px', textDecoration: 'none', fontWeight: 'bold',
                fontSize: '14px'
              }}
            >
              <span style={{ fontSize: '18px' }}>💬</span>
              <span>تواصل مع : {contact.name}</span>
            </a>
          ))}
          
          {contacts.length === 0 && !tournament?.groupLink && (
            <p style={{ textAlign: 'center', color: 'gray', margin: 0 }}>لا توجد وسائل تواصل مضافة حالياً.</p>
          )}
        </div>
      </div>
    </div>
  );
}