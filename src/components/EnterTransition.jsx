import { useEffect, useState } from 'react';
import './EnterTransition.css';

// Transição de entrada no sistema: aparece uma única vez quando o
// AppLayout monta (após o login ou ao recarregar já autenticado).
// O overlay some sozinho e o conteúdo entra em seguida.
// Quem usa "reduzir movimento" não vê a animação.
const EnterTransition = () => {
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => setVisible(false), 1150);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="app-enter-overlay" aria-hidden="true">
      <img src="/logo-totalsafety.png" alt="" className="app-enter-logo" />
      <div className="app-enter-bar">
        <span />
      </div>
    </div>
  );
};

export default EnterTransition;
