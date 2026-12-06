(function () {
  const { useState, useEffect, useMemo, useRef } = React;
  const h = React.createElement;

  const STORAGE_KEYS = {
    URL: 'nucleo_sheets_url',
    USER: 'nucleo_current_user',
    TASKS: 'nucleo_tasks_v1',
    HABITS: 'nucleo_habits_v1',
    PREFS: 'nucleo_prefs_v1',
    USERS_CACHE: 'nucleo_local_users_v1'
  };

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

  // --- Custom Geometric SVG Icons (1.75px stroke, bespoke) ---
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
      default:
        return null;
    }
  }

  // --- Bottom Sheet Component with touch swipe-to-dismiss ---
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
      onClick: (e) => {
        if (e.target === e.currentTarget) onClose();
      }
    },
      h('div', {
        className: 'sheet-panel',
        style: dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined,
        onTouchStart: (e) => {
          startYRef.current = e.touches[0].clientY;
        },
        onTouchMove: (e) => {
          if (startYRef.current === null) return;
          const delta = e.touches[0].clientY - startYRef.current;
          if (delta > 0) setDragY(delta);
        },
        onTouchEnd: () => {
          if (dragY > 90) {
            setDragY(0);
            onClose();
          } else {
            setDragY(0);
          }
          startYRef.current = null;
        }
      },
        h('div', { className: 'sheet-handle' }),
        h('div', {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '14px'
          }
        },
          h('h2', { style: { margin: 0, fontSize: '1.1rem', fontWeight: 700, letterSpacing: '-0.02em' } }, title),
          h('button', {
            type: 'button',
            onClick: onClose,
            'aria-label': 'Fechar janela',
            style: {
              width: 38,
              height: 38,
              borderRadius: 12,
              border: '1px solid #EAEAEA',
              background: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }
          }, h(SvgIcon, { name: 'close', size: 18 }))
        ),
        children
      )
    );
  }

  // --- Google Sheets API Client ---
  async function callSheetsApi(url, payload) {
    if (!url || !url.trim()) return { ok: false, error: 'URL não configurada' };
    const cleanUrl = url.trim();
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (err) {
      return { ok: false, error: 'Resposta inválida do Apps Script.' };
    }
  }

  function App() {
    const initialUrl = (window.NUCLEO_CONFIG && window.NUCLEO_CONFIG.SHEETS_URL) || localStorage.getItem(STORAGE_KEYS.URL) || '';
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

    // Auth view state: 'login' | 'register' | 'recover'
    const [authView, setAuthView] = useState('login');
    const [authName, setAuthName] = useState('');
    const [authEmail, setAuthEmail] = useState('');
    const [authPass, setAuthPass] = useState('');
    const [showPass, setShowPass] = useState(false);
    const [authLoading, setAuthLoading] = useState(false);

    // Recover password 3-step state
    const [recoverStep, setRecoverStep] = useState(1);
    const [recoverCodeSent, setRecoverCodeSent] = useState('');
    const [recoverCodeInput, setRecoverCodeInput] = useState('');
    const [recoverNewPass, setRecoverNewPass] = useState('');

    // Core data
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
    const [taskFilter, setTaskFilter] = useState('all'); // 'all' | 'pending' | 'done'
    const [selectedDayISO, setSelectedDayISO] = useState(getTodayISO());
    const [syncing, setSyncing] = useState(false);
    const [toast, setToast] = useState('');

    // Bottom sheets for Task & Habit creation/editing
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

    // Unified Meu Perfil inline editing state (no secondary edit modals!)
    const [editingField, setEditingField] = useState(null); // 'name' | 'bio' | 'goal' | null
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
      const t = setTimeout(() => setToast(''), 3000);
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

    // Background sync helper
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
      } catch (e) {
        // Offline safe: keeps local data intact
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
      } catch (e) {
      } finally {
        setSyncing(false);
      }
    }

    async function handleTestAndSaveUrl() {
      const clean = urlDraft.trim();
      if (!clean.startsWith('https://script.google.com/')) {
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
      } catch (err) {
        setUrlStatusMsg('Falha de rede ao acessar o Apps Script.');
      } finally {
        setTestingUrl(false);
      }
    }

    // --- Auth Handlers ---
    async function handleLogin(e) {
      e.preventDefault();
      const email = authEmail.trim().toLowerCase();
      if (!email || !authPass) {
        notify('Preencha e-mail e senha');
        return;
      }
      setAuthLoading(true);
      try {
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
            setCurrentUser(u);
            await pullFromCloud(u);
            notify(`Bem-vindo, ${u.name}`);
            return;
          } else if (res && res.error) {
            notify(res.error);
            return;
          }
        }
        // Local fallback account check
        const localUsers = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS_CACHE) || '{}');
        if (localUsers[email] && localUsers[email].password === authPass) {
          setCurrentUser(localUsers[email].profile);
          notify(`Bem-vindo, ${localUsers[email].profile.name}`);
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
          if (res && !res.ok && res.error) {
            notify(res.error);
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
        if (!email) {
          notify('Informe seu e-mail cadastrado');
          return;
        }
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
            await callSheetsApi(sheetsUrl, {
              action: 'resetPassword',
              email,
              newPassword: recoverNewPass
            });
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

    // --- Task Operations ---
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
      if (!tTitle.trim()) {
        notify('Digite o título da tarefa');
        return;
      }
      let updated;
      if (editingTask) {
        updated = tasks.map((item) =>
          item.id === editingTask.id
            ? { ...item, title: tTitle.trim(), notes: tNotes.trim(), dueTime: tTime, priority: tPriority }
            : item
        );
        notify('Tarefa atualizada');
      } else {
        const newItem = {
          id: 't-' + Date.now(),
          title: tTitle.trim(),
          notes: tNotes.trim(),
          dueTime: tTime,
          dueDate: getTodayISO(),
          priority: tPriority,
          completed: false
        };
        updated = [newItem, ...tasks];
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

    // --- Habit Operations ---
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
      if (!hTitle.trim()) {
        notify('Digite o nome do hábito');
        return;
      }
      let updated;
      if (editingHabit) {
        updated = habits.map((item) =>
          item.id === editingHabit.id ? { ...item, title: hTitle.trim(), target: hTarget.trim() || 'Diário' } : item
        );
        notify('Hábito atualizado');
      } else {
        const newHabit = {
          id: 'h-' + Date.now(),
          title: hTitle.trim(),
          target: hTarget.trim() || 'Diário',
          streak: 0,
          completedDates: []
        };
        updated = [...habits, newHabit];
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

    // --- Backup Export / Import ---
    function handleExportBackup() {
      const payload = {
        app: 'Núcleo PWA',
        exportedAt: new Date().toISOString(),
        user: currentUser,
        tasks,
        habits
      };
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

    // --- Derived Metrics ---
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
    // RENDER: AUTHENTICATION FLOW (Login / Criar Conta / Recuperar Senha)
    // =========================================================================
    if (!currentUser) {
      return h('div', { className: 'app-shell' },
        toast ? h('div', { className: 'toast-banner', role: 'status' }, h('span', null, toast)) : null,
        h('div', {
          style: {
            flex: 1,
            padding: 'calc(24px + env(safe-area-inset-top, 0px)) 22px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '22px'
          }
        },
          // Top Google Sheets Connection Bar
          h('div', {
            className: 'card-outline',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '12px 14px'
            }
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
              h('div', {
                style: {
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  background: '#0B0B0B',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }
              }, h(SvgIcon, { name: 'cloud', size: 18 })),
              h('div', null,
                h('div', { style: { fontSize: '0.82rem', fontWeight: 700 } }, 'Google Planilhas'),
                h('div', {
                  style: {
                    fontSize: '0.74rem',
                    color: sheetsUrl ? '#0B0B0B' : '#737373',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    marginTop: '2px'
                  }
                },
                  h('span', {
                    style: {
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: sheetsUrl ? '#0B0B0B' : '#B5B5B5',
                      display: 'inline-block'
                    }
                  }),
                  sheetsUrl ? 'Planilha conectada' : 'Modo local (sem vínculo)'
                )
              )
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { minHeight: 38, fontSize: '0.78rem', padding: '0 12px' },
              onClick: () => {
                setUrlDraft(sheetsUrl);
                setUrlStatusMsg('');
                setSheetModalOpen(true);
              }
            }, sheetsUrl ? 'Alterar link' : 'Colar link')
          ),

          // Brand Header
          h('div', null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' } },
              h(IconNucleoMark, { size: 44 }),
              h('div', null,
                h('h1', { style: { margin: 0, fontSize: '1.65rem', fontWeight: 700, letterSpacing: '-0.03em' } }, 'Núcleo'),
                h('p', { style: { margin: 0, fontSize: '0.85rem', color: '#525252' } }, 'Hábitos & Tarefas Essenciais')
              )
            )
          ),

          // Auth Forms
          authView === 'login' && h('form', {
            onSubmit: handleLogin,
            style: { display: 'flex', flexDirection: 'column', gap: '14px' }
          },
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
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: '#0B0B0B',
                    textDecoration: 'underline',
                    cursor: 'pointer'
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
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 38,
                    height: 38,
                    border: 'none',
                    background: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#525252'
                  }
                }, h(SvgIcon, { name: showPass ? 'eyeOff' : 'eye', size: 18 }))
              )
            ),
            h('button', { type: 'submit', className: 'btn-primary', disabled: authLoading },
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
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  fontWeight: 700,
                  color: '#0B0B0B',
                  textDecoration: 'underline',
                  cursor: 'pointer'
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
            'Núcleo PWA • Dados protegidos localmente e na sua planilha'
          )
        ),

        // Google Sheets Connection Bottom Sheet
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
              marginTop: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              border: '1px solid #EAEAEA',
              background: '#FAFAFA',
              fontSize: '0.82rem',
              fontWeight: 500,
              color: '#0B0B0B'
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

    // =========================================================================
    // RENDER: AUTHENTICATED APP SHELL (Tarefas, Hábitos, Perfil, Ajustes)
    // =========================================================================
    const tabTitles = {
      tasks: 'Tarefas',
      habits: 'Hábitos',
      profile: 'Meu Perfil',
      settings: 'Ajustes'
    };

    return h('div', { className: 'app-shell' },
      toast ? h('div', { className: 'toast-banner', role: 'status' }, h('span', null, toast)) : null,

      // Top Sticky Header
      h('header', { className: 'top-header' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
          h(IconNucleoMark, { size: 32 }),
          h('div', null,
            h('h1', { style: { margin: 0, fontSize: '1.12rem', fontWeight: 700, letterSpacing: '-0.02em' } }, tabTitles[activeTab]),
            h('span', { style: { fontSize: '0.73rem', color: '#737373' } },
              syncing ? 'Sincronizando planilha...' : (sheetsUrl && !currentUser.isDemo ? 'Planilha sincronizada' : 'Armazenamento local')
            )
          )
        ),
        sheetsUrl && !currentUser.isDemo
          ? h('button', {
              type: 'button',
              onClick: () => pullFromCloud(currentUser).then(() => notify('Dados atualizados')),
              'aria-label': 'Sincronizar agora',
              style: {
                width: 40,
                height: 40,
                borderRadius: 12,
                border: '1px solid #EAEAEA',
                background: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }
            }, h(SvgIcon, { name: 'sync', size: 18 }))
          : null
      ),

      // Main Scrollable Content
      h('main', { className: 'main-scroll' },

        // --- TAB 1: TAREFAS ---
        activeTab === 'tasks' && [
          h('div', { key: 'task-summary', className: 'card-dark' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px' } },
              h('span', { style: { fontSize: '0.82rem', color: '#CCCCCC', fontWeight: 500 } }, 'Progresso de hoje'),
              h('span', { style: { fontSize: '1.35rem', fontWeight: 700 } }, `${completedTasksCount}/${tasks.length}`)
            ),
            h('div', { style: { width: '100%', height: 7, borderRadius: 99, background: '#2A2A2A', overflow: 'hidden' } },
              h('div', {
                style: {
                  width: `${taskProgressPct}%`,
                  height: '100%',
                  background: '#FFFFFF',
                  borderRadius: 99,
                  transition: 'width 0.25s ease'
                }
              })
            )
          ),

          // Filter Chips (Monochrome)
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
                  minHeight: 38,
                  padding: '0 14px',
                  borderRadius: 11,
                  border: active ? '1px solid #0B0B0B' : '1px solid #EAEAEA',
                  background: active ? '#0B0B0B' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#0B0B0B',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }
              }, f.label);
            })
          ),

          // Task List
          filteredTasks.length === 0
            ? h('div', { key: 'empty-tasks', className: 'card-outline', style: { textAlign: 'center', padding: '32px 16px' } },
                h('p', { style: { margin: 0, fontWeight: 600, fontSize: '0.95rem' } }, 'Nenhuma tarefa nesta lista'),
                h('p', { style: { margin: '6px 0 0', fontSize: '0.82rem', color: '#737373' } }, 'Toque no botão + para adicionar uma nova tarefa.')
              )
            : h('div', { key: 'task-list', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                filteredTasks.map((task) =>
                  h('div', {
                    key: task.id,
                    className: 'card-outline',
                    style: {
                      padding: prefs.compact ? '11px 14px' : '14px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px'
                    }
                  },
                    h('button', {
                      type: 'button',
                      onClick: () => toggleTask(task.id),
                      'aria-label': task.completed ? 'Desmarcar tarefa' : 'Concluir tarefa',
                      style: {
                        width: 28,
                        height: 28,
                        minWidth: 28,
                        borderRadius: 9,
                        border: '1.8px solid #0B0B0B',
                        background: task.completed ? '#0B0B0B' : '#FFFFFF',
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer'
                      }
                    }, task.completed ? h(SvgIcon, { name: 'check', size: 15, color: '#FFFFFF' }) : null),

                    h('div', {
                      onClick: () => openEditTaskSheet(task),
                      style: { flex: 1, cursor: 'pointer', minWidth: 0 }
                    },
                      h('div', {
                        style: {
                          fontSize: '0.92rem',
                          fontWeight: 600,
                          textDecoration: task.completed ? 'line-through' : 'none',
                          color: task.completed ? '#8A8A8A' : '#0B0B0B',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }
                      }, task.title),
                      h('div', { style: { fontSize: '0.76rem', color: '#737373', marginTop: '3px' } },
                        `${task.dueTime || 'Hoje'} • Prioridade ${task.priority || 'Média'}`
                      )
                    )
                  )
                )
              )
        ],

        // --- TAB 2: HÁBITOS ---
        activeTab === 'habits' && [
          // Weekly Consistency Card
          h('div', { key: 'habit-week-card', className: 'card-dark' },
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
                    borderRadius: 12,
                    padding: '8px 4px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer'
                  }
                },
                  h('span', { style: { fontSize: '0.68rem', opacity: 0.8 } }, day.label),
                  h('span', { style: { fontSize: '0.84rem', fontWeight: 700 } }, day.dayNum),
                  h('span', {
                    style: {
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: ratio > 0 ? (selected ? '#0B0B0B' : '#FFFFFF') : 'transparent'
                    }
                  })
                );
              })
            )
          ),

          // Habit Cards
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
                    className: 'card-outline',
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }
                  },
                    h('div', {
                      onClick: () => openEditHabitSheet(habit),
                      style: { flex: 1, cursor: 'pointer', minWidth: 0 }
                    },
                      h('div', { style: { fontSize: '0.94rem', fontWeight: 600 } }, habit.title),
                      h('div', {
                        style: {
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '0.76rem',
                          color: '#525252',
                          marginTop: '4px'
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
                        width: 48,
                        height: 48,
                        minWidth: 48,
                        borderRadius: 15,
                        border: '1.8px solid #0B0B0B',
                        background: doneSelected ? '#0B0B0B' : '#FFFFFF',
                        color: doneSelected ? '#FFFFFF' : '#0B0B0B',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer'
                      }
                    }, h(SvgIcon, { name: 'check', size: 20, color: doneSelected ? '#FFFFFF' : '#0B0B0B' }))
                  );
                })
              )
        ],

        // --- TAB 3: MEU PERFIL (Unified screen with inline pencil editing, zero secondary modals) ---
        activeTab === 'profile' && [
          h('div', {
            key: 'profile-hero',
            className: 'card-outline',
            style: { display: 'flex', alignItems: 'center', gap: '14px' }
          },
            h('div', {
              style: {
                width: 56,
                height: 56,
                borderRadius: 18,
                background: '#0B0B0B',
                color: '#FFFFFF',
                fontSize: '1.25rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }
            }, (currentUser.name || 'N').slice(0, 2).toUpperCase()),
            h('div', { style: { minWidth: 0, flex: 1 } },
              h('div', { style: { fontSize: '1.05rem', fontWeight: 700 } }, currentUser.name),
              h('div', { style: { fontSize: '0.8rem', color: '#737373', marginTop: '2px' } }, currentUser.email)
            )
          ),

          // Stats Grid
          h('div', {
            key: 'profile-stats',
            style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }
          },
            [
              { label: 'Concluídas', value: completedTasksCount },
              { label: 'Hábitos ativos', value: habits.length },
              { label: 'Sequência', value: `${bestStreak}d` }
            ].map((st) =>
              h('div', { key: st.label, className: 'card-outline', style: { textAlign: 'center', padding: '14px 8px' } },
                h('div', { style: { fontSize: '1.2rem', fontWeight: 700 } }, st.value),
                h('div', { style: { fontSize: '0.73rem', color: '#737373', marginTop: '2px' } }, st.label)
              )
            )
          ),

          // Inline Editable Fields Card
          h('div', { key: 'profile-inline-card', className: 'card-outline', style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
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
                          width: 42,
                          height: 42,
                          minWidth: 42,
                          borderRadius: 12,
                          border: 'none',
                          background: '#0B0B0B',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }
                      }, h(SvgIcon, { name: 'check', size: 18, color: '#FFFFFF' }))
                    )
                  : h('div', {
                      style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px'
                      }
                    },
                      h('span', { style: { fontSize: '0.92rem', fontWeight: 500, color: '#0B0B0B' } }, row.value),
                      h('button', {
                        type: 'button',
                        onClick: () => {
                          setEditingField(row.field);
                          setInlineDraft(row.value);
                        },
                        'aria-label': `Editar ${row.label}`,
                        style: {
                          width: 38,
                          height: 38,
                          minWidth: 38,
                          borderRadius: 11,
                          border: '1px solid #EAEAEA',
                          background: '#FFFFFF',
                          color: '#0B0B0B',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }
                      }, h(SvgIcon, { name: 'pencil', size: 16 }))
                    )
              );
            })
          )
        ],

        // --- TAB 4: AJUSTES ---
        activeTab === 'settings' && [
          // Database Card
          h('div', { key: 'set-db', className: 'card-outline' },
            h('div', { style: { fontSize: '0.92rem', fontWeight: 700, marginBottom: '4px' } }, 'Banco de Dados (Google Planilhas)'),
            h('p', { style: { margin: '0 0 12px', fontSize: '0.8rem', color: '#525252' } },
              sheetsUrl ? 'Conectado e sincronizando automaticamente em segundo plano.' : 'Nenhuma planilha conectada no momento.'
            ),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: () => {
                setUrlDraft(sheetsUrl);
                setUrlStatusMsg('');
                setSheetModalOpen(true);
              }
            }, sheetsUrl ? 'Gerenciar link da planilha' : 'Conectar Planilha Google')
          ),

          // Display & Behavior Card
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
                      minHeight: 40,
                      borderRadius: 11,
                      border: active ? '1px solid #0B0B0B' : '1px solid #EAEAEA',
                      background: active ? '#0B0B0B' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#0B0B0B',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer'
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

          // Backup & Sign Out
          h('div', { key: 'set-backup', className: 'card-outline', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: handleExportBackup
            }, 'Exportar backup (.json)'),
            h('button', {
              type: 'button',
              className: 'btn-secondary',
              style: { width: '100%' },
              onClick: () => fileInputRef.current && fileInputRef.current.click()
            }, 'Restaurar backup (.json)'),
            h('input', {
              ref: fileInputRef,
              type: 'file',
              accept: '.json,application/json',
              style: { display: 'none' },
              onChange: handleImportBackup
            })
          ),

          h('button', {
            key: 'set-logout',
            type: 'button',
            className: 'btn-primary',
            onClick: () => {
              setCurrentUser(null);
              setActiveTab('tasks');
              notify('Sessão encerrada');
            }
          }, h(SvgIcon, { name: 'logout', size: 18, color: '#FFFFFF' }), 'Sair da conta')
        ]
      ),

      // Floating Action Button on Tasks or Habits
      (activeTab === 'tasks' || activeTab === 'habits')
        ? h('button', {
            type: 'button',
            className: 'fab-btn',
            'aria-label': activeTab === 'tasks' ? 'Nova tarefa' : 'Novo hábito',
            onClick: activeTab === 'tasks' ? openNewTaskSheet : openNewHabitSheet
          }, h(SvgIcon, { name: 'plus', size: 24, color: '#FFFFFF' }))
        : null,

      // Bottom Navigation Bar (4 Cores)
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

      // Task Bottom Sheet
      h(BottomSheet, {
        open: taskSheetOpen,
        onClose: () => setTaskSheetOpen(false),
        title: editingTask ? 'Editar Tarefa' : 'Nova Tarefa'
      },
        h('form', { onSubmit: saveTaskForm, style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Título'),
            h('input', {
              className: 'input-field',
              type: 'text',
              placeholder: 'Ex: Finalizar apresentação',
              value: tTitle,
              onChange: (e) => setTTitle(e.target.value)
            })
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Horário'),
              h('input', {
                className: 'input-field',
                type: 'time',
                value: tTime,
                onChange: (e) => setTTime(e.target.value)
              })
            ),
            h('div', null,
              h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Prioridade'),
              h('select', {
                className: 'input-field',
                value: tPriority,
                onChange: (e) => setTPriority(e.target.value)
              },
                h('option', { value: 'Alta' }, 'Alta'),
                h('option', { value: 'Média' }, 'Média'),
                h('option', { value: 'Baixa' }, 'Baixa')
              )
            )
          ),
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Notas (opcional)'),
            h('textarea', {
              className: 'input-field',
              rows: 2,
              placeholder: 'Detalhes adicionais...',
              value: tNotes,
              onChange: (e) => setTNotes(e.target.value)
            })
          ),
          h('button', { type: 'submit', className: 'btn-primary' }, editingTask ? 'Salvar alterações' : 'Criar tarefa'),
          editingTask
            ? h('button', {
                type: 'button',
                className: 'btn-secondary',
                style: { width: '100%' },
                onClick: () => deleteTask(editingTask.id)
              }, h(SvgIcon, { name: 'trash', size: 16 }), 'Excluir tarefa')
            : null
        )
      ),

      // Habit Bottom Sheet
      h(BottomSheet, {
        open: habitSheetOpen,
        onClose: () => setHabitSheetOpen(false),
        title: editingHabit ? 'Editar Hábito' : 'Novo Hábito'
      },
        h('form', { onSubmit: saveHabitForm, style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Nome do hábito'),
            h('input', {
              className: 'input-field',
              type: 'text',
              placeholder: 'Ex: Ler 20 páginas',
              value: hTitle,
              onChange: (e) => setHTitle(e.target.value)
            })
          ),
          h('div', null,
            h('label', { style: { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '5px' } }, 'Frequência / Horário'),
            h('input', {
              className: 'input-field',
              type: 'text',
              placeholder: 'Ex: Diário • Manhã',
              value: hTarget,
              onChange: (e) => setHTarget(e.target.value)
            })
          ),
          h('button', { type: 'submit', className: 'btn-primary' }, editingHabit ? 'Salvar hábito' : 'Criar hábito'),
          editingHabit
            ? h('button', {
                type: 'button',
                className: 'btn-secondary',
                style: { width: '100%' },
                onClick: () => deleteHabit(editingHabit.id)
              }, h(SvgIcon, { name: 'trash', size: 16 }), 'Excluir hábito')
            : null
        )
      ),

      // Google Sheets Bottom Sheet inside Settings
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
            marginTop: '12px',
            padding: '12px 14px',
            borderRadius: '12px',
            border: '1px solid #EAEAEA',
            background: '#FAFAFA',
            fontSize: '0.82rem',
            fontWeight: 500,
            color: '#0B0B0B'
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
