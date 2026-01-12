// GymFlow — Simulador JS + DOM + Eventos + localStorage
// Requisitos cubiertos:
// - Interacción completa sin console/prompt/alert (salidas en DOM)
// - Arrays/objetos + funciones con parámetros
// - Eventos homogéneos (delegación cuando conviene)
// - Persistencia con localStorage (socios, rutina, agenda)

(() => {
  'use strict';

  // ---------------------------
  // Helpers
  // ---------------------------
  const $ = (sel, parent = document) => parent.querySelector(sel);
  const $$ = (sel, parent = document) => [...parent.querySelectorAll(sel)];

  const STORAGE_KEYS = {
    members: 'gymflow.members.v1',
    routine: 'gymflow.routine.v1',
    booking: 'gymflow.booking.v1',
  };

  const PLAN_PRICES = {
    basic: 1800,
    plus: 2600,
    pro: 3400,
  };

  const formatMoney = (n) =>
    new Intl.NumberFormat('es-UY', { style: 'currency', currency: 'UYU', maximumFractionDigits: 0 }).format(n);

  const safeParse = (value, fallback) => {
    try {
      return JSON.parse(value) ?? fallback;
    } catch {
      return fallback;
    }
  };

  const save = (key, data) => localStorage.setItem(key, JSON.stringify(data));
  const load = (key, fallback) => safeParse(localStorage.getItem(key), fallback);

  // Toast sin alert()
  const toastEl = $('#toast');
  let toastTimer = null;

  function showToast(message, type = 'info') {
    toastEl.className = `toast-like show ${type}`;
    toastEl.textContent = message;

    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.className = 'toast-like';
      toastEl.textContent = '';
    }, 2600);
  }

  function isValidEmail(email) {
    // simple, suficiente para este entregable
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  function uid(prefix = 'id') {
    return `${prefix}_${crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)}`;
  }

  // ---------------------------
  // State
  // ---------------------------
  let members = load(STORAGE_KEYS.members, []);
  let routine = load(STORAGE_KEYS.routine, []); // items: {id, name, sets, reps, day}
  let booking = load(STORAGE_KEYS.booking, []); // items: {classId, name, price, day, time}

  let classes = []; // from JSON

  // ---------------------------
  // Members
  // ---------------------------
  const memberForm = $('#memberForm');
  const membersList = $('#membersList');
  const membersEmpty = $('#membersEmpty');
  const memberSearch = $('#memberSearch');
  const memberSort = $('#memberSort');
  const clearMembersBtn = $('#clearMembers');

  function memberMonthlyPrice(plan) {
    return PLAN_PRICES[plan] ?? PLAN_PRICES.basic;
  }

  function renderMembers() {
    const query = (memberSearch.value || '').trim().toLowerCase();
    const sortMode = memberSort.value;

    let view = [...members];

    if (query) {
      view = view.filter(m => m.fullName.toLowerCase().includes(query));
    }

    if (sortMode === 'name') {
      view.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
    } else if (sortMode === 'plan') {
      view.sort((a, b) => a.plan.localeCompare(b.plan, 'es'));
    } else {
      // recent (default): más nuevos primero
      view.sort((a, b) => b.createdAt - a.createdAt);
    }

    membersList.innerHTML = '';
    membersEmpty.style.display = view.length ? 'none' : 'block';

    view.forEach(m => {
      const item = document.createElement('div');
      item.className = 'list-group-item d-flex align-items-start justify-content-between gap-3';
      item.dataset.memberId = m.id;

      item.innerHTML = `
        <div class="flex-grow-1">
          <div class="fw-semibold">${escapeHtml(m.fullName)}</div>
          <div class="text-secondary small">${escapeHtml(m.email)} • Plan <span class="badge text-bg-light">${escapeHtml(m.plan.toUpperCase())}</span> • Inicio: ${escapeHtml(m.startDate)}</div>
          <div class="small mt-1"><span class="text-secondary">Mensual:</span> <strong>${formatMoney(m.monthlyPrice)}</strong></div>
        </div>
        <button class="btn btn-sm btn-outline-danger" data-action="remove-member" type="button">Eliminar</button>
      `;

      membersList.appendChild(item);
    });
  }

  function addMember({ fullName, email, plan, startDate }) {
    const newMember = {
      id: uid('m'),
      fullName: fullName.trim(),
      email: email.trim(),
      plan,
      startDate,
      monthlyPrice: memberMonthlyPrice(plan),
      createdAt: Date.now(),
    };

    members.push(newMember);
    save(STORAGE_KEYS.members, members);
    renderMembers();
    showToast('Socio guardado correctamente.', 'success');
  }

  function removeMember(id) {
    members = members.filter(m => m.id !== id);
    save(STORAGE_KEYS.members, members);
    renderMembers();
    showToast('Socio eliminado.', 'info');
  }

  // ---------------------------
  // Routine
  // ---------------------------
  const routineForm = $('#routineForm');
  const routineBoard = $('#routineBoard');
  const routineEmpty = $('#routineEmpty');
  const clearRoutineBtn = $('#clearRoutine');

  const WEEK_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  function renderRoutine() {
    routineBoard.innerHTML = '';

    if (!routine.length) {
      routineEmpty.style.display = 'block';
      return;
    }

    routineEmpty.style.display = 'none';

    WEEK_DAYS.forEach(day => {
      const col = document.createElement('div');
      col.className = 'col-12 col-md-6';
      col.innerHTML = `
        <div class="day-col">
          <h5 class="mb-2">${day}</h5>
          <div data-day="${day}" class="day-list"></div>
        </div>
      `;
      routineBoard.appendChild(col);

      const list = $('[data-day="' + day + '"]', col);

      const items = routine.filter(x => x.day === day);

      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'text-secondary small';
        empty.textContent = 'Sin ejercicios.';
        list.appendChild(empty);
      } else {
        items.forEach(ex => {
          const pill = document.createElement('div');
          pill.className = 'exercise-pill';
          pill.dataset.exerciseId = ex.id;
          pill.innerHTML = `
            <div>
              <div class="title">${escapeHtml(ex.name)}</div>
              <div class="sub">${ex.sets}x${ex.reps}</div>
            </div>
            <button class="btn-icon" type="button" data-action="remove-exercise" aria-label="Eliminar">✕</button>
          `;
          list.appendChild(pill);
        });
      }
    });
  }

  function addExercise({ name, sets, reps, day }) {
    const newEx = {
      id: uid('ex'),
      name: name.trim(),
      sets: Number(sets),
      reps: Number(reps),
      day,
      createdAt: Date.now(),
    };

    routine.push(newEx);
    save(STORAGE_KEYS.routine, routine);
    renderRoutine();
    showToast('Ejercicio agregado a la rutina.', 'success');
  }

  function removeExercise(id) {
    routine = routine.filter(x => x.id !== id);
    save(STORAGE_KEYS.routine, routine);
    renderRoutine();
    showToast('Ejercicio eliminado.', 'info');
  }

  // ---------------------------
  // Classes (JSON)
  // ---------------------------
  const classesStatus = $('#classesStatus');
  const classesList = $('#classesList');
  const classSearch = $('#classSearch');
  const classFilter = $('#classFilter');

  async function loadClasses() {
    classesStatus.textContent = 'Cargando…';

    try {
      // Nota: si abrís el HTML directo (file://), algunos navegadores bloquean fetch.
      // Usá Live Server o serví la carpeta con un servidor local.
      const res = await fetch('data/classes.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      classes = await res.json();
      classesStatus.textContent = 'OK';
      classesStatus.className = 'badge text-bg-success';
      renderClasses();
    } catch (err) {
      // Fallback para que la app funcione incluso si no hay servidor local
      classes = getFallbackClasses();
      classesStatus.textContent = 'Fallback';
      classesStatus.className = 'badge text-bg-warning';
      renderClasses();
      showToast('No se pudo leer classes.json (probá con Live Server). Se cargó un catálogo de ejemplo.', 'error');
    }
  }

  function getFallbackClasses() {
    return [
      { id: 'c1', name: 'HIIT Express', category: 'cardio', durationMin: 30, level: 'Intermedio', price: 250, schedule: [{ day: 'Lunes', time: '19:00' }, { day: 'Miércoles', time: '19:00' }] },
      { id: 'c2', name: 'Yoga Flow', category: 'mind', durationMin: 45, level: 'Todos', price: 220, schedule: [{ day: 'Martes', time: '18:00' }, { day: 'Jueves', time: '18:00' }] },
      { id: 'c3', name: 'Fuerza Total', category: 'fuerza', durationMin: 50, level: 'Avanzado', price: 300, schedule: [{ day: 'Viernes', time: '20:00' }] },
      { id: 'c4', name: 'Movilidad + Stretch', category: 'flexibilidad', durationMin: 40, level: 'Todos', price: 200, schedule: [{ day: 'Sábado', time: '10:30' }] },
    ];
  }

  function renderClasses() {
    const query = (classSearch.value || '').trim().toLowerCase();
    const filter = classFilter.value;

    let view = [...classes];

    if (filter !== 'all') {
      view = view.filter(c => c.category === filter);
    }
    if (query) {
      view = view.filter(c => c.name.toLowerCase().includes(query));
    }

    classesList.innerHTML = '';

    if (!view.length) {
      const div = document.createElement('div');
      div.className = 'text-secondary small mt-2';
      div.textContent = 'No se encontraron clases con ese filtro/búsqueda.';
      classesList.appendChild(div);
      return;
    }

    view.forEach(c => {
      const col = document.createElement('div');
      col.className = 'col';
      col.innerHTML = `
        <div class="gym-card h-100">
          <div class="d-flex align-items-start justify-content-between gap-2">
            <div>
              <h4 class="mb-1">${escapeHtml(c.name)}</h4>
              <div class="meta">
                <span class="me-2"><span class="icon-dot"></span>${escapeHtml(c.category)}</span>
                <span class="me-2">⏱ ${c.durationMin} min</span>
                <span>🏷 ${escapeHtml(c.level)}</span>
              </div>
            </div>
            <div class="text-end">
              <div class="fw-bold">${formatMoney(c.price)}</div>
              <div class="text-secondary small">por clase</div>
            </div>
          </div>

          <div class="mt-3 d-flex flex-wrap gap-2">
            ${(c.schedule || []).map(s => `
              <span class="badge text-bg-light">${escapeHtml(s.day)} ${escapeHtml(s.time)}</span>
            `).join('')}
          </div>

          <div class="mt-3 d-grid">
            <button class="btn btn-dark" type="button" data-action="add-class" data-class-id="${escapeHtml(c.id)}">
              Reservar
            </button>
          </div>
        </div>
      `;
      classesList.appendChild(col);
    });
  }

  // ---------------------------
  // Booking (Carrito / Agenda)
  // ---------------------------
  const bookingList = $('#bookingList');
  const bookingEmpty = $('#bookingEmpty');
  const bookingTotal = $('#bookingTotal');
  const bookingCount = $('#bookingCount');
  const clearBookingBtn = $('#clearBooking');
  const checkoutBtn = $('#checkout');

  function bookingSum() {
    return booking.reduce((acc, item) => acc + (Number(item.price) || 0), 0);
  }

  function renderBooking() {
    bookingList.innerHTML = '';

    bookingEmpty.style.display = booking.length ? 'none' : 'block';
    bookingCount.textContent = String(booking.length);

    if (!booking.length) {
      bookingTotal.textContent = formatMoney(0);
      return;
    }

    booking.forEach((b, idx) => {
      const li = document.createElement('li');
      li.className = 'list-group-item d-flex align-items-center justify-content-between gap-3';
      li.dataset.index = String(idx);

      li.innerHTML = `
        <div class="flex-grow-1">
          <div class="fw-semibold">${escapeHtml(b.name)}</div>
          <div class="text-secondary small">${escapeHtml(b.day)} ${escapeHtml(b.time)} • ${formatMoney(b.price)}</div>
        </div>
        <button class="btn btn-sm btn-outline-danger" type="button" data-action="remove-booking">Quitar</button>
      `;

      bookingList.appendChild(li);
    });

    bookingTotal.textContent = formatMoney(bookingSum());
  }

  function addToBooking(classId) {
    const found = classes.find(c => c.id === classId);
    if (!found) {
      showToast('No se encontró la clase seleccionada.', 'error');
      return;
    }

    // Seleccionamos el primer horario como ejemplo del flujo
    const slot = (found.schedule && found.schedule[0]) ? found.schedule[0] : { day: 'A coordinar', time: '--:--' };

    booking.push({
      classId: found.id,
      name: found.name,
      price: found.price,
      day: slot.day,
      time: slot.time,
      createdAt: Date.now(),
    });

    save(STORAGE_KEYS.booking, booking);
    renderBooking();
    showToast('Clase agregada a tu agenda.', 'success');
  }

  function removeBookingAt(index) {
    booking.splice(index, 1);
    save(STORAGE_KEYS.booking, booking);
    renderBooking();
    showToast('Reserva removida.', 'info');
  }

  function clearBooking() {
    booking = [];
    save(STORAGE_KEYS.booking, booking);
    renderBooking();
    showToast('Agenda vaciada.', 'info');
  }

  function checkout() {
    if (!booking.length) {
      showToast('Tu agenda está vacía. Reservá una clase primero.', 'error');
      return;
    }

    const total = bookingSum();
    // Simula confirmación sin alert(): mostramos salida en DOM y limpiamos agenda
    showToast(`Reserva confirmada. Total: ${formatMoney(total)}. ¡Nos vemos en el gym!`, 'success');
    clearBooking();
  }

  // ---------------------------
  // Seguridad básica: escapar HTML
  // ---------------------------
  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  // ---------------------------
  // Event Listeners
  // ---------------------------
  function bindEvents() {
    // Member form
    memberForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const fullName = $('#fullName').value;
      const email = $('#email').value;
      const plan = $('#plan').value;
      const startDate = $('#startDate').value;

      // Validaciones (sin alerts)
      if (!fullName || fullName.trim().length < 3) {
        showToast('Ingresá un nombre válido (mínimo 3 caracteres).', 'error');
        return;
      }
      if (!isValidEmail(email)) {
        showToast('Ingresá un email válido.', 'error');
        return;
      }
      if (!startDate) {
        showToast('Seleccioná una fecha de inicio.', 'error');
        return;
      }

      addMember({ fullName, email, plan, startDate });
      memberForm.reset();

      // setea una fecha por defecto (hoy) para mejorar UX
      $('#startDate').valueAsDate = new Date();
    });

    // Members: búsqueda + orden
    memberSearch.addEventListener('input', renderMembers);
    memberSort.addEventListener('change', renderMembers);

    // Members: eliminar (delegación)
    membersList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="remove-member"]');
      if (!btn) return;
      const container = btn.closest('[data-member-id]');
      if (!container) return;
      removeMember(container.dataset.memberId);
    });

    // Limpiar miembros
    clearMembersBtn.addEventListener('click', () => {
      members = [];
      save(STORAGE_KEYS.members, members);
      renderMembers();
      showToast('Lista de socios vaciada.', 'info');
    });

    // Routine form
    routineForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const name = $('#exerciseName').value;
      const sets = $('#sets').value;
      const reps = $('#reps').value;
      const day = $('#day').value;

      if (!name || name.trim().length < 2) {
        showToast('Ingresá un ejercicio válido.', 'error');
        return;
      }
      if (Number(sets) < 1 || Number(sets) > 20) {
        showToast('Series debe estar entre 1 y 20.', 'error');
        return;
      }
      if (Number(reps) < 1 || Number(reps) > 50) {
        showToast('Reps debe estar entre 1 y 50.', 'error');
        return;
      }

      addExercise({ name, sets, reps, day });
      routineForm.reset();
      $('#sets').value = 4;
      $('#reps').value = 8;
    });

    // Routine: eliminar ejercicio (delegación en el board)
    routineBoard.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="remove-exercise"]');
      if (!btn) return;

      const pill = btn.closest('[data-exercise-id]');
      if (!pill) return;

      removeExercise(pill.dataset.exerciseId);
    });

    // Vaciar rutina
    clearRoutineBtn.addEventListener('click', () => {
      routine = [];
      save(STORAGE_KEYS.routine, routine);
      renderRoutine();
      showToast('Rutina vaciada.', 'info');
    });

    // Clases: buscar/filtrar
    classSearch.addEventListener('input', renderClasses);
    classFilter.addEventListener('change', renderClasses);

    // Clases: reservar (delegación)
    classesList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="add-class"]');
      if (!btn) return;
      addToBooking(btn.dataset.classId);
    });

    // Booking: quitar item (delegación)
    bookingList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="remove-booking"]');
      if (!btn) return;
      const li = btn.closest('li[data-index]');
      if (!li) return;
      removeBookingAt(Number(li.dataset.index));
    });

    // Booking: vaciar y confirmar
    clearBookingBtn.addEventListener('click', clearBooking);
    checkoutBtn.addEventListener('click', checkout);
  }

  // ---------------------------
  // Init
  // ---------------------------
  function initDefaults() {
    // Fecha por defecto: hoy
    const start = $('#startDate');
    if (start) start.valueAsDate = new Date();
  }

  function init() {
    initDefaults();
    bindEvents();

    renderMembers();
    renderRoutine();
    renderBooking();

    loadClasses();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
