'use client';

import { useEffect, useState } from 'react';

function primeiroNome(nome: string): string {
  return nome.split(' ')[0] || nome;
}

function tratamento(role: string): string {
  if (role === 'aluno') return 'Dr(a).';
  if (role === 'professor' || role === 'mentor') return 'Prof(a).';
  return 'Dr(a).';
}

export default function Greeting() {
  const [nome, setNome] = useState('');
  const [role, setRole] = useState('aluno');

  useEffect(() => {
    try {
      const raw = localStorage.getItem('mt_user');
      if (raw) {
        const u = JSON.parse(raw);
        if (u?.nome) setNome(primeiroNome(u.nome));
        if (u?.role) setRole(u.role);
      }
    } catch {}
  }, []);

  return (
    <div className="greeting">
      <h2>
        Olá, {tratamento(role)}{nome ? ` ${nome}` : ''}
      </h2>
      <p className="greeting-sub">
        MH Cuidar / MH CUIDAR+ · Ginecologia &amp; Obstetrícia
      </p>
    </div>
  );
}
