/* Formiqo — Single-file SPA logic (vanilla JS, LocalStorage-backed)
   Features implemented in this demo:
   - Multi-user authentication with roles (Admin, Manager, User, Viewer) using bcryptjs hashing.
   - Session management with auto-logout on inactivity.
   - LocalStorage persistence for users, customers, suppliers, materials, orders, settings, audit logs.
   - CRUD for customers, suppliers, materials, orders (basic workflow statuses).
   - Simple dashboard with charts (Chart.js).
   - Document generation for Price Offer (Quotation) and Purchase Order (printable).
   - Role-based UI controls & permission checks.
   - Multi-language (EN/AR) and RTL toggle.
   - Audit logging of user actions.
   - All data local to the browser.
*/

/* ========= Utilities ========= */
const DB = {
  usersKey: 'formiqo_users_v1',
  customersKey: 'formiqo_customers_v1',
  suppliersKey: 'formiqo_suppliers_v1',
  materialsKey: 'formiqo_materials_v1',
  ordersKey: 'formiqo_orders_v1',
  settingsKey: 'formiqo_settings_v1',
  auditKey: 'formiqo_audit_v1',
  sessionKey: 'formiqo_session_v1'
};

const roles = ['Admin', 'Manager', 'User', 'Viewer'];
const defaultPassword = {
  admin: 'admin123',
  manager: 'manager123',
  user: 'user123',
  viewer: 'view123'
};

const t = { // translations (very small set for demo)
  en: {
    dashboard: 'Dashboard',
    orders: 'Orders',
    customers: 'Customers',
    suppliers: 'Suppliers',
    materials: 'Materials',
    documents: 'Documents',
    system: 'System',
    audit: 'Audit Log',
    signOut: 'Sign out',
    signIn: 'Sign in',
    welcome: 'Welcome',
    createCustomer: 'Create customer',
    createOrder: 'Create order',
    generatePO: 'Generate Purchase Order',
    generateOffer: 'Generate Price Offer'
  },
  ar: {
    dashboard: 'لوحة القيادة',
    orders: 'الطلبات',
    customers: 'العملاء',
    suppliers: 'الموردون',
    materials: 'المواد',
    documents: 'المستندات',
    system: 'النظام',
    audit: 'سجل التدقيق',
    signOut: 'تسجيل الخروج',
    signIn: 'تسجيل الدخول',
    welcome: 'مرحباً',
    createCustomer: 'إنشاء عميل',
    createOrder: 'إنشاء طلب',
    generatePO: 'إنشاء أمر شراء',
    generateOffer: 'إنشاء عرض سعر'
  }
};

let state = {
  currentUser: null,
  lang: 'en',
  rtl: false,
  idleTimeoutSec: 15 * 60, // 15 minutes
  inactivityTimer: null
};

