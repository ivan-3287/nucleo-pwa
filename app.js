(function () {
  const { useState, useEffect, useMemo, useRef } = React;
  const h = React.createElement;

  const STORAGE_KEYS = {
    URL: 'nucleo_sheets_url',
    USER: 'nucleo_current_user',
    TASKS: 'nucleo_tasks_v1',
    HABITS: 'nucleo_habits_v1',
    PREFS: 'nucleo_prefs_v1',
    USERS_CACHE: 'nucleo_local_users_v1',
    QUICK_LOCK: 'nucleo_quick_lock_v1'
  };

  function formatTaskDue(task) {
    const raw = task && (task.dueTime || task.dueDate);
    if (!raw) return 'Hoje';
    // Older Sheets rows may contain a full ISO timestamp in dueTime or the 1899 sentinel.
    if (typeof raw === 'string' && raw.startsWith('1899-12-30')) return 'Horário não definido';
    const parsed = new Date(raw);
    if (typeof raw === 'string' && raw.includes('T') && !Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
    if (/^\d{2}:\d{2}$/.test(String(raw))) return raw;
    return 'Hoje';
  }

  function getTodayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getWeekDays() {
    const labels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const now = new Date();
    const dayOfWeek = now.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset);
    const list = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      list.push({
        iso,
        label: labels[d.getDay()],
        dayNum: String(d.getDate()).padStart(2, '0'),
        isToday: iso === getTodayISO()
      });
    }
    return list;
  }

  // --- Base64URL helpers for WebAuthn ---
  function bufferToBase64url(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64urlToBuffer(base64url) {
    const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
    const base64 = (base64url + pad).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = raw.charCodeAt(i);
    }
    return out.buffer;
  }

  async function checkBiometricSupport() {
    try {
      if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
        return false;
      }
      if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
        const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        return !!available;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  async function registerPlatformBiometric(user) {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const userId = new TextEncoder().encode(user.email || 'nucleo-user');
    const rpId = window.location.hostname;

    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Núcleo',
          id: rpId
        },
        user: {
          id: userId,
          name: user.email || 'usuario@nucleo.app',
          displayName: user.name || 'Usuário Núcleo'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000,
        attestation: 'none'
      }
    });

    if (!cred || !cred.rawId) {
      throw new Error('Credencial biométrica não retornada.');
    }
    return bufferToBase64url(cred.rawId);
  }

  async function verifyPlatformBiometric(credentialId) {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: base64urlToBuffer(credentialId),
            type: 'public-key',
            transports: ['internal']
          }
        ],
        userVerification: 'required',
        timeout: 60000
      }
    });

    return !!assertion;
  }

  const DEMO_TASKS = [
    {
      id: 't-1',
      title: 'Revisar prioridades essenciais da semana',
      notes: 'Definir 3 entregas principais antes de abrir mensagens.',
      dueTime: '08:30',
      dueDate: getTodayISO(),
      priority: 'Alta',
      completed: true
    },
    {
      id: 't-2',
      title: 'Organizar bloco de foco profundo (90 min)',
      notes: 'Silenciar notificações e concluir etapa principal do projeto.',
      dueTime: '10:00',
      dueDate: getTodayISO(),
      priority: 'Alta',
      completed: false
    },
    {
      id: 't-3',
      title: 'Confirmar compromissos de amanhã',
      notes: 'Checar horários e deslocamentos.',
      dueTime: '17:30',
      dueDate: getTodayISO(),
      priority: 'Média',
      completed: false
    }
  ];

  const DEMO_HABITS = [
    {
      id: 'h-1',
      title: 'Hidratação matinal (500 ml)',
      target: 'Diário • Manhã',
      streak: 12,
      completedDates: [getTodayISO()]
    },
    {
      id: 'h-2',
      title: 'Leitura focada de 20 páginas',
      target: 'Diário • Noite',
      streak: 7,
      completedDates: []
    },
    {
      id: 'h-3',
      title: 'Caminhada ou treino físico (30 min)',
      target: '5x na semana',
      streak: 4,
      completedDates: [getTodayISO()]
    }
  ];

  function IconNucleoMark(props) {
    const size = props.size || 28;
    const inverted = !!props.inverted;
    const bg = inverted ? '#FFFFFF' : '#0B0B0B';
    const fg = inverted ? '#0B0B0B' : '#FFFFFF';
    return h('svg', { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': 'true' },
      h('rect', { x: 2, y: 2, width: 32, height: 32, rx: 10, fill: bg }),
      h('circle', { cx: 18, cy: 18, r: 8.5, stroke: fg, strokeWidth: 1.85 }),
      h('circle', { cx: 18, cy: 18, r: 2.8, fill: fg }),
      h('line', { x1: 18, y1: 6.5, x2: 18, y2: 10.5, stroke: fg, strokeWidth: 1.85, strokeLinecap: 'round' }),
      h('line', { x1: 18, y1: 25.5, x2: 18, y2: 29.5, stroke: fg, strokeWidth: 1.85, strokeLinecap: 'round' }),
      h('line', { x1: 6.5, y1: 18, x2: 10.5, y2: 18, stroke: fg, strokeWidth: 1.85, strokeLinecap: 'round' }),
      h('line', { x1: 25.5, y1: 18, x2: 29.5, y2: 18, stroke: fg, strokeWidth: 1.85, strokeLinecap: 'round' })
    );
  }

  function SvgIcon(props) {
    const { name, size = 20, color = 'currentColor' } = props;
    const common = {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 1.75,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true'
    };

    switch (name) {
      case 'tasks':
        return h('svg', common,
          h('rect', { x: 3.5, y: 3.5, width: 17, height: 17, rx: 4.5 }),
          h('path', { d: 'M8.5 12.2l2.3 2.3 4.8-5' })
        );
      case 'habits':
        return h('svg', common,
          h('circle', { cx: 12, cy: 12, r: 8.5 }),
          h('circle', { cx: 12, cy: 12, r: 3.5 }),
          h('path', { d: 'M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2' })
        );
      case 'profile':
        return h('svg', common,
          h('circle', { cx: 12, cy: 8.5, r: 3.5 }),
          h('path', { d: 'M5 19.5c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5' })
        );
      case 'settings':
        return h('svg', common,
          h('line', { x1: 4, y1: 7, x2: 20, y2: 7 }),
          h('circle', { cx: 9, cy: 7, r: 2.3, fill: '#FFFFFF' }),
          h('line', { x1: 4, y1: 17, x2: 20, y2: 17 }),
          h('circle', { cx: 15, cy: 17, r: 2.3, fill: '#FFFFFF' })
        );
      case 'cloud':
        return h('svg', common,
          h('path', { d: 'M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.5 4.2 4.2 0 0 0 7 18z' })
        );
      case 'plus':
        return h('svg', common,
          h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }),
          h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })
        );
      case 'check':
        return h('svg', common,
          h('polyline', { points: '5 12.5 9.5 17 19 7.5' })
        );
      case 'pencil':
        return h('svg', common,
          h('path', { d: 'M15.5 4.5l4 4L8 20H4v-4L15.5 4.5z' })
        );
      case 'trash':
        return h('svg', common,
          h('polyline', { points: '4 7 20 7' }),
          h('path', { d: 'M9 7V4.8A.8.8 0 0 1 9.8 4h4.4a.8.8 0 0 1 .8.8V7' }),
          h('path', { d: 'M6.5 7l.9 12.2A1.5 1.5 0 0 0 8.9 20.6h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7' })
        );
      case 'eye':
        return h('svg', common,
          h('path', { d: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z' }),
          h('circle', { cx: 12, cy: 12, r: 2.5 })
        );
      case 'eyeOff':
        return h('svg', common,
          h('path', { d: 'M3 3l18 18' }),
          h('path', { d: 'M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.1 3.9' }),
          h('path', { d: 'M6.5 8.5A16.5 16.5 0 0 0 2.5 12s3.5 6 9.5 6c1.6 0 3-.4 4.2-1' })
        );
      case 'streak':
        return h('svg', common,
          h('polygon', { points: '13 2 5 14 12 14 11 22 19 10 12 10 13 2' })
        );
      case 'close':
        return h('svg', common,
          h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }),
          h('line', { x1: 18, y1: 6, x2: 6, y2: 18 })
        );
      case 'logout':
        return h('svg', common,
          h('path', { d: 'M10 17l5-5-5-5' }),
          h('line', { x1: 15, y1: 12, x2: 3, y2: 12 }),
          h('path', { d: 'M15 4h4a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20h-4' })
        );
      case 'sync':
        return h('svg', common,
          h('polyline', { points: '20 4 20 9 15 9' }),
          h('polyline', { points: '4 20 4 15 9 15' }),
          h('path', { d: 'M6.3 9A7.5 7.5 0 0 1 19 7l1 2M17.7 15A7.5 7.5 0 0 1 5 17l-1-2' })
        );
      case 'fingerprint':
        return h('svg', common,
          h('path', { d: 'M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4' }),
          h('path', { d: 'M14 13.12c0 2.38 0 6.38-1 8.88' }),
          h('path', { d: 'M17.29 21.02c.12-.6.43-2.3.5-3.02' }),
          h('path', { d: 'M2 12a10 10 0 0 1 18-6' }),
          h('path', { d: 'M2 16h.01' }),
          h('path', { d: 'M21.8 16c.2-2 .131-5.354 0-6' }),
          h('path', { d: 'M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2' }),
          h('path', { d: 'M8.65 22c.21-.66.45-1.32.57-2' }),
          h('path', { d: 'M9 6.8a6 6 0 0 1 9 5.2v2' })
        );
      case 'lock':
        return h('svg', common,
          h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 3 }),
          h('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' })
        );
      case 'backspace':
        return h('svg', common,
          h('path', { d: 'M21 6H9l-6 6 6 6h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z' }),
          h('line', { x1: 17, y1: 10, x2: 13, y2: 14 }),
          h('line', { x1: 13, y1: 10, x2: 17, y2: 14 })
        );
      default:
        return null;
    }
  }

  function PinKeypad(props) {
    const { value, onChange, onBiometricTap, showBiometricBtn, disabled } = props;
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

    function pressDigit(d) {
      if (disabled || value.length >= 4) return;
      onChange(value + d);
    }

    function pressBackspace() {
      if (disabled || value.length === 0) return;
      onChange(value.slice(0, -1));
    }

    const keyStyle = {
      height: 58,
      borderRadius: 16,
      border: '1px solid #EAEAEA',
      background: '#FFFFFF',
      color: '#0B0B0B',
      fontSize: '1.35rem',
      fontWeight: 600,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: disabled ? 'not-allowed' : 'pointer'
    };

    return h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px', width: '100%' } },
      // 4 PIN dots
      h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', justifyContent: 'center', height: 24 } },
        [0, 1, 2, 3].map((idx) => {
          const filled = idx < value.length;
          return h('span', {
            key: idx,
            style: {
              width: 14,
              height: 14,
              borderRadius: '50%',
              border: '1.8px solid #0B0B0B',
              background: filled ? '#0B0B0B' : 'transparent',
              transition: 'background 0.12s ease, transform 0.12s ease',
              transform: filled ? 'scale(1.08)' : 'scale(1)'
            }
          });
        })
      ),

      // 3x4 Numeric Grid
      h('div', {
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '10px',
          width: '100%',
          maxWidth: '296px'
        }
      },
        digits.map((d) =>
          h('button', {
            key: d,
            type: 'button',
            style: keyStyle,
            disabled,
            onClick: () => pressDigit(d)
          }, d)
        ),
        showBiometricBtn
          ? h('button', {
              type: 'button',
              style: { ...keyStyle, background: '#0B0B0B', color: '#FFFFFF', border: '1px solid #0B0B0B' },
              'aria-label': 'Desbloquear com impressão digital',
              disabled,
              onClick: onBiometricTap
            }, h(SvgIcon, { name: 'fingerprint', size: 24, color: '#FFFFFF' }))
          : h('div', { style: { height: 58 } }),
        h('button', {
          type: 'button',
          style: keyStyle,
          disabled,
          onClick: () => pressDigit('0')
        }, '0'),
        h('button', {
          type: 'button',
          style: { ...keyStyle, border: '1px solid transparent', background: '#F7F7F7' },
          'aria-label': 'Apagar dígito',
          disabled,
          onClick: pressBackspace
        }, h(SvgIcon, { name: 'backspace', size: 22, color: '#0B0B0B' }))
      )
    );
  }

  function BottomSheet(props) {
    const { open, onClose, title, children } = props;
    const startYRef = useRef(null);
    const [dragY, setDragY] = useState(0);

    useEffect(() => {
      if (!open) setDragY(0);
    }, [open]);

    if (!open) return null;

    return h('div', {
      className: 'sheet-backdrop',
      onClick: (e) => { if (e.target === e.currentTarget) onClose(); }
    },
      h('div', {
        className: 'sheet-panel',
        style: dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined,
        onTouchStart: (e) => { startYRef.current = e.touches[0].clientY; },
        onTouchMove: (e) => {
          if (startYRef.current === null) return;
          const delta = e.touches[0].clientY - startYRef.current;
          if (delta > 0) setDragY(delta);
        },
        onTouchEnd: () => {
          if (dragY > 90) { setDragY(0); onClose(); } else { setDragY(0); }
          startYRef.current = null;
        }
      },
        h('div', { className: 'sheet-handle' }),
        h('div', {
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }
        },
          h('h2', { style: { margin: 0, fontSize: '1.1rem', fontWeight: 700, letterSpacing: '-0.02em' } }, title),
          h('button', {
            type: 'button',
            onClick: onClose,
            'aria-label': 'Fechar janela',
            style: {
              width: 38, height: 38, borderRadius: 12, border: '1px solid #EAEAEA',
              background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
            }
          }, h(SvgIcon, { name: 'close', size: 18 }))
        ),
        children
      )
    );
  }

  async function callSheetsApi(url, payload) {
    if (!url || !url.trim()) return { ok: false, error: 'URL não configurada.' };
    const cleanUrl = url.trim();
    try {
      const res = await fetch(cleanUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch (err) {
        return { ok: false, error: 'Resposta inválida do Apps Script. Verifique a implantação.' };
      }
    } catch (netErr) {
      return { ok: false, error: 'Sem conexão com a Planilha Google no momento.' };
    }
  }

  function App() {
    const configUrl = (window.NUCLEO_CONFIG && window.NUCLEO_CONFIG.SHEETS_URL) ? window.NUCLEO_CONFIG.SHEETS_URL.trim() : '';
    const initialUrl = configUrl || localStorage.getItem(STORAGE_KEYS.URL) || '';

    useEffect(() => {
      if (configUrl) {
        localStorage.setItem(STORAGE_KEYS.URL, configUrl);
      }
    }, [configUrl]);

    const [sheetsUrl, setSheetsUrl] = useState(initialUrl);
    const [urlDraft, setUrlDraft] = useState(initialUrl);
    const [sheetModalOpen, setSheetModalOpen] = useState(false);
    const [testingUrl, setTestingUrl] = useState(false);
    const [urlStatusMsg, setUrlStatusMsg] = useState('');

    const [currentUser, setCurrentUser] = useState(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.USER);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    });

    // Quick-lock state (Biometric WebAuthn + 4-digit PIN)
    const [quickLock, setQuickLock] = useState(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.QUICK_LOCK);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    });

    const [bioSupported, setBioSupported] = useState(false);
    const [isLocked, setIsLocked] = useState(() => {
      try {
        const u = localStorage.getItem(STORAGE_KEYS.USER);
        const ql = JSON.parse(localStorage.getItem(STORAGE_KEYS.QUICK_LOCK) || 'null');
        return !!(u && ql && ql.enabled && ql.pin);
      } catch (e) {
        return false;
      }
    });

    const [unlockPinInput, setUnlockPinInput] = useState('');
    const [bioVerifying, setBioVerifying] = useState(false);
    const autoBioTriggeredRef = useRef(false);

    // PIN Setup sheet state
    const [pinSetupOpen, setPinSetupOpen] = useState(false);
    const [pinSetupStep, setPinSetupStep] = useState(1); // 1: create PIN, 2: confirm PIN, 3: biometric link
    const [pinFirstDraft, setPinFirstDraft] = useState('');
    const [pinConfirmDraft, setPinConfirmDraft] = useState('');

    useEffect(() => {
      checkBiometricSupport().then((ok) => setBioSupported(ok));
    }, []);

    useEffect(() => {
      if (quickLock) {
        localStorage.setItem(STORAGE_KEYS.QUICK_LOCK, JSON.stringify(quickLock));
      } else {
        localStorage.removeItem(STORAGE_KEYS.QUICK_LOCK);
      }
    }, [quickLock]);

    const [authView, setAuthView] = useState('login');
    const [authName, setAuthName] = useState('');
    const [authEmail, setAuthEmail] = useState('');
    const [authPass, setAuthPass] = useState('');
    const [showPass, setShowPass] = useState(false);
    const [authLoading, setAuthLoading] = useState(false);

    const [recoverStep, setRecoverStep] = useState(1);
    const [recoverCodeSent, setRecoverCodeSent] = useState('');
    const [recoverCodeInput, setRecoverCodeInput] = useState('');
    const [recoverNewPass, setRecoverNewPass] = useState('');

    const [tasks, setTasks] = useState(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.TASKS);
        return raw ? JSON.parse(raw) : DEMO_TASKS;
      } catch (e) {
        return DEMO_TASKS;
      }
    });

    const [habits, setHabits] = useState(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.HABITS);
        return raw ? JSON.parse(raw) : DEMO_HABITS;
      } catch (e) {
        return DEMO_HABITS;
      }
    });

    const [prefs, setPrefs] = useState(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.PREFS);
        return raw ? JSON.parse(raw) : { fontScale: '1', compact: false, reminders: true, haptics: true };
      } catch (e) {
        return { fontScale: '1', compact: false, reminders: true, haptics: true };
      }
    });

    const [activeTab, setActiveTab] = useState('tasks');
    const [taskFilter, setTaskFilter] = useState('all');
    const [selectedDayISO, setSelectedDayISO] = useState(getTodayISO());
    const [syncing, setSyncing] = useState(false);
    const [toast, setToast] = useState('');

    const [taskSheetOpen, setTaskSheetOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [tTitle, setTTitle] = useState('');
    const [tNotes, setTNotes] = useState('');
    const [tTime, setTTime] = useState('09:00');
    const [tPriority, setTPriority] = useState('Média');

    const [habitSheetOpen, setHabitSheetOpen] = useState(false);
    const [editingHabit, setEditingHabit] = useState(null);
    const [hTitle, setHTitle] = useState('');
    const [hTarget, setHTarget] = useState('Diário');

    const [editingField, setEditingField] = useState(null);
    const [inlineDraft, setInlineDraft] = useState('');
    const fileInputRef = useRef(null);

    function notify(msg) {
      setToast(msg);
      if (prefs.haptics && navigator.vibrate) {
        try { navigator.vibrate(14); } catch (e) {}
      }
    }

    useEffect(() => {
      if (!toast) return;
      const t = setTimeout(() => setToast(''), 3400);
      return () => clearTimeout(t);
    }, [toast]);

    useEffect(() => {
      document.documentElement.style.setProperty('--font-scale', prefs.fontScale || '1');
      localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(prefs));
    }, [prefs]);

    useEffect(() => {
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
    }, [tasks]);

    useEffect(() => {
      localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify(habits));
    }, [habits]);

    useEffect(() => {
      if (currentUser) {
        localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(STORAGE_KEYS.USER);
      }
    }, [currentUser]);

    // Auto-trigger biometric sensor once when lock screen opens if biometric credential is registered
    useEffect(() => {
      if (isLocked && quickLock && quickLock.biometricCredId && bioSupported && !autoBioTriggeredRef.current) {
        autoBioTriggeredRef.current = true;
        handleBiometricUnlock();
      }
      if (!isLocked) {
        autoBioTriggeredRef.current = false;
      }
    }, [isLocked, quickLock, bioSupported]);

    // Evaluate 4-digit PIN entry automatically on lock screen
    useEffect(() => {
      if (!isLocked || !quickLock || !quickLock.pin) return;
      if (unlockPinInput.length === 4) {
        if (unlockPinInput === quickLock.pin) {
          setUnlockPinInput('');
          setIsLocked(false);
          if (!currentUser && quickLock.savedUser) {
            setCurrentUser(quickLock.savedUser);
            pullFromCloud(quickLock.savedUser);
          }
          notify('Desbloqueado');
        } else {
          if (prefs.haptics && navigator.vibrate) {
            try { navigator.vibrate([40, 40, 40]); } catch (e) {}
          }
          notify('PIN incorreto');
          setTimeout(() => setUnlockPinInput(''), 220);
        }
      }
    }, [unlockPinInput, isLocked, quickLock]);

    // Evaluate PIN setup steps automatically
    useEffect(() => {
      if (!pinSetupOpen) return;
      if (pinSetupStep === 1 && pinFirstDraft.length === 4) {
        setTimeout(() => setPinSetupStep(2), 180);
      } else if (pinSetupStep === 2 && pinConfirmDraft.length === 4) {
        if (pinConfirmDraft === pinFirstDraft) {
          const nextLock = {
            enabled: true,
            pin: pinFirstDraft,
            biometricCredId: quickLock ? quickLock.biometricCredId || '' : '',
            savedUser: currentUser
          };
          setQuickLock(nextLock);
          if (bioSupported) {
            setPinSetupStep(3);
          } else {
            setPinSetupOpen(false);
            notify('PIN rápido de 4 dígitos ativado');
          }
        } else {
          notify('Os PINs não coincidem. Tente novamente.');
          setPinConfirmDraft('');
          setPinFirstDraft('');
          setPinSetupStep(1);
        }
      }
    }, [pinFirstDraft, pinConfirmDraft, pinSetupStep, pinSetupOpen]);

    async function handleBiometricUnlock() {
      if (!quickLock || !quickLock.biometricCredId || bioVerifying) return;
      setBioVerifying(true);
      try {
        const verified = await verifyPlatformBiometric(quickLock.biometricCredId);
        if (verified) {
          setUnlockPinInput('');
          setIsLocked(false);
          if (!currentUser && quickLock.savedUser) {
            setCurrentUser(quickLock.savedUser);
            pullFromCloud(quickLock.savedUser);
          }
          notify('Desbloqueado com impressão digital');
        }
      } catch (err) {
        notify('Use seu PIN de 4 dígitos para entrar');
      } finally {
        setBioVerifying(false);
      }
    }

    async function handleEnableBiometricInSetup() {
      if (!currentUser) return;
      setBioVerifying(true);
      try {
        const credId = await registerPlatformBiometric(currentUser);
        setQuickLock((prev) => ({
          ...(prev || { enabled: true, pin: pinFirstDraft, savedUser: currentUser }),
          biometricCredId: credId,
          savedUser: currentUser
        }));
        setPinSetupOpen(false);
        notify('Impressão digital e PIN ativados');
      } catch (err) {
        setPinSetupOpen(false);
        notify('Este app usará o PIN de 4 dígitos para desbloqueio');
      } finally {
        setBioVerifying(false);
      }
    }

    function openPinSetupFlow() {
      setPinFirstDraft('');
      setPinConfirmDraft('');
      setPinSetupStep(1);
      setPinSetupOpen(true);
    }

    async function syncToCloud(nextTasks, nextHabits, nextUser) {
      const targetUser = nextUser || currentUser;
      if (!sheetsUrl || !targetUser || targetUser.isDemo) return;
      setSyncing(true);
      try {
        await callSheetsApi(sheetsUrl, {
          action: 'syncAll',
          email: targetUser.email,
          name: targetUser.name,
          bio: targetUser.bio || '',
          goal: targetUser.goal || '',
          tasks: nextTasks || tasks,
          habits: nextHabits || habits
        });
      } finally {
        setSyncing(false);
      }
    }

    async function pullFromCloud(userObj) {
      if (!sheetsUrl || !userObj || userObj.isDemo) return;
      setSyncing(true);
      try {
        const res = await callSheetsApi(sheetsUrl, {
          action: 'getData',
          email: userObj.email
        });
        if (res && res.ok) {
          if (Array.isArray(res.tasks) && res.tasks.length > 0) setTasks(res.tasks);
          if (Array.isArray(res.habits) && res.habits.length > 0) setHabits(res.habits);
        }
      } finally {
        setSyncing(false);
      }
    }

    async function handleTestAndSaveUrl() {
      const clean = urlDraft.trim();
      if (!clean.toLowerCase().startsWith('https://script.google.com/')) {
        setUrlStatusMsg('Cole uma URL válida iniciada com https://script.google.com/');
        return;
      }
      setTestingUrl(true);
      setUrlStatusMsg('');
      try {
        const res = await callSheetsApi(clean, { action: 'ping' });
        if (res && res.ok) {
          setSheetsUrl(clean);
          localStorage.setItem(STORAGE_KEYS.URL, clean);
          setUrlStatusMsg('Planilha conectada e abas verificadas com sucesso.');
          notify('Google Planilhas conectado');
        } else {
          setUrlStatusMsg(res.error || 'Não foi possível validar o script. Verifique as permissões.');
        }
      } finally {
        setTestingUrl(false);
      }
    }

    async function handleLogin(e) {
      e.preventDefault();
      const email = authEmail.trim().toLowerCase();
      if (!email || !authPass) {
        notify('Preencha e-mail e senha');
        return;
      }
      setAuthLoading(true);
      try {
        const localUsers = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS_CACHE) || '{}');
        const localMatch = localUsers[email] && localUsers[email].password === authPass ? localUsers[email].profile : null;

        if (sheetsUrl) {
          const res = await callSheetsApi(sheetsUrl, { action: 'login', email, password: authPass });
          if (res && res.ok && res.user) {
            const u = {
              name: res.user.name || email.split('@')[0],
              email: res.user.email || email,
              bio: res.user.bio || 'Foco em consistência diária e clareza.',
              goal: res.user.goal || 'Concluir 100% dos hábitos essenciais',
              isDemo: false
            };
            localUsers[email] = { password: authPass, profile: u };
            localStorage.setItem(STORAGE_KEYS.USERS_CACHE, JSON.stringify(localUsers));
            setCurrentUser(u);
            if (quickLock && quickLock.savedUser && quickLock.savedUser.email === u.email) {
              setQuickLock({ ...quickLock, savedUser: u });
            }
            await pullFromCloud(u);
            notify(`Bem-vindo, ${u.name}`);
            return;
          }

          if (localMatch) {
            await callSheetsApi(sheetsUrl, {
              action: 'register',
              name: localMatch.name,
              email,
              password: authPass
            });
            setCurrentUser(localMatch);
            await syncToCloud(tasks, habits, localMatch);
            notify(`Bem-vindo, ${localMatch.name}`);
            return;
          }

          notify((res && res.error) || 'E-mail ou senha não encontrados');
          return;
        }

        if (localMatch) {
          setCurrentUser(localMatch);
          notify(`Bem-vindo, ${localMatch.name}`);
        } else {
          notify('E-mail ou senha não encontrados');
        }
      } finally {
        setAuthLoading(false);
      }
    }

    async function handleRegister(e) {
      e.preventDefault();
      const name = authName.trim();
      const email = authEmail.trim().toLowerCase();
      if (!name || !email || authPass.length < 4) {
        notify('Preencha nome, e-mail e senha (mín. 4 dígitos)');
        return;
      }
      setAuthLoading(true);
      try {
        const profile = {
          name,
          email,
          bio: 'Construindo rotinas simples e sustentáveis.',
          goal: 'Manter constância semanal sem falhas',
          isDemo: false
        };
        if (sheetsUrl) {
          const res = await callSheetsApi(sheetsUrl, {
            action: 'register',
            name,
            email,
            password: authPass
          });
          if (!res || !res.ok) {
            notify((res && res.error) || 'Não foi possível criar a conta.');
            return;
          }
        }
        const localUsers = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS_CACHE) || '{}');
        localUsers[email] = { password: authPass, profile };
        localStorage.setItem(STORAGE_KEYS.USERS_CACHE, JSON.stringify(localUsers));
        setCurrentUser(profile);
        await syncToCloud(tasks, habits, profile);
        notify('Conta criada com sucesso');
      } finally {
        setAuthLoading(false);
      }
    }

    function handleDemoLogin() {
      const demo = {
        name: 'Visitante Núcleo',
        email: 'demo@nucleo.app',
        bio: 'Foco em execução diária sem distrações.',
        goal: 'Completar 3 tarefas e 3 hábitos por dia',
        isDemo: true
      };
      setCurrentUser(demo);
      setTasks(DEMO_TASKS);
      setHabits(DEMO_HABITS);
      notify('Modo demonstração ativado');
    }

    async function handleRecoverSubmit(e) {
      e.preventDefault();
      const email = authEmail.trim().toLowerCase();
      if (recoverStep === 1) {
        if (!email) { notify('Informe seu e-mail cadastrado'); return; }
        const code = String(Math.floor(100000 + Math.random() * 900000));
        setRecoverCodeSent(code);
        setRecoverStep(2);
        notify(`Código gerado: ${code}`);
      } else if (recoverStep === 2) {
        if (recoverCodeInput.trim() !== recoverCodeSent) {
          notify('Código incorreto. Verifique os 6 dígitos.');
          return;
        }
        setRecoverStep(3);
      } else if (recoverStep === 3) {
        if (recoverNewPass.length < 4) {
          notify('A nova senha deve ter no mínimo 4 caracteres');
          return;
        }
        setAuthLoading(true);
        try {
          if (sheetsUrl) {
            await callSheetsApi(sheetsUrl, { action: 'resetPassword', email, newPassword: recoverNewPass });
          }
          const localUsers = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS_CACHE) || '{}');
          if (localUsers[email]) {
            localUsers[email].password = recoverNewPass;
            localStorage.setItem(STORAGE_KEYS.USERS_CACHE, JSON.stringify(localUsers));
          }
          notify('Senha redefinida com sucesso');
          setAuthView('login');
          setRecoverStep(1);
          setRecoverCodeInput('');
          setRecoverNewPass('');
        } finally {
          setAuthLoading(false);
        }
      }
    }

    function openNewTaskSheet() {
      setEditingTask(null);
      setTTitle('');
      setTNotes('');
      setTTime('09:00');
      setTPriority('Média');
      setTaskSheetOpen(true);
    }

    function openEditTaskSheet(task) {
      setEditingTask(task);
      setTTitle(task.title);
      setTNotes(task.notes || '');
      setTTime(task.dueTime || '09:00');
      setTPriority(task.priority || 'Média');
      setTaskSheetOpen(true);
    }

    function saveTaskForm(e) {
      e.preventDefault();
      if (!tTitle.trim()) { notify('Digite o título da tarefa'); return; }
      let updated;
      if (editingTask) {
        updated = tasks.map((item) =>
          item.id === editingTask.id
            ? { ...item, title: tTitle.trim(), notes: tNotes.trim(), dueTime: tTime, priority: tPriority }
            : item
        );
        notify('Tarefa atualizada');
      } else {
        updated = [{
          id: 't-' + Date.now(),
          title: tTitle.trim(),
          notes: tNotes.trim(),
          dueTime: tTime,
          dueDate: getTodayISO(),
          priority: tPriority,
          completed: false
        }, ...tasks];
        notify('Tarefa adicionada');
      }
      setTasks(updated);
      setTaskSheetOpen(false);
      syncToCloud(updated, habits);
    }

    function toggleTask(id) {
      const updated = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
      setTasks(updated);
      syncToCloud(updated, habits);
    }

    function deleteTask(id) {
      const updated = tasks.filter((t) => t.id !== id);
      setTasks(updated);
      setTaskSheetOpen(false);
      notify('Tarefa removida');
      syncToCloud(updated, habits);
    }

    function openNewHabitSheet() {
      setEditingHabit(null);
      setHTitle('');
      setHTarget('Diário');
      setHabitSheetOpen(true);
    }

    function openEditHabitSheet(habit) {
      setEditingHabit(habit);
      setHTitle(habit.title);
      setHTarget(habit.target || 'Diário');
      setHabitSheetOpen(true);
    }

    function saveHabitForm(e) {
      e.preventDefault();
      if (!hTitle.trim()) { notify('Digite o nome do hábito'); return; }
      let updated;
      if (editingHabit) {
        updated = habits.map((item) =>
          item.id === editingHabit.id ? { ...item, title: hTitle.trim(), target: hTarget.trim() || 'Diário' } : item
        );
        notify('Hábito atualizado');
      } else {
        updated = [...habits, {
          id: 'h-' + Date.now(),
          title: hTitle.trim(),
          target: hTarget.trim() || 'Diário',
          streak: 0,
          completedDates: []
        }];
        notify('Hábito criado');
      }
      setHabits(updated);
      setHabitSheetOpen(false);
      syncToCloud(tasks, updated);
    }

    function toggleHabitDay(habitId, dayISO) {
      const updated = habits.map((hab) => {
        if (hab.id !== habitId) return hab;
        const exists = (hab.completedDates || []).includes(dayISO);
        const nextDates = exists
          ? hab.completedDates.filter((d) => d !== dayISO)
          : [...(hab.completedDates || []), dayISO];
        const nextStreak = exists ? Math.max(0, (hab.streak || 1) - 1) : (hab.streak || 0) + 1;
        return { ...hab, completedDates: nextDates, streak: nextStreak };
      });
      setHabits(updated);
      syncToCloud(tasks, updated);
    }

    function deleteHabit(id) {
      const updated = habits.filter((item) => item.id !== id);
      setHabits(updated);
      setHabitSheetOpen(false);
      notify('Hábito excluído');
      syncToCloud(tasks, updated);
    }

    function handleExportBackup() {
      const payload = { app: 'Núcleo PWA', exportedAt: new Date().toISOString(), user: currentUser, tasks, habits };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nucleo-backup-${getTodayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Backup JSON baixado');
    }

    function handleImportBackup(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (Array.isArray(parsed.tasks)) setTasks(parsed.tasks);
          if (Array.isArray(parsed.habits)) setHabits(parsed.habits);
          notify('Backup restaurado com sucesso');
          syncToCloud(parsed.tasks || tasks, parsed.habits || habits);
        } catch (err) {
          notify('Arquivo JSON inválido');
        }
      };
      reader.readAsText(file);
    }

    const completedTasksCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);
    const taskProgressPct = tasks.length > 0 ? Math.round((completedTasksCount / tasks.length) * 100) : 0;

    const filteredTasks = useMemo(() => {
      if (taskFilter === 'pending') return tasks.filter((t) => !t.completed);
      if (taskFilter === 'done') return tasks.filter((t) => t.completed);
      return tasks;
    }, [tasks, taskFilter]);

    const weekDays = useMemo(() => getWeekDays(), []);
    const bestStreak = useMemo(() => habits.reduce((max, item) => Math.max(max, item.streak || 0), 0), [habits]);

    // =========================================================================
    // QUICK UNLOCK SCREEN (Fingerprint WebAuthn + 4-Digit PIN Keypad)
    // =========================================================================
    const lockUser = currentUser || (quickLock && quickLock.savedUser);
    if (isLocked && quickLock && quickLock.enabled && lockUser) {
      const hasBio = !!(quickLock.biometricCredId && bioSupported);
      return h('div', { className: 'app-shell' },
        toast ? h('div', { className: 'toast-banner', role: 'status' }, h('span', null, toast)) : null,
        h('div', {
          style: {
            flex: 1,
            padding: 'calc(40px + env(safe-area-inset-top, 0px)) 24px 32px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '24px'
          }
        },
          h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '10px' } },
            h(IconNucleoMark, { size: 46 }),
            h('div', { style: { marginTop: '4px' } },
              h('div', { style: { fontSize: '1.15rem', fontWeight: 700, letterSpacing: '-0.02em' } }, lockUser.name),
              h('div', { style: { fontSize: '0.82rem', color: '#737373', marginTop: '2px' } },
                hasBio ? 'Toque no sensor digital ou digite seu PIN' : 'Digite seu PIN de 4 dígitos para entrar'
              )
            )
          ),

          h('div', { style: { width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' } },
            h(PinKeypad, {
              value: unlockPinInput,
              onChange: (val) => {
                if (prefs.haptics && navigator.vibrate) {
                  try { navigator.vibrate(10); } catch (e) {}
                }
                setUnlockPinInput(val);
              },
              showBiometricBtn: hasBio,
              onBiometricTap: handleBiometricUnlock,
              disabled: bioVerifying
            }),
            hasBio
              ? h('button', {
                  type: 'button',
                  className: 'btn-secondary',
                  style: { minHeight: 42, padding: '0 16px', fontSize: '0.82rem' },
                  disabled: bioVerifying,
                  onClick: handleBiometricUnlock
                }, h(SvgIcon, { name: 'fingerprint', size: 18 }), bioVerifying ? 'Aguardando sensor...' : 'Usar impressão digital')
              : null
          ),

          h('button', {
            type: 'button',
            onClick: () => {
              setUnlockPinInput('');
              setIsLocked(false);
              setCurrentUser(null);
            },
            style: {
              border: 'none',
              background: 'none',
              padding: '8px',
              fontSize: '0.83rem',
              fontWeight: 600,
              color: '#525252',
              textDecoration: 'underline',
              cursor: 'pointer'
            }
          }, 'Entrar com e-mail e senha')
        )
      );
    }

    // =========================================================================
    // LOGIN / REGISTER / RECOVER SCREEN (Clean native layout)
    // =========================================================================
    if (!currentUser) {
      const hasSavedQuickUnlock = !!(quickLock && quickLock.enabled && quickLock.pin && quickLock.savedUser);

      return h('div', { className: 'app-shell' },
        toast ? h('div', { className: 'toast-banner', role: 'status' }, h('span', null, toast)) : null,
        h('div', {
          style: {
            flex: 1,
            padding: 'calc(44px + env(safe-area-inset-top, 0px)) 24px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '28px'
          }
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' } },
            h(IconNucleoMark, { size: 48 }),
            h('div', null,
              h('h1', { style: { margin: 0, fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.03em' } }, 'Núcleo'),
              h('p', { style: { margin: '2px 0 0', fontSize: '0.88rem', color: '#525252' } }, 'Hábitos & Tarefas Essenciais')
            )
          ),

          authView === 'login' && h('form', {
            onSubmit: handleLogin,
            style: { display: 'flex', flexDirection: 'column', gap: '14px' }
          },
            hasSavedQuickUnlock
              ? h('button', {
                  type: 'button',
                  className: 'btn-primary',
                  style: { marginBottom: '4px' },
                  onClick: () => {
                    setUnlockPinInput('');
                    setIsLocked(true);
                  }
                },
                  h(SvgIcon, { name: quickLock.biometricCredId && bioSupported ? 'fingerprint' : 'lock', size: 19, color: '#FFFFFF' }),
                  `Entrar rápido como ${quickLock.savedUser.name.split(' ')[0]}`
                )
              : null,

            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'E-mail'),
              h('input', {
                className: 'input-field',
                type: 'email',
                inputMode: 'email',
                autoComplete: 'email',
                placeholder: 'voce@exemplo.com',
                value: authEmail,
                onChange: (e) => setAuthEmail(e.target.value)
              })
            ),
            h('div', null,
              h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' } },
                h('label', { style: { fontSize: '0.8rem', fontWeight: 600 } }, 'Senha'),
                h('button', {
                  type: 'button',
                  onClick: () => { setAuthView('recover'); setRecoverStep(1); },
                  style: {
                    border: 'none', background: 'none', padding: 0, fontSize: '0.78rem',
                    fontWeight: 600, color: '#0B0B0B', textDecoration: 'underline', cursor: 'pointer'
                  }
                }, 'Esqueci minha senha')
              ),
              h('div', { style: { position: 'relative' } },
                h('input', {
                  className: 'input-field',
                  type: showPass ? 'text' : 'password',
                  autoComplete: 'current-password',
                  placeholder: '••••••••',
                  style: { paddingRight: '46px' },
                  value: authPass,
                  onChange: (e) => setAuthPass(e.target.value)
                }),
                h('button', {
                  type: 'button',
                  onClick: () => setShowPass(!showPass),
                  'aria-label': 'Mostrar ou ocultar senha',
                  style: {
                    position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                    width: 38, height: 38, border: 'none', background: 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#525252'
                  }
                }, h(SvgIcon, { name: showPass ? 'eyeOff' : 'eye', size: 18 }))
              )
            ),
            h('button', {
              type: 'submit',
              className: hasSavedQuickUnlock ? 'btn-secondary' : 'btn-primary',
              style: hasSavedQuickUnlock ? { width: '100%', minHeight: 48 } : undefined,
              disabled: authLoading
            },
              authLoading ? 'Entrando...' : 'Entrar no Núcleo'
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%', minHeight: 46 },
              onClick: handleDemoLogin
            }, 'Entrar com conta demonstração'),
            h('div', { style: { textAlign: 'center', marginTop: '6px', fontSize: '0.85rem', color: '#525252' } },
              'Ainda não tem conta? ',
              h('button', {
                type: 'button',
                onClick: () => setAuthView('register'),
                style: {
                  border: 'none', background: 'none', padding: 0, fontWeight: 700,
                  color: '#0B0B0B', textDecoration: 'underline', cursor: 'pointer'
                }
              }, 'Criar conta')
            )
          ),

          authView === 'register' && h('form', {
            onSubmit: handleRegister,
            style: { display: 'flex', flexDirection: 'column', gap: '14px' }
          },
            h('h2', { style: { margin: 0, fontSize: '1.2rem', fontWeight: 700 } }, 'Criar nova conta'),
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'Seu nome'),
              h('input', {
                className: 'input-field',
                type: 'text',
                autoComplete: 'name',
                placeholder: 'Como quer ser chamado',
                value: authName,
                onChange: (e) => setAuthName(e.target.value)
              })
            ),
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'E-mail'),
              h('input', {
                className: 'input-field',
                type: 'email',
                inputMode: 'email',
                autoComplete: 'email',
                placeholder: 'voce@exemplo.com',
                value: authEmail,
                onChange: (e) => setAuthEmail(e.target.value)
              })
            ),
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'Senha'),
              h('input', {
                className: 'input-field',
                type: 'password',
                autoComplete: 'new-password',
                placeholder: 'Mínimo 4 caracteres',
                value: authPass,
                onChange: (e) => setAuthPass(e.target.value)
              })
            ),
            h('button', { type: 'submit', className: 'btn-primary', disabled: authLoading },
              authLoading ? 'Criando conta...' : 'Concluir cadastro'
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: () => setAuthView('login')
            }, 'Voltar para login')
          ),

          authView === 'recover' && h('form', {
            onSubmit: handleRecoverSubmit,
            style: { display: 'flex', flexDirection: 'column', gap: '14px' }
          },
            h('h2', { style: { margin: 0, fontSize: '1.2rem', fontWeight: 700 } }, `Recuperar senha (${recoverStep}/3)`),
            recoverStep === 1 && h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'E-mail da conta'),
              h('input', {
                className: 'input-field',
                type: 'email',
                inputMode: 'email',
                placeholder: 'voce@exemplo.com',
                value: authEmail,
                onChange: (e) => setAuthEmail(e.target.value)
              })
            ),
            recoverStep === 2 && h('div', null,
              h('p', { style: { fontSize: '0.82rem', color: '#525252', marginTop: 0 } },
                `Digite o código de verificação de 6 dígitos (${recoverCodeSent}):`
              ),
              h('input', {
                className: 'input-field',
                type: 'text',
                inputMode: 'numeric',
                maxLength: 6,
                placeholder: '000000',
                value: recoverCodeInput,
                onChange: (e) => setRecoverCodeInput(e.target.value)
              })
            ),
            recoverStep === 3 && h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' } }, 'Nova senha'),
              h('input', {
                className: 'input-field',
                type: 'password',
                placeholder: 'Digite a nova senha',
                value: recoverNewPass,
                onChange: (e) => setRecoverNewPass(e.target.value)
              })
            ),
            h('button', { type: 'submit', className: 'btn-primary', disabled: authLoading },
              recoverStep === 1 ? 'Gerar código' : recoverStep === 2 ? 'Validar código' : 'Salvar nova senha'
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: () => setAuthView('login')
            }, 'Cancelar')
          ),

          h('div', { style: { textAlign: 'center', fontSize: '0.75rem', color: '#8A8A8A' } },
            'Núcleo • Organização essencial com sincronização em nuvem'
          )
        )
      );
    }

    const tabTitles = { tasks: 'Tarefas', habits: 'Hábitos', profile: 'Meu Perfil', settings: 'Ajustes' };
    const quickLockActive = !!(quickLock && quickLock.enabled && quickLock.pin);

    return h('div', { className: 'app-shell' },
      toast ? h('div', { className: 'toast-banner', role: 'status' }, h('span', null, toast)) : null,

      h('header', { className: 'top-header' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
          h(IconNucleoMark, { size: 32 }),
          h('div', null,
            h('h1', { style: { margin: 0, fontSize: '1.12rem', fontWeight: 700, letterSpacing: '-0.02em' } }, tabTitles[activeTab]),
            h('span', { style: { fontSize: '0.73rem', color: '#737373' } },
              syncing ? 'Sincronizando...' : (sheetsUrl && !currentUser.isDemo ? 'Sincronizado na nuvem' : 'Armazenamento local')
            )
          )
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          quickLockActive
            ? h('button', {
                type: 'button',
                onClick: () => { setUnlockPinInput(''); setIsLocked(true); },
                'aria-label': 'Bloquear aplicativo',
                style: {
                  width: 40, height: 40, borderRadius: 12, border: '1px solid #EAEAEA',
                  background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                }
              }, h(SvgIcon, { name: 'lock', size: 18 }))
            : null,
          sheetsUrl && !currentUser.isDemo
            ? h('button', {
                type: 'button',
                onClick: () => pullFromCloud(currentUser).then(() => notify('Dados atualizados')),
                'aria-label': 'Sincronizar agora',
                style: {
                  width: 40, height: 40, borderRadius: 12, border: '1px solid #EAEAEA',
                  background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                }
              }, h(SvgIcon, { name: 'sync', size: 18 }))
            : null
        )
      ),

      h('main', { className: 'main-scroll' },
        activeTab === 'tasks' && [
          h('div', { key: 'task-summary', className: 'card-dark task-progress-panel' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px' } },
              h('span', { style: { fontSize: '0.82rem', color: '#CCCCCC', fontWeight: 500 } }, 'Progresso de hoje'),
              h('span', { style: { fontSize: '1.35rem', fontWeight: 700 } }, `${completedTasksCount}/${tasks.length}`)
            ),
            h('div', { style: { width: '100%', height: 7, borderRadius: 99, background: '#2A2A2A', overflow: 'hidden' } },
              h('div', {
                style: {
                  width: `${taskProgressPct}%`, height: '100%', background: '#FFFFFF',
                  borderRadius: 99, transition: 'width 0.25s ease'
                }
              })
            )
          ),

          h('div', { key: 'task-filters', style: { display: 'flex', gap: '8px' } },
            [
              { id: 'all', label: `Todas (${tasks.length})` },
              { id: 'pending', label: `Pendentes (${tasks.filter((t) => !t.completed).length})` },
              { id: 'done', label: `Concluídas (${completedTasksCount})` }
            ].map((f) => {
              const active = taskFilter === f.id;
              return h('button', {
                key: f.id,
                type: 'button',
                onClick: () => setTaskFilter(f.id),
                style: {
                  minHeight: 38, padding: '0 14px', borderRadius: 11,
                  border: active ? '1px solid #0B0B0B' : '1px solid #EAEAEA',
                  background: active ? '#0B0B0B' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#0B0B0B',
                  fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer'
                }
              }, f.label);
            })
          ),

          filteredTasks.length === 0
            ? h('div', { key: 'empty-tasks', className: 'card-outline', style: { textAlign: 'center', padding: '32px 16px' } },
                h('p', { style: { margin: 0, fontWeight: 600, fontSize: '0.95rem' } }, 'Nenhuma tarefa nesta lista'),
                h('p', { style: { margin: '6px 0 0', fontSize: '0.82rem', color: '#737373' } }, 'Toque no botão + para adicionar uma nova tarefa.')
              )
            : h('div', { key: 'task-list', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                filteredTasks.map((task) =>
                  h('div', {
                    key: task.id,
                    className: 'card-outline task-row',
                    style: {
                      padding: prefs.compact ? '11px 14px' : '14px 16px',
                      display: 'flex', alignItems: 'center', gap: '12px'
                    }
                  },
                    h('button', {
                      type: 'button',
                      onClick: () => toggleTask(task.id),
                      'aria-label': task.completed ? 'Desmarcar tarefa' : 'Concluir tarefa',
                      style: {
                        width: 28, height: 28, minWidth: 28, borderRadius: 9, border: '1.8px solid #0B0B0B',
                        background: task.completed ? '#0B0B0B' : '#FFFFFF', color: '#FFFFFF',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                      }
                    }, task.completed ? h(SvgIcon, { name: 'check', size: 15, color: '#FFFFFF' }) : null),

                    h('div', {
                      onClick: () => openEditTaskSheet(task),
                      style: { flex: 1, cursor: 'pointer', minWidth: 0 }
                    },
                      h('div', {
                        style: {
                          fontSize: '0.92rem', fontWeight: 600,
                          textDecoration: task.completed ? 'line-through' : 'none',
                          color: task.completed ? '#8A8A8A' : '#0B0B0B',
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                        }
                      }, task.title),
                      h('div', { style: { fontSize: '0.76rem', color: '#737373', marginTop: '3px' } },
                        `${formatTaskDue(task)} • Prioridade ${task.priority || 'Média'}`
                      )
                    )
                  )
                )
              )
        ],

        activeTab === 'habits' && [
          h('div', { key: 'habit-week-card', className: 'card-dark habit-week-panel' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' } },
              h('span', { style: { fontSize: '0.84rem', fontWeight: 600, color: '#FFFFFF' } }, 'Consistência semanal'),
              h('span', { style: { fontSize: '0.78rem', color: '#CCCCCC' } }, `Melhor sequência: ${bestStreak}d`)
            ),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' } },
              weekDays.map((day) => {
                const doneOnDay = habits.filter((hab) => (hab.completedDates || []).includes(day.iso)).length;
                const ratio = habits.length > 0 ? doneOnDay / habits.length : 0;
                const selected = selectedDayISO === day.iso;
                return h('button', {
                  key: day.iso,
                  type: 'button',
                  onClick: () => setSelectedDayISO(day.iso),
                  style: {
                    border: selected ? '1.5px solid #FFFFFF' : '1px solid #2B2B2B',
                    background: selected ? '#FFFFFF' : '#171717',
                    color: selected ? '#0B0B0B' : '#FFFFFF',
                    borderRadius: 12, padding: '8px 4px', display: 'flex', flexDirection: 'column',
                    alignItems: 'center', gap: '4px', cursor: 'pointer'
                  }
                },
                  h('span', { style: { fontSize: '0.68rem', opacity: 0.8 } }, day.label),
                  h('span', { style: { fontSize: '0.84rem', fontWeight: 700 } }, day.dayNum),
                  h('span', {
                    style: {
                      width: 6, height: 6, borderRadius: '50%',
                      background: ratio > 0 ? (selected ? '#0B0B0B' : '#FFFFFF') : 'transparent'
                    }
                  })
                );
              })
            )
          ),

          habits.length === 0
            ? h('div', { key: 'empty-habits', className: 'card-outline', style: { textAlign: 'center', padding: '32px 16px' } },
                h('p', { style: { margin: 0, fontWeight: 600 } }, 'Nenhum hábito cadastrado'),
                h('p', { style: { margin: '6px 0 0', fontSize: '0.82rem', color: '#737373' } }, 'Toque em + para criar seu primeiro hábito.')
              )
            : h('div', { key: 'habit-list', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                habits.map((habit) => {
                  const doneSelected = (habit.completedDates || []).includes(selectedDayISO);
                  return h('div', {
                    key: habit.id,
                    className: 'card-outline habit-row',
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }
                  },
                    h('div', {
                      onClick: () => openEditHabitSheet(habit),
                      style: { flex: 1, cursor: 'pointer', minWidth: 0 }
                    },
                      h('div', { style: { fontSize: '0.94rem', fontWeight: 600 } }, habit.title),
                      h('div', {
                        style: {
                          display: 'flex', alignItems: 'center', gap: '8px',
                          fontSize: '0.76rem', color: '#525252', marginTop: '4px'
                        }
                      },
                        h('span', null, habit.target || 'Diário'),
                        h('span', null, '•'),
                        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600, color: '#0B0B0B' } },
                          h(SvgIcon, { name: 'streak', size: 13 }),
                          `${habit.streak || 0} dias`
                        )
                      )
                    ),
                    h('button', {
                      type: 'button',
                      onClick: () => toggleHabitDay(habit.id, selectedDayISO),
                      'aria-label': doneSelected ? 'Desmarcar hábito' : 'Marcar hábito como concluído',
                      style: {
                        width: 48, height: 48, minWidth: 48, borderRadius: 15, border: '1.8px solid #0B0B0B',
                        background: doneSelected ? '#0B0B0B' : '#FFFFFF',
                        color: doneSelected ? '#FFFFFF' : '#0B0B0B',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                      }
                    }, h(SvgIcon, { name: 'check', size: 20, color: doneSelected ? '#FFFFFF' : '#0B0B0B' }))
                  );
                })
              )
        ],

        activeTab === 'profile' && [
          h('div', {
            key: 'profile-hero',
            className: 'card-outline profile-identity',
            style: { display: 'flex', alignItems: 'center', gap: '14px' }
          },
            h('div', {
              style: {
                width: 56, height: 56, borderRadius: 18, background: '#0B0B0B', color: '#FFFFFF',
                fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }
            }, (currentUser.name || 'N').slice(0, 2).toUpperCase()),
            h('div', { style: { minWidth: 0, flex: 1 } },
              h('div', { style: { fontSize: '1.05rem', fontWeight: 700 } }, currentUser.name),
              h('div', { style: { fontSize: '0.8rem', color: '#737373', marginTop: '2px' } }, currentUser.email)
            )
          ),

          h('div', {
            key: 'profile-stats',
            style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }
          },
            [
              { label: 'Concluídas', value: completedTasksCount },
              { label: 'Hábitos ativos', value: habits.length },
              { label: 'Sequência', value: `${bestStreak}d` }
            ].map((st) =>
              h('div', { key: st.label, className: 'card-outline profile-stat', style: { textAlign: 'center', padding: '14px 8px' } },
                h('div', { style: { fontSize: '1.2rem', fontWeight: 700 } }, st.value),
                h('div', { style: { fontSize: '0.73rem', color: '#737373', marginTop: '2px' } }, st.label)
              )
            )
          ),

          h('div', { key: 'profile-inline-card', className: 'card-outline profile-info', style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
            [
              { field: 'name', label: 'Nome de exibição', value: currentUser.name },
              { field: 'bio', label: 'Foco atual', value: currentUser.bio || 'Foco em execução diária.' },
              { field: 'goal', label: 'Meta principal', value: currentUser.goal || 'Manter constância semanal' }
            ].map((row) => {
              const isEditing = editingField === row.field;
              return h('div', { key: row.field },
                h('div', { style: { fontSize: '0.75rem', fontWeight: 600, color: '#737373', marginBottom: '4px' } }, row.label),
                isEditing
                  ? h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                      h('input', {
                        className: 'input-field',
                        style: { minHeight: 42, padding: '8px 12px' },
                        value: inlineDraft,
                        autoFocus: true,
                        onChange: (e) => setInlineDraft(e.target.value)
                      }),
                      h('button', {
                        type: 'button',
                        onClick: () => {
                          if (!inlineDraft.trim()) return;
                          const updatedUser = { ...currentUser, [row.field]: inlineDraft.trim() };
                          setCurrentUser(updatedUser);
                          setEditingField(null);
                          notify('Perfil atualizado');
                          syncToCloud(tasks, habits, updatedUser);
                        },
                        'aria-label': 'Salvar alteração',
                        style: {
                          width: 42, height: 42, minWidth: 42, borderRadius: 12, border: 'none',
                          background: '#0B0B0B', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                        }
                      }, h(SvgIcon, { name: 'check', size: 18, color: '#FFFFFF' }))
                    )
                  : h('div', {
                      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }
                    },
                      h('span', { style: { fontSize: '0.92rem', fontWeight: 500, color: '#0B0B0B' } }, row.value),
                      h('button', {
                        type: 'button',
                        onClick: () => { setEditingField(row.field); setInlineDraft(row.value); },
                        'aria-label': `Editar ${row.label}`,
                        style: {
                          width: 38, height: 38, minWidth: 38, borderRadius: 11, border: '1px solid #EAEAEA',
                          background: '#FFFFFF', color: '#0B0B0B', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                        }
                      }, h(SvgIcon, { name: 'pencil', size: 16 }))
                    )
              );
            })
          )
        ],

        activeTab === 'settings' && [
          // --- Security & Biometric / 4-Digit PIN Card ---
          h('div', { key: 'set-security', className: 'card-outline', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                h('div', {
                  style: {
                    width: 38, height: 38, borderRadius: 12, background: '#0B0B0B', color: '#FFFFFF',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }
                }, h(SvgIcon, { name: bioSupported ? 'fingerprint' : 'lock', size: 19, color: '#FFFFFF' })),
                h('div', null,
                  h('div', { style: { fontSize: '0.92rem', fontWeight: 700 } }, 'Impressão Digital & PIN'),
                  h('div', { style: { fontSize: '0.76rem', color: '#525252', marginTop: '2px' } },
                    quickLockActive
                      ? (quickLock.biometricCredId && bioSupported ? 'Impressão digital e PIN ativos' : 'PIN rápido de 4 dígitos ativo')
                      : 'Desbloqueio rápido desativado'
                  )
                )
              )
            ),

            !quickLockActive
              ? h('button', {
                  type: 'button',
                  className: 'btn-primary',
                  style: { minHeight: 44 },
                  onClick: openPinSetupFlow
                }, 'Ativar desbloqueio rápido')
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                  h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } },
                    h('button', {
                      type: 'button',
                      className: 'btn-secondary',
                      onClick: openPinSetupFlow
                    }, 'Alterar PIN'),
                    h('button', {
                      type: 'button',
                      className: 'btn-secondary',
                      onClick: () => { setUnlockPinInput(''); setIsLocked(true); }
                    }, 'Bloquear agora')
                  ),
                  bioSupported && !quickLock.biometricCredId
                    ? h('button', {
                        type: 'button',
                        className: 'btn-secondary',
                        style: { width: '100%' },
                        disabled: bioVerifying,
                        onClick: handleEnableBiometricInSetup
                      }, h(SvgIcon, { name: 'fingerprint', size: 17 }), 'Vincular impressão digital')
                    : null,
                  h('button', {
                    type: 'button',
                    onClick: () => { setQuickLock(null); setIsLocked(false); notify('Desbloqueio rápido desativado'); },
                    style: {
                      border: 'none', background: 'none', padding: '6px', fontSize: '0.78rem',
                      fontWeight: 600, color: '#737373', textDecoration: 'underline', cursor: 'pointer'
                    }
                  }, 'Desativar proteção por PIN / Biometria')
                )
          ),

          h('div', { key: 'set-db', className: 'card-outline' },
            h('div', { style: { fontSize: '0.92rem', fontWeight: 700, marginBottom: '4px' } }, 'Sincronização em Nuvem'),
            h('p', { style: { margin: '0 0 12px', fontSize: '0.8rem', color: '#525252' } },
              sheetsUrl ? 'Conectado e sincronizando automaticamente em segundo plano.' : 'Nenhuma planilha conectada no momento.'
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: () => { setUrlDraft(sheetsUrl); setUrlStatusMsg(''); setSheetModalOpen(true); }
            }, sheetsUrl ? 'Gerenciar link de sincronização' : 'Conectar planilha')
          ),

          h('div', { key: 'set-prefs', className: 'card-outline', style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
            h('div', null,
              h('div', { style: { fontSize: '0.86rem', fontWeight: 600, marginBottom: '8px' } }, 'Tamanho da fonte'),
              h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' } },
                [
                  { id: '0.92', label: 'Pequena' },
                  { id: '1', label: 'Padrão' },
                  { id: '1.1', label: 'Grande' }
                ].map((opt) => {
                  const active = prefs.fontScale === opt.id;
                  return h('button', {
                    key: opt.id,
                    type: 'button',
                    onClick: () => setPrefs({ ...prefs, fontScale: opt.id }),
                    style: {
                      minHeight: 40, borderRadius: 11,
                      border: active ? '1px solid #0B0B0B' : '1px solid #EAEAEA',
                      background: active ? '#0B0B0B' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#0B0B0B',
                      fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer'
                    }
                  }, opt.label);
                })
              )
            ),

            [
              { key: 'compact', title: 'Lista compacta', desc: 'Reduz espaçamento vertical dos cartões' },
              { key: 'haptics', title: 'Resposta tátil', desc: 'Vibração sutil ao concluir ações no Android' }
            ].map((sw) =>
              h('div', {
                key: sw.key,
                style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }
              },
                h('div', null,
                  h('div', { style: { fontSize: '0.88rem', fontWeight: 600 } }, sw.title),
                  h('div', { style: { fontSize: '0.76rem', color: '#737373' } }, sw.desc)
                ),
                h('button', {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': !!prefs[sw.key],
                  className: `switch-track ${prefs[sw.key] ? 'on' : ''}`,
                  onClick: () => setPrefs({ ...prefs, [sw.key]: !prefs[sw.key] })
                }, h('span', { className: 'switch-thumb' }))
              )
            )
          ),

          h('div', { key: 'set-backup', className: 'card-outline', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
            h('button', { type: 'button', className: 'btn-secondary', style: { width: '100%' }, onClick: handleExportBackup }, 'Exportar backup (.json)'),
            h('button', { type: 'button', className: 'btn-secondary', style: { width: '100%' }, onClick: () => fileInputRef.current && fileInputRef.current.click() }, 'Restaurar backup (.json)'),
            h('input', { ref: fileInputRef, type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: handleImportBackup })
          ),

          h('button', {
            key: 'set-logout',
            type: 'button',
            className: 'btn-primary',
            onClick: () => { setCurrentUser(null); setIsLocked(false); setActiveTab('tasks'); notify('Sessão encerrada'); }
          }, h(SvgIcon, { name: 'logout', size: 18, color: '#FFFFFF' }), 'Sair da conta')
        ]
      ),

      (activeTab === 'tasks' || activeTab === 'habits')
        ? h('button', {
            type: 'button',
            className: 'fab-btn',
            'aria-label': activeTab === 'tasks' ? 'Nova tarefa' : 'Novo hábito',
            onClick: activeTab === 'tasks' ? openNewTaskSheet : openNewHabitSheet
          }, h(SvgIcon, { name: 'plus', size: 24, color: '#FFFFFF' }))
        : null,

      h('nav', { className: 'bottom-nav', 'aria-label': 'Navegação principal' },
        [
          { id: 'tasks', label: 'Tarefas', icon: 'tasks' },
          { id: 'habits', label: 'Hábitos', icon: 'habits' },
          { id: 'profile', label: 'Perfil', icon: 'profile' },
          { id: 'settings', label: 'Ajustes', icon: 'settings' }
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return h('button', {
            key: tab.id,
            type: 'button',
            className: `nav-item ${isActive ? 'active' : ''}`,
            onClick: () => setActiveTab(tab.id)
          },
            h(SvgIcon, { name: tab.icon, size: 20, color: isActive ? '#FFFFFF' : '#737373' }),
            h('span', null, tab.label)
          );
        })
      ),

      // PIN & Biometric Setup Sheet
      h(BottomSheet, {
        open: pinSetupOpen,
        onClose: () => setPinSetupOpen(false),
        title: pinSetupStep === 1 ? 'Criar PIN de 4 dígitos' : pinSetupStep === 2 ? 'Confirmar PIN' : 'Vincular Impressão Digital'
      },
        pinSetupStep === 1 && h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', paddingBottom: '8px' } },
          h('p', { style: { margin: 0, fontSize: '0.84rem', color: '#525252', textAlign: 'center' } },
            'Escolha um código numérico de 4 dígitos para desbloquear o Núcleo rapidamente.'
          ),
          h(PinKeypad, {
            value: pinFirstDraft,
            onChange: (val) => {
              if (prefs.haptics && navigator.vibrate) { try { navigator.vibrate(10); } catch (e) {} }
              setPinFirstDraft(val);
            },
            showBiometricBtn: false
          })
        ),

        pinSetupStep === 2 && h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', paddingBottom: '8px' } },
          h('p', { style: { margin: 0, fontSize: '0.84rem', color: '#525252', textAlign: 'center' } },
            'Digite novamente os mesmos 4 dígitos para confirmar.'
          ),
          h(PinKeypad, {
            value: pinConfirmDraft,
            onChange: (val) => {
              if (prefs.haptics && navigator.vibrate) { try { navigator.vibrate(10); } catch (e) {} }
              setPinConfirmDraft(val);
            },
            showBiometricBtn: false
          })
        ),

        pinSetupStep === 3 && h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', textAlign: 'center' } },
          h('div', {
            style: {
              width: 56, height: 56, borderRadius: 18, background: '#0B0B0B', color: '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }
          }, h(SvgIcon, { name: 'fingerprint', size: 28, color: '#FFFFFF' })),
          h('p', { style: { margin: 0, fontSize: '0.86rem', color: '#525252', lineHeight: 1.45 } },
            'Seu PIN foi salvo. Deseja ativar também a impressão digital do aparelho para entrar com um toque?'
          ),
          h('button', {
            type: 'button',
            className: 'btn-primary',
            disabled: bioVerifying,
            onClick: handleEnableBiometricInSetup
          }, bioVerifying ? 'Aguardando digital...' : 'Ativar impressão digital'),
          h('button', {
            type: 'button',
            className: 'btn-secondary',
            style: { width: '100%' },
            onClick: () => { setPinSetupOpen(false); notify('PIN rápido de 4 dígitos ativado'); }
          }, 'Usar apenas o PIN')
        )
      ),

      h(BottomSheet, {
        open: taskSheetOpen,
        onClose: () => setTaskSheetOpen(false),
        title: editingTask ? 'Editar Tarefa' : 'Nova Tarefa'
      },
        h('form', { onSubmit: saveTaskForm, style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Título'),
            h('input', { className: 'input-field', type: 'text', placeholder: 'Ex: Finalizar apresentação', value: tTitle, onChange: (e) => setTTitle(e.target.value) })
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Horário'),
              h('input', { className: 'input-field', type: 'time', value: tTime, onChange: (e) => setTTime(e.target.value) })
            ),
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Prioridade'),
              h('select', { className: 'input-field', value: tPriority, onChange: (e) => setTPriority(e.target.value) },
                h('option', { value: 'Alta' }, 'Alta'),
                h('option', { value: 'Média' }, 'Média'),
                h('option', { value: 'Baixa' }, 'Baixa')
              )
            )
          ),
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Notas (opcional)'),
            h('textarea', { className: 'input-field', rows: 2, placeholder: 'Detalhes adicionais...', value: tNotes, onChange: (e) => setTNotes(e.target.value) })
          ),
          h('button', { type: 'submit', className: 'btn-primary' }, editingTask ? 'Salvar alterações' : 'Criar tarefa'),
          editingTask
            ? h('button', { type: 'button', className: 'btn-secondary', style: { width: '100%' }, onClick: () => deleteTask(editingTask.id) },
                h(SvgIcon, { name: 'trash', size: 16 }), 'Excluir tarefa'
              )
            : null
        )
      ),

      h(BottomSheet, {
        open: habitSheetOpen,
        onClose: () => setHabitSheetOpen(false),
        title: editingHabit ? 'Editar Hábito' : 'Novo Hábito'
      },
        h('form', { onSubmit: saveHabitForm, style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Nome do hábito'),
            h('input', { className: 'input-field', type: 'text', placeholder: 'Ex: Ler 20 páginas', value: hTitle, onChange: (e) => setHTitle(e.target.value) })
          ),
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Frequência / Horário'),
            h('input', { className: 'input-field', type: 'text', placeholder: 'Ex: Diário • Manhã', value: hTarget, onChange: (e) => setHTarget(e.target.value) })
          ),
          h('button', { type: 'submit', className: 'btn-primary' }, editingHabit ? 'Salvar hábito' : 'Criar hábito'),
          editingHabit
            ? h('button', { type: 'button', className: 'btn-secondary', style: { width: '100%' }, onClick: () => deleteHabit(editingHabit.id) },
                h(SvgIcon, { name: 'trash', size: 16 }), 'Excluir hábito'
              )
            : null
        )
      ),

      h(BottomSheet, {
        open: sheetModalOpen,
        onClose: () => setSheetModalOpen(false),
        title: 'Conectar Planilha Google'
      },
        h('p', { style: { fontSize: '0.85rem', color: '#525252', marginTop: 0, lineHeight: 1.45 } },
          'Cole abaixo a URL do App da Web terminada em ',
          h('strong', { style: { color: '#0B0B0B' } }, '/exec'),
          ' gerada no Google Apps Script.'
        ),
        h('input', {
          className: 'input-field',
          type: 'url',
          placeholder: 'https://script.google.com/macros/s/.../exec',
          value: urlDraft,
          onChange: (e) => setUrlDraft(e.target.value)
        }),
        urlStatusMsg ? h('div', {
          style: {
            marginTop: '12px', padding: '12px 14px', borderRadius: '12px',
            border: '1px solid #EAEAEA', background: '#FAFAFA', fontSize: '0.82rem', fontWeight: 500, color: '#0B0B0B'
          }
        }, urlStatusMsg) : null,
        h('button', {
          type: 'button',
          className: 'btn-primary',
          style: { marginTop: '14px' },
          disabled: testingUrl,
          onClick: handleTestAndSaveUrl
        }, testingUrl ? 'Verificando planilha...' : 'Testar e salvar link')
      )
    );
  }

  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(h(App));
})();
