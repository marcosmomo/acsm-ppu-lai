(() => {
  'use strict';

  let credential = '';
  let orders = [];
  let activeFilter = 'all';

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const titleBySection = { overview: 'Overview', orders: 'Production Orders', 'data-space': 'Data Space', api: 'API Resources' };

  function navigate() {
    const requested = location.hash.slice(1);
    const section = titleBySection[requested] ? requested : 'overview';
    $$('.page-section').forEach((item) => item.classList.toggle('active', item.id === section));
    $$('.nav-link').forEach((item) => item.classList.toggle('active', item.dataset.section === section));
    $('#page-title').textContent = titleBySection[section];
    document.title = `${titleBySection[section]} | MES-LAI-01`;
  }

  async function apiRequest(path, authenticated = false) {
    const headers = {};
    if (authenticated && credential) headers.Authorization = `Bearer ${credential}`;
    const response = await fetch(path, { method: 'GET', headers, cache: 'no-store' });
    let body;
    try { body = await response.json(); } catch { body = { error: { code: 'INVALID_RESPONSE', message: 'The API returned an invalid response.' } }; }
    return { response, body };
  }

  async function loadStatus() {
    try {
      const { response, body } = await apiRequest('/api/status');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      $('#service-status').textContent = body.status === 'available' ? 'Available' : String(body.status || 'Unknown');
      $('#service-status').className = body.status === 'available' ? 'online' : 'offline';
      $('#service-detail').textContent = `Port ${body.port} · ${body.readOnly ? 'Read only' : 'Mode unspecified'}`;
      $('#identity-name').textContent = body.service?.name || 'MES-LAI-01';
      $('#identity-id').textContent = body.service?.id || 'mes-lai-01';
    } catch {
      $('#service-status').textContent = 'Unavailable';
      $('#service-status').className = 'offline';
      $('#service-detail').textContent = 'Could not reach /api/status';
    }
  }

  function setMessage(text, type = 'info') {
    const message = $('#orders-message');
    message.textContent = text;
    message.className = `notice ${type}`;
  }

  function updateAuthenticationState() {
    const authenticated = Boolean(credential);
    $('#header-auth-state').textContent = authenticated ? 'Authenticated' : 'Authentication required';
    $('#header-auth-state').className = `badge ${authenticated ? 'authenticated' : 'auth-required'}`;
    $$('.open-auth').forEach((button) => { button.hidden = authenticated; });
    $('#authenticated-actions').hidden = !authenticated;
  }

  function formatStatus(status) {
    return String(status).split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  }

  function updateMetrics() {
    const planned = orders.reduce((sum, order) => sum + Number(order.quantity || 0), 0);
    const completed = orders.reduce((sum, order) => sum + Number(order.completedQuantity || 0), 0);
    const remaining = Math.max(0, planned - completed);
    const percent = planned ? (completed / planned) * 100 : 0;
    $('#order-count').textContent = orders.length.toLocaleString('en-US');
    $('#planned-total').textContent = planned.toLocaleString('en-US');
    $('#completed-total').textContent = completed.toLocaleString('en-US');
    $('#global-percent').textContent = `${percent.toFixed(1)}%`;
    $('#global-bar').value = percent;
    $('#global-completed').textContent = `${completed.toLocaleString('en-US')} of ${planned.toLocaleString('en-US')} units`;
    $('#global-remaining').textContent = `${remaining.toLocaleString('en-US')} remaining`;

    const counts = orders.reduce((result, order) => ({ ...result, [order.status]: (result[order.status] || 0) + 1 }), {});
    const statuses = ['planned', 'in-progress', 'completed'];
    $('#status-breakdown').innerHTML = statuses.map((status) => {
      const count = counts[status] || 0;
      const width = orders.length ? Math.round(count / orders.length * 100) : 0;
      return `<div class="status-row"><span>${formatStatus(status)}</span><progress class="status-track ${status}" value="${width}" max="100" aria-label="${formatStatus(status)} orders"></progress><b>${count}</b></div>`;
    }).join('');
    statuses.forEach((status) => { $(`#filter-${status}`).textContent = counts[status] || 0; });
    $('#filter-all').textContent = orders.length;
  }

  function renderOrders() {
    const visible = activeFilter === 'all' ? orders : orders.filter((order) => order.status === activeFilter);
    if (!visible.length) {
      $('#orders-body').innerHTML = '<tr><td colspan="9" class="table-empty">No orders match this filter.</td></tr>';
      return;
    }
    $('#orders-body').innerHTML = visible.map((order) => {
      const quantity = Number(order.quantity || 0);
      const completed = Number(order.completedQuantity || 0);
      const remaining = Math.max(0, quantity - completed);
      const progress = quantity ? Math.round(completed / quantity * 100) : 0;
      const dueDate = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(order.dueDate));
      return `<tr><td><strong>${escapeHtml(order.id)}</strong></td><td>${escapeHtml(order.product)}</td><td>${quantity.toLocaleString('en-US')}</td><td>${completed.toLocaleString('en-US')}</td><td>${remaining.toLocaleString('en-US')}</td><td><progress class="progress order-progress ${escapeHtml(order.status)}" value="${progress}" max="100" aria-label="${progress}% complete"></progress><small>${progress}%</small></td><td><span class="status-pill ${escapeHtml(order.status)}">${formatStatus(order.status)}</span></td><td>${dueDate}</td><td>${escapeHtml(order.workCenter)}</td></tr>`;
    }).join('');
  }

  function escapeHtml(value) {
    const element = document.createElement('span');
    element.textContent = String(value ?? '');
    return element.innerHTML;
  }

  async function loadOrders() {
    try {
      const { response, body } = await apiRequest('/api/v1/production-orders', true);
      if (response.status === 401) {
        credential = '';
        throw new Error('The credential was rejected (HTTP 401). It has been cleared from memory.');
      }
      if (response.status === 503) throw new Error('MES authentication is not configured (HTTP 503).');
      if (!response.ok) throw new Error(`The API returned HTTP ${response.status}.`);
      orders = Array.isArray(body.items) ? body.items : [];
      updateAuthenticationState();
      updateMetrics();
      renderOrders();
      setMessage(`${orders.length} production orders loaded from the authenticated read-only API.`, 'info');
      return true;
    } catch (error) {
      orders = [];
      credential = '';
      updateAuthenticationState();
      setMessage(error instanceof TypeError ? 'The production-orders API is unavailable.' : error.message, 'error');
      return false;
    }
  }

  async function inspectEndpoint(path) {
    const protectedResource = path === '/api/v1/production-orders';
    if (protectedResource && !credential) {
      $('#auth-dialog').showModal();
      $('#credential').focus();
      $('#auth-error').textContent = 'Authenticate before inspecting this protected resource.';
      return;
    }
    $('#json-viewer').hidden = false;
    $('#viewer-title').textContent = `GET ${path}`;
    $('#json-output').textContent = 'Loading…';
    try {
      const { response, body } = await apiRequest(path, protectedResource);
      $('#json-output').textContent = `HTTP ${response.status}\n\n${JSON.stringify(body, null, 2)}`;
      $('#json-viewer').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch {
      $('#json-output').textContent = 'API unavailable. No response was received.';
    }
  }

  window.addEventListener('hashchange', navigate);
  $$('.filter').forEach((button) => button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    $$('.filter').forEach((item) => item.classList.toggle('active', item === button));
    renderOrders();
  }));
  $$('.open-auth').forEach((button) => button.addEventListener('click', () => { $('#auth-error').textContent = ''; $('#auth-dialog').showModal(); $('#credential').focus(); }));
  $('#close-auth').addEventListener('click', () => { $('#credential').value = ''; $('#auth-dialog').close(); });
  function clearLocalSession() {
    credential = '';
    orders = [];
    $('#credential').value = '';
    $('#auth-error').textContent = '';
    if ($('#auth-dialog').open) $('#auth-dialog').close();
    $('#orders-body').innerHTML = '<tr><td colspan="9" class="table-empty">No authenticated data loaded.</td></tr>';
    $('#order-count').textContent = '—';
    $('#planned-total').textContent = '—';
    $('#completed-total').textContent = '—';
    $('#global-percent').textContent = '—';
    $('#global-bar').value = 0;
    $('#global-completed').textContent = 'Authentication required';
    $('#global-remaining').textContent = '— remaining';
    $('#status-breakdown').innerHTML = '<p class="empty">Authenticate to calculate distribution.</p>';
    ['all', 'planned', 'in-progress', 'completed'].forEach((status) => { $(`#filter-${status}`).textContent = '0'; });
    setMessage('Credential cleared from page memory. Authenticate to load production orders.', 'info');
    updateAuthenticationState();
  }
  $('#disconnect').addEventListener('click', clearLocalSession);
  $$('.end-session').forEach((button) => button.addEventListener('click', clearLocalSession));
  $('#auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    credential = $('#credential').value;
    $('#credential').value = '';
    $('#auth-error').textContent = 'Validating…';
    if (await loadOrders()) { $('#auth-error').textContent = ''; $('#auth-dialog').close(); }
    else $('#auth-error').textContent = $('#orders-message').textContent;
  });
  $$('.inspect').forEach((button) => button.addEventListener('click', () => inspectEndpoint(button.dataset.endpoint)));
  $('#close-viewer').addEventListener('click', () => { $('#json-viewer').hidden = true; $('#json-output').textContent = ''; });

  navigate();
  updateAuthenticationState();
  loadStatus();
})();
