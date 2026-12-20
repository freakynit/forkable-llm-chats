import { useCallback, useRef, useState } from 'react';

import { IconAlert, IconCheck, IconClose } from './Icons.jsx';

export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (text, level = 'info') => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev.slice(-4), { id, text, level }]);
      const timer = setTimeout(() => dismiss(id), 6000);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  return { toasts, toast, dismiss };
}

export function Toasts({ toasts, dismiss }) {
  return (
    <div className="toasts">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.level}`}>
          {toast.level === 'error' ? <IconAlert size={15} /> : <IconCheck size={15} />}
          <span>{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => dismiss(toast.id)}>
            <IconClose size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