function saveToLS(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function loadFromLS(key, fallback = null) {
  const v = localStorage.getItem(key);
  return v ? JSON.parse(v) : fallback;
}
function nowISO() { return new Date().toISOString(); }
function uid(prefix = '') { return prefix + Math.random().toString(36).slice(2, 9); }

function audit(action, detail = {}) {
  const user = state.currentUser ? state.currentUser.username : 'anonymous';
  const logs = loadFromLS(DB.auditKey, []);
  logs.unshift({
    id: uid('a_'),
    user,
    role: state.currentUser ? state.currentUser.role : null,
    action,
    detail,
    ts: nowISO()
  });
  saveToLS(DB.auditKey, logs);
}

/* ========= Bootstrapping demo data ========= */
function ensureDemoData() {
  // Users
  let users = loadFromLS(DB.usersKey, null);
  if (!users) {
    users = [
      { id: uid('u_'), username: 'admin', role: 'Admin', pwdHash: bcrypt.hashSync(defaultPassword.admin, 10) },
      { id: uid('u_'), username: 'manager', role: 'Manager', pwdHash: bcrypt.hashSync(defaultPassword.manager, 10) },
      { id: uid('u_'), username: 'user', role: 'User', pwdHash: bcrypt.hashSync(defaultPassword.user, 10) },
      { id: uid('u_'), username: 'viewer', role: 'Viewer', pwdHash: bcrypt.hashSync(defaultPassword.viewer, 10) }
    ];
    saveToLS(DB.usersKey, users);
  }

  if (!loadFromLS(DB.customersKey)) {
    const customers = [
      { id: uid('c_'), name: 'Alpha Trading', classification: 'Gold', creditLimit: 50000, address: '123 Commerce St' },
      { id: uid('c_'), name: 'Beta Manufacturing', classification: 'Silver', creditLimit: 20000, address: '456 Industrial Rd' }
    ];
    saveToLS(DB.customersKey, customers);
  }

  if (!loadFromLS(DB.suppliersKey)) {
    const suppliers = [
      { id: uid('s_'), name: 'Global Supplies Co.', performanceScore: 92, address: '789 Supply Ave' }
    ];
    saveToLS(DB.suppliersKey, suppliers);
  }

  if (!loadFromLS(DB.materialsKey)) {
    const materials = [
      { id: uid('m_'), sku: 'MAT-001', name: 'Aluminum Sheet 2mm', unit: 'pcs', price: 12.5, stock: 120 },
      { id: uid('m_'), sku: 'MAT-002', name: 'Steel Rod 10mm', unit: 'm', price: 3.2, stock: 500 }
    ];
    saveToLS(DB.materialsKey, materials);
  }

  if (!loadFromLS(DB.ordersKey)) {
    const orders = [
      {
        id: uid('o_'), orderNumber: 'O-2025-0001',
        customerId: loadFromLS(DB.customersKey)[0].id,
        items: [{ materialId: loadFromLS(DB.materialsKey)[0].id, qty: 10, unitPrice: 12.5 }],
        status: 'Inquiry',
        createdAt: nowISO()
      }
    ];
    saveToLS(DB.ordersKey, orders);
  }

  if (!loadFromLS(DB.settingsKey)) {
    const settings = { companyName: 'Formiqo Demo Co.', companyAddress: 'Demo Address, Local Browser', currency: 'USD' };
    saveToLS(DB.settingsKey, settings);
  }

  if (!loadFromLS(DB.auditKey)) {
    saveToLS(DB.auditKey, []);
  }
}

/* ========= Session & Auth ========= */
function login(username, password) {
  const users = loadFromLS(DB.usersKey, []);
  const user = users.find(u => u.username === username);
  if (!user) return { ok: false, message: 'User not found' };
  const match = bcrypt.compareSync(password, user.pwdHash);
  if (!match) return { ok: false, message: 'Invalid credentials' };
  // Create a simple session (token only stored in localStorage, not secure — demo only)
  const session = {
    token: uid('sess_'),
    userId: user.id,
    username: user.username,
    role: user.role,
    createdAt: nowISO(),
    expiresAt: new Date(Date.now() + state.idleTimeoutSec * 1000).toISOString()
  };
  saveToLS(DB.sessionKey, session);
  state.currentUser = { id: user.id, username: user.username, role: user.role };
  audit('login', { username: user.username });
  startInactivityTimer();
  renderApp();
  return { ok: true, session };
}

function logout() {
  localStorage.removeItem(DB.sessionKey);
  audit('logout', { username: state.currentUser ? state.currentUser.username : null });
  state.currentUser = null;
  stopInactivityTimer();
  renderApp();
}

/* Inactivity auto-logout */
function startInactivityTimer() {
  stopInactivityTimer();
  state.inactivityTimer = setTimeout(() => {
    alert('Session timed out due to inactivity.');
    logout();
    showLoginModal();
  }, state.idleTimeoutSec * 1000);
  // reset timer on any user interaction
  ['click', 'keydown', 'mousemove', 'touchstart'].forEach(evt => {
    window.addEventListener(evt, resetInactivityTimer);
  });
}
function resetInactivityTimer() {
  if (!state.currentUser) return;
  const session = loadFromLS(DB.sessionKey);
  if (session) {
    session.expiresAt = new Date(Date.now() + state.idleTimeoutSec * 1000).toISOString();
    saveToLS(DB.sessionKey, session);
  }
  if (state.inactivityTimer) {
    clearTimeout(state.inactivityTimer);
    startInactivityTimer();
  }
}
function stopInactivityTimer() {
  if (state.inactivityTimer) clearTimeout(state.inactivityTimer);
  ['click', 'keydown', 'mousemove', 'touchstart'].forEach(evt => {
    window.removeEventListener(evt, resetInactivityTimer);
  });
}

/* ========= UI Rendering ========= */
const main = document.getElementById('main');
const loginModal = document.getElementById('loginModal');
const userArea = document.getElementById('userArea');
const sidebar = document.getElementById('sidebar');
const langSelect = document.getElementById('langSelect');
const htmlRoot = document.getElementById('htmlRoot');

function translate(key) {
  return (t[state.lang] && t[state.lang][key]) || t.en[key] || key;
}

function setLang(lang) {
  state.lang = lang;
  langSelect.value = lang;
  // Right-to-left for Arabic
  state.rtl = (lang === 'ar');
  document.documentElement.lang = lang;
  document.documentElement.dir = state.rtl ? 'rtl' : 'ltr';
  renderApp(); // re-render UI with new language/dir
}

function showLoginModal() { loginModal.style.display = 'flex'; }
function hideLoginModal() { loginModal.style.display = 'none'; }

function renderTopUserArea() {
  userArea.innerHTML = '';
  const session = loadFromLS(DB.sessionKey, null);
  if (session && state.currentUser) {
    const name = document.createElement('div');
    name.className = 'text-sm';
    name.textContent = `${state.currentUser.username} (${state.currentUser.role})`;
    userArea.appendChild(name);

    const btn = document.createElement('button');
    btn.className = 'ml-2 bg-red-600 text-white px-3 py-1 rounded text-sm no-print';
    btn.textContent = translate('signOut');
    btn.addEventListener('click', () => {
      logout();
      showLoginModal();
    });
    userArea.appendChild(btn);
    hideLoginModal();
  } else {
    // show sign in button
    const btn = document.createElement('button');
    btn.className = 'bg-blue-600 text-white px-3 py-1 rounded text-sm no-print';
    btn.textContent = translate('signIn');
    btn.addEventListener('click', () => showLoginModal());
    userArea.appendChild(btn);
    showLoginModal();
  }
}

/* Nav */
function setActiveView(view) {
  document.querySelectorAll('.navBtn').forEach(b => b.classList.remove('bg-slate-100', 'font-semibold'));
  const btn = document.querySelector(`.navBtn[data-view="${view}"]`);
  if (btn) { btn.classList.add('bg-slate-100', 'font-semibold'); }
  renderView(view);
}

function initNavEvents() {
  document.querySelectorAll('.navBtn').forEach(b => {
    b.addEventListener('click', () => setActiveView(b.dataset.view));
  });
  document.getElementById('toggleSidebar').addEventListener('click', () => {
    sidebar.classList.toggle('hidden');
  });
}

/* ========= CRUD helpers ========= */
function listCustomers() { return loadFromLS(DB.customersKey, []); }
function listSuppliers() { return loadFromLS(DB.suppliersKey, []); }
function listMaterials() { return loadFromLS(DB.materialsKey, []); }
function listOrders() { return loadFromLS(DB.ordersKey, []); }
function saveCustomers(items) { saveToLS(DB.customersKey, items); }
function saveSuppliers(items) { saveToLS(DB.suppliersKey, items); }
function saveMaterials(items) { saveToLS(DB.materialsKey, items); }
function saveOrders(items) { saveToLS(DB.ordersKey, items); }

/* Permission helper */
function canPerform(action) {
  const role = state.currentUser ? state.currentUser.role : null;
  if (!role) return false;
  // Simple permission mapping for demo
  const perms = {
    'manage_users': ['Admin'],
    'manage_orders': ['Admin', 'Manager'],
    'create_orders': ['Admin', 'Manager', 'User'],
    'view': ['Admin', 'Manager', 'User', 'Viewer']
  };
  return (perms[action] || []).includes(role);
}

/* ========= Views ========= */
function renderApp() {
  renderTopUserArea();
  initNavEvents();
  // default to dashboard
  setActiveView('dashboard');
}

/* Dashboard */
function renderViewDashboard() {
  const settings = loadFromLS(DB.settingsKey, {});
  const orders = listOrders();
  const customers = listCustomers();
  const materials = listMaterials();

  main.innerHTML = `
    <div class="flex items-center justify-between mb-6">
      <div>
        <h2 class="text-2xl font-semibold">${translate('dashboard')}</h2>
        <p class="text-sm text-slate-500">Executive summary (Demo)</p>
      </div>
      <div class="space-x-2">
        <button id="createOrderBtn" class="bg-green-600 text-white px-3 py-1 rounded no-print">${translate('createOrder')}</button>
        <button id="createCustomerBtn" class="bg-blue-600 text-white px-3 py-1 rounded no-print">${translate('createCustomer')}</button>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      <div class="bg-white p-4 rounded shadow">
        <div class="text-sm text-slate-500">Orders</div>
        <div class="text-2xl font-bold">${orders.length}</div>
      </div>
      <div class="bg-white p-4 rounded shadow">
        <div class="text-sm text-slate-500">Customers</div>
        <div class="text-2xl font-bold">${customers.length}</div>
      </div>
      <div class="bg-white p-4 rounded shadow">
        <div class="text-sm text-slate-500">Materials</div>
        <div class="text-2xl font-bold">${materials.length}</div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white p-4 rounded shadow">
        <canvas id="salesChart" height="160"></canvas>
      </div>
      <div class="bg-white p-4 rounded shadow">
        <h3 class="font-semibold mb-3">Recent Orders</h3>
        <div id="recentOrdersList"></div>
      </div>
    </div>
  `;

  document.getElementById('createOrderBtn').addEventListener('click', () => {
    if (!canPerform('create_orders')) return alert('Permission denied');
    openOrderModal();
  });
  document.getElementById('createCustomerBtn').addEventListener('click', () => {
    if (!canPerform('manage_orders')) return alert('Permission denied');
    openCustomerModal();
  });

  // Chart: simple monthly synthetic data based on orders count
  const ctx = document.getElementById('salesChart').getContext('2d');
  const last6 = [...Array(6)].map((_, i) => `M-${6 - i}`);
  const data = last6.map((m, idx) => Math.floor(Math.random() * 20) + orders.length * 0.2 * (idx + 1));

  new Chart(ctx, {
    type: 'line',
    data: { labels: last6, datasets: [{ label: 'Orders', data, borderColor: '#2563eb', backgroundColor: '#bfdbfe', tension: 0.3 }] },
    options: { responsive: true }
  });

  // Recent orders
  const recent = listOrders().slice(0, 6);
  const container = document.getElementById('recentOrdersList');
  container.innerHTML = recent.map(o => {
    const cust = listCustomers().find(c => c.id === o.customerId) || { name: '—' };
    return `<div class="flex justify-between items-center py-2 border-b last:border-b-0">
      <div>
        <div class="font-medium">${o.orderNumber}</div>
        <div class="text-xs text-slate-500">${cust.name} — ${o.status}</div>
      </div>
      <div class="text-sm text-slate-600">${new Date(o.createdAt).toLocaleDateString()}</div>
    </div>`;
  }).join('');
}

/* Customers */
function renderViewCustomers() {
  const customers = listCustomers();
  main.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-xl font-semibold">${translate('customers')}</h2>
      <div>
        <button id="newCustomerBtn" class="bg-blue-600 text-white px-3 py-1 rounded no-print">${translate('createCustomer')}</button>
      </div>
    </div>
    <div class="bg-white rounded shadow overflow-hidden">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="text-left p-3 text-sm">Name</th>
            <th class="text-left p-3 text-sm">Classification</th>
            <th class="text-left p-3 text-sm">Credit Limit</th>
            <th class="text-left p-3 text-sm">Address</th>
            <th class="p-3 text-sm">Actions</th>
          </tr>
        </thead>
        <tbody id="customersTbody"></tbody>
      </table>
    </div>
  `;
  document.getElementById('newCustomerBtn').addEventListener('click', () => {
    if (!canPerform('manage_orders')) return alert('Permission denied');
    openCustomerModal();
  });
  const tbody = document.getElementById('customersTbody');
  tbody.innerHTML = customers.map(c => `
    <tr class="border-t">
      <td class="p-3 text-sm">${c.name}</td>
      <td class="p-3 text-sm">${c.classification || '-'}</td>
      <td class="p-3 text-sm">${c.creditLimit != null ? c.creditLimit : '-'}</td>
      <td class="p-3 text-sm">${c.address || ''}</td>
      <td class="p-3 text-sm">
        <button data-id="${c.id}" class="editCustomerBtn text-blue-600 mr-2">Edit</button>
        <button data-id="${c.id}" class="deleteCustomerBtn text-red-600">Delete</button>
      </td>
    </tr>
  `).join('');
  tbody.querySelectorAll('.editCustomerBtn').forEach(b => {
    b.addEventListener('click', () => openCustomerModal(b.dataset.id));
  });
  tbody.querySelectorAll('.deleteCustomerBtn').forEach(b => {
    b.addEventListener('click', () => {
      if (!canPerform('manage_orders')) return alert('Permission denied');
      if (!confirm('Delete customer?')) return;
      const list = listCustomers().filter(x => x.id !== b.dataset.id);
      saveCustomers(list);
      audit('delete_customer', { id: b.dataset.id });
      renderViewCustomers();
    });
  });
}

/* Suppliers view (similar pattern) */
function renderViewSuppliers() {
  const suppliers = listSuppliers();
  main.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-xl font-semibold">${translate('suppliers')}</h2>
      <div>
        <button id="newSupplierBtn" class="bg-blue-600 text-white px-3 py-1 rounded no-print">New Supplier</button>
      </div>
    </div>
    <div class="bg-white rounded shadow overflow-hidden">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="text-left p-3 text-sm">Name</th>
            <th class="text-left p-3 text-sm">Performance</th>
            <th class="text-left p-3 text-sm">Address</th>
            <th class="p-3 text-sm">Actions</th>
          </tr>
        </thead>
        <tbody id="suppliersTbody"></tbody>
      </table>
    </div>
  `;
  document.getElementById('newSupplierBtn').addEventListener('click', () => openSupplierModal());
  const tbody = document.getElementById('suppliersTbody');
  tbody.innerHTML = suppliers.map(s => `
    <tr class="border-t">
      <td class="p-3 text-sm">${s.name}</td>
      <td class="p-3 text-sm">${s.performanceScore || '-'}</td>
      <td class="p-3 text-sm">${s.address || ''}</td>
      <td class="p-3 text-sm">
        <button data-id="${s.id}" class="editSupplierBtn text-blue-600 mr-2">Edit</button>
        <button data-id="${s.id}" class="deleteSupplierBtn text-red-600">Delete</button>
      </td>
    </tr>
  `).join('');
  tbody.querySelectorAll('.editSupplierBtn').forEach(b => {
    b.addEventListener('click', () => openSupplierModal(b.dataset.id));
  });
  tbody.querySelectorAll('.deleteSupplierBtn').forEach(b => {
    b.addEventListener('click', () => {
      if (!confirm('Delete supplier?')) return;
      const list = listSuppliers().filter(x => x.id !== b.dataset.id);
      saveSuppliers(list);
      audit('delete_supplier', { id: b.dataset.id });
      renderViewSuppliers();
    });
  });
}

/* Materials */
function renderViewMaterials() {
  const materials = listMaterials();
  main.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-xl font-semibold">${translate('materials')}</h2>
      <div>
        <button id="newMaterialBtn" class="bg-blue-600 text-white px-3 py-1 rounded no-print">New Material</button>
      </div>
    </div>
    <div class="bg-white rounded shadow overflow-hidden">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="text-left p-3 text-sm">SKU</th>
            <th class="text-left p-3 text-sm">Name</th>
            <th class="text-left p-3 text-sm">Unit</th>
            <th class="text-right p-3 text-sm">Price</th>
            <th class="text-right p-3 text-sm">Stock</th>
            <th class="p-3 text-sm">Actions</th>
          </tr>
        </thead>
        <tbody id="materialsTbody"></tbody>
      </table>
    </div>
  `;
  document.getElementById('newMaterialBtn').addEventListener('click', () => openMaterialModal());
  const tbody = document.getElementById('materialsTbody');
  tbody.innerHTML = materials.map(m => `
    <tr class="border-t">
      <td class="p-3 text-sm">${m.sku}</td>
      <td class="p-3 text-sm">${m.name}</td>
      <td class="p-3 text-sm">${m.unit}</td>
      <td class="p-3 text-right text-sm">${m.price}</td>
      <td class="p-3 text-right text-sm">${m.stock}</td>
      <td class="p-3 text-sm">
        <button data-id="${m.id}" class="editMaterialBtn text-blue-600 mr-2">Edit</button>
        <button data-id="${m.id}" class="deleteMaterialBtn text-red-600">Delete</button>
      </td>
    </tr>
  `).join('');
  tbody.querySelectorAll('.editMaterialBtn').forEach(b => {
    b.addEventListener('click', () => openMaterialModal(b.dataset.id));
  });
  tbody.querySelectorAll('.deleteMaterialBtn').forEach(b => {
    b.addEventListener('click', () => {
      if (!confirm('Delete material?')) return;
      const list = listMaterials().filter(x => x.id !== b.dataset.id);
      saveMaterials(list);
      audit('delete_material', { id: b.dataset.id });
      renderViewMaterials();
    });
  });
}

/* Orders view */
function renderViewOrders() {
  const orders = listOrders();
  const customers = listCustomers();
  main.innerHTML = `
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-xl font-semibold">${translate('orders')}</h2>
      <div>
        <button id="newOrderBtn" class="bg-green-600 text-white px-3 py-1 rounded no-print">${translate('createOrder')}</button>
      </div>
    </div>

    <div class="bg-white rounded shadow overflow-hidden">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="text-left p-3 text-sm">Order #</th>
            <th class="text-left p-3 text-sm">Customer</th>
            <th class="text-left p-3 text-sm">Items</th>
            <th class="text-left p-3 text-sm">Status</th>
            <th class="p-3 text-sm">Actions</th>
          </tr>
        </thead>
        <tbody id="ordersTbody"></tbody>
      </table>
    </div>
  `;
  document.getElementById('newOrderBtn').addEventListener('click', () => {
    if (!canPerform('create_orders')) return alert('Permission denied');
    openOrderModal();
  });
  const tbody = document.getElementById('ordersTbody');
  tbody.innerHTML = orders.map(o => {
    const cust = customers.find(c => c.id === o.customerId) || { name: '—' };
    return `
      <tr class="border-t">
        <td class="p-3 text-sm">${o.orderNumber}</td>
        <td class="p-3 text-sm">${cust.name}</td>
        <td class="p-3 text-sm">${o.items.length}</td>
        <td class="p-3 text-sm">${o.status}</td>
        <td class="p-3 text-sm">
          <button data-id="${o.id}" class="viewOrderBtn text-blue-600 mr-2">View</button>
          <button data-id="${o.id}" class="genOfferBtn text-indigo-600 mr-2 no-print">Offer</button>
          <button data-id="${o.id}" class="genPOBtn text-green-600 no-print">PO</button>
        </td>
      </tr>
    `;
  }).join('');
  tbody.querySelectorAll('.viewOrderBtn').forEach(b => {
    b.addEventListener('click', () => openOrderView(b.dataset.id));
  });
  tbody.querySelectorAll('.genOfferBtn').forEach(b => {
    b.addEventListener('click', () => generateDocument(b.dataset.id, 'offer'));
  });
  tbody.querySelectorAll('.genPOBtn').forEach(b => {
    b.addEventListener('click', () => generateDocument(b.dataset.id, 'po'));
  });
}

/* Documents view (list available documents for quick export) */
function renderViewDocuments() {
  const orders = listOrders();
  main.innerHTML = `
    <div class="mb-4">
      <h2 class="text-xl font-semibold">${translate('documents')}</h2>
      <p class="text-sm text-slate-500">Generate Price Offers or Purchase Orders from existing orders.</p>
    </div>

    <div class="bg-white p-4 rounded shadow">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="p-3 text-left text-sm">Order #</th>
            <th class="p-3 text-left text-sm">Status</th>
            <th class="p-3 text-left text-sm">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${orders.map(o => `
            <tr class="border-t">
              <td class="p-3 text-sm">${o.orderNumber}</td>
              <td class="p-3 text-sm">${o.status}</td>
              <td class="p-3 text-sm">
                <button data-id="${o.id}" class="genOfferBtn text-indigo-600 mr-2 no-print">Generate Offer</button>
                <button data-id="${o.id}" class="genPOBtn text-green-600 no-print">Generate PO</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
  document.querySelectorAll('.genOfferBtn').forEach(b => b.addEventListener('click', () => generateDocument(b.dataset.id, 'offer')));
  document.querySelectorAll('.genPOBtn').forEach(b => b.addEventListener('click', () => generateDocument(b.dataset.id, 'po')));
}

/* Settings view */
function renderViewSettings() {
  const settings = loadFromLS(DB.settingsKey, {});
  main.innerHTML = `
    <div class="mb-4">
      <h2 class="text-xl font-semibold">${translate('system')}</h2>
      <p class="text-sm text-slate-500">Company settings and system configuration (local demo)</p>
    </div>

    <div class="bg-white p-4 rounded shadow max-w-2xl">
      <div class="mb-3">
        <label class="text-sm text-slate-600">Company Name</label>
        <input id="companyName" value="${settings.companyName || ''}" class="w-full border rounded px-3 py-2" />
      </div>
      <div class="mb-3">
        <label class="text-sm text-slate-600">Address</label>
        <input id="companyAddress" value="${settings.companyAddress || ''}" class="w-full border rounded px-3 py-2" />
      </div>
      <div class="mb-3">
        <label class="text-sm text-slate-600">Currency</label>
        <input id="companyCurrency" value="${settings.currency || 'USD'}" class="w-full border rounded px-3 py-2" />
      </div>
      <div class="flex gap-2">
        <button id="saveSettingsBtn" class="bg-blue-600 text-white px-4 py-2 rounded no-print">Save</button>
        <button id="resetDemoBtn" class="bg-red-600 text-white px-4 py-2 rounded no-print">Reset Demo Data</button>
      </div>
    </div>
  `;
  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    const s = { companyName: document.getElementById('companyName').value, companyAddress: document.getElementById('companyAddress').value, currency: document.getElementById('companyCurrency').value };
    saveToLS(DB.settingsKey, s);
    audit('update_settings', s);
    alert('Saved');
  });
  document.getElementById('resetDemoBtn').addEventListener('click', () => {
    if (!confirm('Reset demo data? This will erase current data in this browser.')) return;
    localStorage.clear();
    ensureDemoData();
    audit('reset_demo');
    location.reload();
  });
}

/* Audit log view */
function renderViewAudit() {
  const logs = loadFromLS(DB.auditKey, []);
  main.innerHTML = `
    <div class="mb-4">
      <h2 class="text-xl font-semibold">${translate('audit')}</h2>
    </div>
    <div class="bg-white rounded shadow overflow-auto">
      <table class="w-full table-auto">
        <thead class="bg-slate-50">
          <tr>
            <th class="p-2 text-left text-xs">Time</th>
            <th class="p-2 text-left text-xs">User</th>
            <th class="p-2 text-left text-xs">Role</th>
            <th class="p-2 text-left text-xs">Action</th>
            <th class="p-2 text-left text-xs">Details</th>
          </tr>
        </thead>
        <tbody>
          ${logs.map(l => `
            <tr class="border-t">
              <td class="p-2 text-xs">${new Date(l.ts).toLocaleString()}</td>
              <td class="p-2 text-xs">${l.user}</td>
              <td class="p-2 text-xs">${l.role || ''}</td>
              <td class="p-2 text-xs">${l.action}</td>
              <td class="p-2 text-xs">${JSON.stringify(l.detail)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/* Generic render dispatcher */
function renderView(view) {
  // permission: viewer can see only dashboard and views
  if (!state.currentUser && view !== 'dashboard') {
    showLoginModal();
    return;
  }
  // basic access control: certain views require manage permissions
  switch (view) {
    case 'dashboard': renderViewDashboard(); break;
    case 'customers': if (!canPerform('view')) { alert('Permission denied'); return; } renderViewCustomers(); break;
    case 'suppliers': if (!canPerform('view')) { alert('Permission denied'); return; } renderViewSuppliers(); break;
    case 'materials': if (!canPerform('view')) { alert('Permission denied'); return; } renderViewMaterials(); break;
    case 'orders': if (!canPerform('view')) { alert('Permission denied'); return; } renderViewOrders(); break;
    case 'documents': if (!canPerform('view')) { alert('Permission denied'); return; } renderViewDocuments(); break;
    case 'settings': if (!canPerform('manage_users')) { alert('Permission denied'); return; } renderViewSettings(); break;
    case 'audit': if (!canPerform('manage_users')) { alert('Permission denied'); return; } renderViewAudit(); break;
    default: renderViewDashboard(); break;
  }
}

/* ========= Modals & Forms ========= */
function openCustomerModal(id = null) {
  const customers = listCustomers();
  const existing = id ? customers.find(c => c.id === id) : null;
  const modalHtml = `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div class="bg-white rounded-lg shadow-lg w-full max-w-md p-6">
        <h3 class="text-lg font-semibold mb-3">${existing ? 'Edit customer' : 'New customer'}</h3>
        <div class="space-y-3">
          <div><label class="text-sm">Name</label><input id="custName" value="${existing ? existing.name : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Classification</label><input id="custClass" value="${existing ? existing.classification || '' : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Credit Limit</label><input id="custCredit" value="${existing ? (existing.creditLimit || '') : ''}" type="number" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Address</label><input id="custAddr" value="${existing ? existing.address || '' : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div class="flex justify-end gap-2 mt-2">
            <button id="cancelCust" class="px-3 py-2 rounded border">Cancel</button>
            <button id="saveCust" class="px-3 py-2 rounded bg-blue-600 text-white">${existing ? 'Save' : 'Create'}</button>
          </div>
        </div>
      </div>
    </div>
  `;
  const node = document.createElement('div');
  node.innerHTML = modalHtml;
  document.body.appendChild(node);
  document.getElementById('cancelCust').addEventListener('click', () => node.remove());
  document.getElementById('saveCust').addEventListener('click', () => {
    const name = document.getElementById('custName').value.trim();
    if (!name) return alert('Name required');
    if (existing) {
      existing.name = name;
      existing.classification = document.getElementById('custClass').value.trim();
      existing.creditLimit = Number(document.getElementById('custCredit').value) || 0;
      existing.address = document.getElementById('custAddr').value.trim();
      saveCustomers(customers);
      audit('edit_customer', { id: existing.id });
    } else {
      const nc = { id: uid('c_'), name, classification: document.getElementById('custClass').value.trim(), creditLimit: Number(document.getElementById('custCredit').value) || 0, address: document.getElementById('custAddr').value.trim() };
      customers.push(nc);
      saveCustomers(customers);
      audit('create_customer', { id: nc.id });
    }
    node.remove();
    renderViewCustomers();
  });
}

function openSupplierModal(id = null) {
  const suppliers = listSuppliers();
  const existing = id ? suppliers.find(s => s.id === id) : null;
  const modalHtml = `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div class="bg-white rounded-lg shadow-lg w-full max-w-md p-6">
        <h3 class="text-lg font-semibold mb-3">${existing ? 'Edit supplier' : 'New supplier'}</h3>
        <div class="space-y-3">
          <div><label class="text-sm">Name</label><input id="supName" value="${existing ? existing.name : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Performance Score</label><input id="supScore" value="${existing ? existing.performanceScore || '' : ''}" type="number" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Address</label><input id="supAddr" value="${existing ? existing.address || '' : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div class="flex justify-end gap-2 mt-2">
            <button id="cancelSup" class="px-3 py-2 rounded border">Cancel</button>
            <button id="saveSup" class="px-3 py-2 rounded bg-blue-600 text-white">${existing ? 'Save' : 'Create'}</button>
          </div>
        </div>
      </div>
    </div>
  `;
  const node = document.createElement('div');
  node.innerHTML = modalHtml;
  document.body.appendChild(node);
  document.getElementById('cancelSup').addEventListener('click', () => node.remove());
  document.getElementById('saveSup').addEventListener('click', () => {
    const name = document.getElementById('supName').value.trim();
    if (!name) return alert('Name required');
    if (existing) {
      existing.name = name;
      existing.performanceScore = Number(document.getElementById('supScore').value) || 0;
      existing.address = document.getElementById('supAddr').value.trim();
      saveSuppliers(suppliers);
      audit('edit_supplier', { id: existing.id });
    } else {
      const nc = { id: uid('s_'), name, performanceScore: Number(document.getElementById('supScore').value) || 0, address: document.getElementById('supAddr').value.trim() };
      suppliers.push(nc);
      saveSuppliers(suppliers);
      audit('create_supplier', { id: nc.id });
    }
    node.remove();
    renderViewSuppliers();
  });
}

function openMaterialModal(id = null) {
  const materials = listMaterials();
  const existing = id ? materials.find(m => m.id === id) : null;
  const modalHtml = `
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div class="bg-white rounded-lg shadow-lg w-full max-w-md p-6">
        <h3 class="text-lg font-semibold mb-3">${existing ? 'Edit material' : 'New material'}</h3>
        <div class="space-y-3">
          <div><label class="text-sm">SKU</label><input id="matSku" value="${existing ? existing.sku : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Name</label><input id="matName" value="${existing ? existing.name : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Unit</label><input id="matUnit" value="${existing ? existing.unit : ''}" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Price</label><input id="matPrice" value="${existing ? existing.price : ''}" type="number" class="w-full border rounded px-3 py-2" /></div>
          <div><label class="text-sm">Stock</label><input id="matStock" value="${existing ? existing.stock : ''}" type="number" class="w-full border rounded px-3 py-2" /></div>
          <div class="flex justify-end gap-2 mt-2">
            <button id="cancelMat" class="px-3 py-2 rounded border">Cancel</button>
            <button id="saveMat" class="px-3 py-2 rounded bg-blue-600 text-white">${existing ? 'Save' : 'Create'}</button>
          </div>
        </div>
      </div>
    </div>
  `;
  const node = document.createElement('div');
  node.innerHTML = modalHtml;
  document.body.appendChild(node);
  document.getElementById('cancelMat').addEventListener('click', () => node.remove());
  document.getElementById('saveMat').addEventListener('click', () => {
    const sku = document.getElementById('matSku').value.trim();
    const name = document.getElementById('matName').value.trim();
    if (!sku || !name) return alert('SKU and Name required');
    if (existing) {
      existing.sku = sku; existing.name = name; existing.unit = document.getElementById('matUnit').value.trim();
      existing.price = Number(document.getElementById('matPrice').value) || 0; existing.stock = Number(document.getElementById('matStock').value) || 0;
      saveMaterials(materials);
      audit('edit_material', { id: existing.id });
    } else {
      const nm = { id: uid('m_'), sku, name, unit: document.getElementById('matUnit').value.trim(), price: Number(document.getElementById('matPrice').value) || 0, stock: Number(document.getElementById('matStock').value) || 0 };
      materials.push(nm);
      saveMaterials(materials);
      audit('create_material', { id: nm.id });
    }
    node.remove();
    renderViewMaterials();
  });
}

function openOrderModal(existingId = null) {
  const customers = listCustomers();
  const materials = listMaterials();
  const orders = listOrders();
  const existing = existingId ? orders.find(o => o.id === existingId) : null;

  const modalHtml = `
    <div class="fixed inset-0 bg-black/40 overflow-auto flex items-start justify-center p-6 z-50">
      <div class="bg-white rounded-lg shadow-lg w-full max-w-3xl p-6">
        <h3 class="text-lg font-semibold mb-3">${existing ? 'Edit Order' : 'New Order'}</h3>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label class="text-sm">Customer</label>
            <select id="orderCustomer" class="w-full border rounded px-3 py-2">
              ${customers.map(c => `<option value="${c.id}" ${existing && c.id === existing.customerId ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="text-sm">Status</label>
            <select id="orderStatus" class="w-full border rounded px-3 py-2">
              ${['Inquiry','Quotation','Confirmed','Production','Quality Check','Shipping','Delivered','Invoiced','Paid'].map(s => `<option ${existing && existing.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="mt-4">
          <h4 class="font-medium">Line items</h4>
          <div class="mt-2" id="orderLines"></div>

          <div class="mt-3 flex gap-2">
            <select id="addMaterialSelect" class="border px-2 py-1 rounded">
              ${materials.map(m => `<option value="${m.id}">${m.sku} — ${m.name} (${m.unit}) [stock:${m.stock}]</option>`).join('')}
            </select>
            <input id="addQty" type="number" value="1" class="border px-2 py-1 rounded w-20" />
            <button id="addLineBtn" class="bg-gray-800 text-white px-3 py-1 rounded">Add</button>
          </div>
        </div>

        <div class="flex justify-end gap-2 mt-4">
          <button id="cancelOrder" class="px-3 py-2 border rounded">Cancel</button>
          <button id="saveOrder" class="px-3 py-2 rounded bg-green-600 text-white">${existing ? 'Save' : 'Create'}</button>
        </div>
      </div>
    </div>
  `;

  const node = document.createElement('div');
  node.innerHTML = modalHtml;
  document.body.appendChild(node);

  // Line items state
  let lines = existing ? existing.items.map(i => ({ ...i })) : [];

  function renderLines() {
    const container = node.querySelector('#orderLines');
    container.innerHTML = lines.map((ln, idx) => {
      const mat = materials.find(m => m.id === ln.materialId) || { name: '—', unit: '' };
      return `
        <div class="flex items-center gap-2 border p-2 rounded mb-2">
          <div class="flex-1">
            <div class="font-medium text-sm">${mat.name}</div>
            <div class="text-xs text-slate-500">${mat.sku || ''} • ${mat.unit}</div>
          </div>
          <input data-idx="${idx}" class="lineQty border px-2 py-1 w-20" value="${ln.qty}" type="number" />
          <input data-idx="${idx}" class="linePrice border px-2 py-1 w-28" value="${ln.unitPrice || mat.price || 0}" type="number" />
          <button data-idx="${idx}" class="removeLineBtn text-red-600">Remove</button>
        </div>
      `;
    }).join('');
    container.querySelectorAll('.removeLineBtn').forEach(b => {
      b.addEventListener('click', (e) => {
        const idx = Number(b.dataset.idx);
        lines.splice(idx, 1);
        renderLines();
      });
    });
    container.querySelectorAll('.lineQty').forEach(inp => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.idx);
        lines[idx].qty = Number(inp.value) || 0;
      });
    });
    container.querySelectorAll('.linePrice').forEach(inp => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.idx);
        lines[idx].unitPrice = Number(inp.value) || 0;
      });
    });
  }

  renderLines();

  node.querySelector('#addLineBtn').addEventListener('click', () => {
    const matId = node.querySelector('#addMaterialSelect').value;
    const qty = Number(node.querySelector('#addQty').value) || 1;
    const mat = materials.find(m => m.id === matId);
    lines.push({ materialId: matId, qty, unitPrice: mat.price || 0 });
    renderLines();
  });

  node.querySelector('#cancelOrder').addEventListener('click', () => node.remove());
  node.querySelector('#saveOrder').addEventListener('click', () => {
    const customerId = node.querySelector('#orderCustomer').value;
    const status = node.querySelector('#orderStatus').value;
    if (lines.length === 0) return alert('Add at least one line');
    if (existing) {
      existing.customerId = customerId;
      existing.items = lines;
      existing.status = status;
      saveOrders(orders);
      audit('edit_order', { id: existing.id });
    } else {
      const newOrder = { id: uid('o_'), orderNumber: `O-${new Date().getFullYear()}-${String(orders.length + 1).padStart(4,'0')}`, customerId, items: lines, status, createdAt: nowISO() };
      orders.unshift(newOrder);
      saveOrders(orders);
      audit('create_order', { id: newOrder.id });
    }
    node.remove();
    renderViewOrders();
  });
}

/* Order view */
function openOrderView(id) {
  const orders = listOrders();
  const order = orders.find(o => o.id === id);
  const cust = listCustomers().find(c => c.id === order.customerId) || { name: '—' };
  const materials = listMaterials();
  main.innerHTML = `
    <div class="mb-4">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-xl font-semibold">${order.orderNumber}</h2>
          <div class="text-sm text-slate-500">${cust.name} • ${order.status}</div>
        </div>
        <div class="flex gap-2 no-print">
          <button id="backOrders" class="px-3 py-1 border rounded">Back</button>
          <button id="genOffer" class="px-3 py-1 bg-indigo-600 text-white rounded">Generate Offer</button>
          <button id="genPO" class="px-3 py-1 bg-green-600 text-white rounded">Generate PO</button>
        </div>
      </div>
    </div>

    <div class="bg-white p-4 rounded shadow">
      <h3 class="font-medium mb-2">Items</h3>
      <div>
        ${order.items.map((it, idx) => {
          const mat = materials.find(m => m.id === it.materialId) || { name: '—' };
          return `<div class="flex justify-between py-2 border-b">
            <div><div class="font-medium text-sm">${mat.name}</div><div class="text-xs text-slate-500">${mat.sku || ''}</div></div>
            <div class="text-sm">${it.qty} × ${it.unitPrice} = ${(it.qty * it.unitPrice).toFixed(2)}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
  `;
  document.getElementById('backOrders').addEventListener('click', () => renderViewOrders());
  document.getElementById('genOffer').addEventListener('click', () => generateDocument(id, 'offer'));
  document.getElementById('genPO').addEventListener('click', () => generateDocument(id, 'po'));
}

/* ========= Document generation (simple printable templates) ========= */
function generateDocument(orderId, type = 'offer') {
  const orders = listOrders();
  const order = orders.find(o => o.id === orderId);
  if (!order) return alert('Order not found');
  const settings = loadFromLS(DB.settingsKey, {});
  const customers = listCustomers();
  const materials = listMaterials();
  const cust = customers.find(c => c.id === order.customerId) || { name: '—' };

  const template = document.getElementById('docTemplate').content.cloneNode(true);
  const title = (type === 'po') ? 'Purchase Order' : 'Price Offer';
  template.querySelector('[data-doc-title]').textContent = title;
  template.querySelector('[data-doc-sub]').textContent = (type === 'po') ? 'Purchase Order generated by system' : 'Price Offer / Quotation';
  template.querySelector('[data-company-name]').textContent = settings.companyName || 'Company';
  template.querySelector('[data-company-address]').textContent = settings.companyAddress || '';
  template.querySelector('[data-to]').textContent = `${cust.name} (${cust.address || ''})`;
  template.querySelector('[data-date]').textContent = new Date().toLocaleDateString();
  template.querySelector('[data-ref]').textContent = order.orderNumber;

  const tbody = template.querySelector('[data-lines]');
  let subtotal = 0;
  order.items.forEach((it, idx) => {
    const mat = materials.find(m => m.id === it.materialId) || { name: '—' };
    const total = (it.qty * it.unitPrice);
    subtotal += total;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="border px-2 py-1 text-sm">${idx + 1}</td>
                    <td class="border px-2 py-1 text-sm">${mat.name}</td>
                    <td class="border px-2 py-1 text-right text-sm">${it.qty}</td>
                    <td class="border px-2 py-1 text-right text-sm">${it.unitPrice.toFixed(2)}</td>
                    <td class="border px-2 py-1 text-right text-sm">${total.toFixed(2)}</td>`;
    tbody.appendChild(tr);
  });

  const taxes = +(subtotal * 0.05).toFixed(2); // demo 5%
  template.querySelector('[data-subtotal]').textContent = subtotal.toFixed(2) + ' ' + (settings.currency || 'USD');
  template.querySelector('[data-taxes]').textContent = taxes.toFixed(2) + ' ' + (settings.currency || 'USD');
  template.querySelector('[data-total]').textContent = (subtotal + taxes).toFixed(2) + ' ' + (settings.currency || 'USD');

  // Open printable window
  const w = window.open('', '_blank', 'width=900,height=700');
  const html = `
    <html ${state.rtl ? 'dir="rtl" lang="ar"' : 'lang="en"'}><head>
      <meta charset="utf-8" />
      <title>${title} - ${order.orderNumber}</title>
      <style>
        body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial; color: #111827; margin: 20px; }
        table { width: 100%; border-collapse: collapse; }
        .border { border: 1px solid #e5e7eb; }
        .text-right { text-align: right; }
        .text-left { text-align: left; }
      </style>
    </head><body>${(new XMLSerializer()).serializeToString(template)}<script>setTimeout(()=>window.print(), 500);</script></body></html>
  `;
  w.document.open();
  w.document.write(html);
  w.document.close();
  audit('generate_document', { orderId, type });
}

/* ========= Events & Initialization ========= */
document.addEventListener('DOMContentLoaded', () => {
  ensureDemoData();

  // Load session if present
  const session = loadFromLS(DB.sessionKey, null);
  if (session) {
    const users = loadFromLS(DB.usersKey, []);
    const u = users.find(x => x.id === session.userId) || users.find(x => x.username === session.username);
    if (u) {
      state.currentUser = { id: u.id, username: u.username, role: u.role };
    }
  }
  // language control
  const savedLang = loadFromLS(DB.settingsKey, {}).lang;
  if (savedLang) setLang(savedLang);
  else setLang('en');

  // Bind login
  document.getElementById('loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = document.getElementById('loginUsername').value.trim();
    const p = document.getElementById('loginPassword').value;
    const res = login(u, p);
    if (!res.ok) {
      alert(res.message);
    } else {
      hideLoginModal();
      renderApp();
    }
  });

  document.getElementById('continueAsGuest').addEventListener('click', () => {
    hideLoginModal();
    state.currentUser = { username: 'guest', role: 'Viewer', id: uid('u_') };
    audit('guest_continue');
    renderApp();
  });

  langSelect.addEventListener('change', (e) => {
    setLang(e.target.value);
    const s = loadFromLS(DB.settingsKey, {});
    s.lang = e.target.value;
    saveToLS(DB.settingsKey, s);
  });

  // quick handlers
  document.addEventListener('click', (e) => {
    // placeholder for global actions
  });

  // initial render
  renderApp();
});