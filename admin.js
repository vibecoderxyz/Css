/* ==========================================================================
   SMSPool Pro - admin control panel client
   Vanilla JS. Session cookie is HttpOnly; only the CSRF token is readable.
   ========================================================================== */
(function () {
  'use strict';

  var state = {
    paymentMethods: [],
    admin: null,
    pkrRate: 280,
    section: 'overview',
    overview: null,
    services: [],
    orders: { page: 1, status: 'all', q: '' },
    users: { page: 1, q: '' },
    topups: { page: 1, status: 'pending' },
    catalog: { q: '' },
    audit: { page: 1 },
  };

  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function money(value) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    var rate = Number(state.pkrRate) > 0 ? Number(state.pkrRate) : 280;
    return 'PKR ' + Math.round(n * rate).toLocaleString('en-US');
  }

  function pct(value) {
    var n = Number(value);
    return (isFinite(n) ? n.toFixed(1) : '0.0') + '%';
  }

  function cookie(name) {
    var parts = ('; ' + document.cookie).split('; ' + name + '=');
    return parts.length === 2 ? decodeURIComponent(parts[1].split(';')[0]) : '';
  }

  function api(path, options) {
    var opts = options || {};
    var headers = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    var csrf = cookie('sp_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
    return fetch(path, {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (res.status === 401 && path.indexOf('/api/admin/login') === -1) {
          showLogin();
        }
        if (!res.ok) {
          var err = new Error((data && data.error && data.error.message) || 'Request failed (' + res.status + ')');
          err.status = res.status;
          err.code = data && data.error ? data.error.code : 'http_' + res.status;
          throw err;
        }
        return data;
      });
    });
  }

  function toast(message, type) {
    var host = $('#toast-host');
    var node = el('div', 'toast ' + (type || ''));
    node.appendChild(el('span', '', message));
    host.appendChild(node);
    setTimeout(function () {
      node.classList.add('leaving');
      setTimeout(function () { node.remove(); }, 220);
    }, 4200);
  }

  function openModal(build, options) {
    var opts = options || {};
    var overlay = el('div', 'overlay');
    var modal = el('div', 'modal');
    overlay.appendChild(modal);
    function close() {
      overlay.classList.add('closing');
      document.removeEventListener('keydown', onKey);
      setTimeout(function () { overlay.remove(); }, 150);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    build(modal, close);
    document.body.appendChild(overlay);
    var focusable = modal.querySelector('input, select, button');
    if (focusable) focusable.focus();
    return { close: close, modal: modal };
  }

  function confirmModal(opts) {
    return new Promise(function (resolve) {
      openModal(function (modal, close) {
        var head = el('div', 'modal-head');
        head.appendChild(el('h3', 'title-md', opts.title));
        var x = el('button', 'modal-close', '×');
        x.type = 'button';
        x.addEventListener('click', function () { close(); resolve(false); });
        head.appendChild(x);
        modal.appendChild(head);

        var body = el('div', 'modal-body');
        body.appendChild(el('p', 'modal-note', opts.message || ''));
        if (opts.danger) body.appendChild(el('p', 'modal-note danger-text', 'This action is logged in the audit trail.'));
        var row = el('div', 'row gap-8');
        var no = el('button', 'btn grow', 'Cancel');
        no.type = 'button';
        no.addEventListener('click', function () { close(); resolve(false); });
        var yes = el('button', 'btn grow ' + (opts.danger ? 'btn-danger' : 'btn-primary'), opts.submitLabel || 'Confirm');
        yes.type = 'button';
        yes.addEventListener('click', function () { close(); resolve(true); });
        row.appendChild(no);
        row.appendChild(yes);
        body.appendChild(row);
        modal.appendChild(body);
      });
    });
  }

  function formModal(opts) {
    return new Promise(function (resolve) {
      openModal(function (modal, close) {
        var head = el('div', 'modal-head');
        head.appendChild(el('h3', 'title-md', opts.title));
        var x = el('button', 'modal-close', '×');
        x.type = 'button';
        x.addEventListener('click', function () { close(); resolve(null); });
        head.appendChild(x);
        modal.appendChild(head);

        var body = el('div', 'modal-body');
        if (opts.message) body.appendChild(el('p', 'modal-note', opts.message));
        var form = el('form', 'stack gap-12');
        var inputs = {};
        (opts.fields || []).forEach(function (field) {
          var wrap = el('div', 'field');
          wrap.appendChild(el('label', 'label', field.label));
          var input = el(field.type === 'select' ? 'select' : 'input', 'input');
          if (field.type === 'select') {
            (field.options || []).forEach(function (option) {
              var node = el('option', '', option.label);
              node.value = option.value;
              input.appendChild(node);
            });
          } else {
            input.type = field.type || 'text';
            if (field.min !== undefined) input.min = field.min;
            if (field.max !== undefined) input.max = field.max;
            if (field.step !== undefined) input.step = field.step;
            input.placeholder = field.placeholder || '';
          }
          if (field.value !== undefined && field.value !== null) input.value = field.value;
          wrap.appendChild(input);
          inputs[field.id] = input;
          form.appendChild(wrap);
        });
        var row = el('div', 'row gap-8');
        var cancel = el('button', 'btn grow', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', function () { close(); resolve(null); });
        var submit = el('button', 'btn btn-primary grow', opts.submitLabel || 'Save');
        submit.type = 'submit';
        row.appendChild(cancel);
        row.appendChild(submit);
        form.appendChild(row);
        form.addEventListener('submit', function (event) {
          event.preventDefault();
          var values = {};
          Object.keys(inputs).forEach(function (key) { values[key] = inputs[key].value; });
          close();
          resolve(values);
        });
        body.appendChild(form);
        modal.appendChild(body);
      });
    });
  }

  function statusBadge(status) {
    var map = {
      waiting: ['Waiting', 'badge-info'],
      received: ['Code', 'badge-live'],
      completed: ['Completed', 'badge-neutral'],
      cancelled: ['Cancelled', 'badge-danger'],
      expired: ['Expired', 'badge-warn'],
      expired_pending: ['Expiring', 'badge-warn'],
      failed: ['Failed', 'badge-danger'],
      reserved: ['Reserved', 'badge-info'],
      pending: ['Pending', 'badge-warn'],
      approved: ['Approved', 'badge-live'],
      rejected: ['Rejected', 'badge-danger'],
      active: ['Active', 'badge-live'],
      blocked: ['Blocked', 'badge-danger'],
    };
    var entry = map[status] || [status, 'badge-neutral'];
    return el('span', 'badge ' + entry[1], entry[0]);
  }

  function emptyRow(cols, message) {
    var tr = el('tr');
    var td = el('td');
    td.colSpan = cols;
    td.appendChild(el('div', 'empty', message));
    tr.appendChild(td);
    return tr;
  }

  function renderPager(host, meta, onPage) {
    host.replaceChildren();
    if (!meta || meta.pages <= 1) return;
    host.appendChild(el('span', '', 'Page ' + meta.page + ' of ' + meta.pages + ' · ' + meta.total + ' rows'));
    var btns = el('div', 'pager-btns');
    var prev = el('button', 'btn btn-sm', 'Prev');
    prev.type = 'button';
    prev.disabled = meta.page <= 1;
    prev.addEventListener('click', function () { onPage(meta.page - 1); });
    var next = el('button', 'btn btn-sm', 'Next');
    next.type = 'button';
    next.disabled = meta.page >= meta.pages;
    next.addEventListener('click', function () { onPage(meta.page + 1); });
    btns.appendChild(prev);
    btns.appendChild(next);
    host.appendChild(btns);
  }

  // --- auth ---------------------------------------------------------------
  function showLogin() {
    state.admin = null;
    $('#login-screen').classList.remove('hidden');
    $('#admin-app').classList.add('hidden');
  }

  function showApp(admin) {
    state.admin = admin;
    $('#login-screen').classList.add('hidden');
    $('#admin-app').classList.remove('hidden');
    $('#admin-email').textContent = admin.email;
    var yearNode = $('#admin-footer-year');
    if (yearNode) yearNode.textContent = String(new Date().getFullYear());
    loadServicesForPickers();
    loadOverview();
  }

  function checkSession() {
    return api('/api/admin/me').then(function (data) {
      showApp(data.admin);
      return true;
    }).catch(function () {
      showLogin();
      return false;
    });
  }

  function login(email, password) {
    return api('/api/admin/login', { method: 'POST', body: { email: email, password: password } })
      .then(function (data) {
        showApp(data.admin);
        toast('Signed in.', 'success');
      });
  }

  function logout() {
    return api('/api/admin/logout', { method: 'POST', body: {} })
      .catch(function () {})
      .then(function () {
        showLogin();
        toast('Signed out.', 'success');
      });
  }

  // --- navigation ---------------------------------------------------------
  var SECTION_META = {
    overview: ['Overview', 'Business health at a glance'],
    orders: ['Orders', 'Every activation, cancellable and refundable'],
    users: ['Users', 'Accounts, balances and access control'],
    topups: ['Top-ups', 'Review and approve wallet funding'],
    pricing: ['Pricing', 'Markup, minimum price and per-service rules'],
    catalog: ['Live prices', 'Edit the selling price of any number instantly'],
    payments: ['Payments', 'Manual rails, receipts and the crypto gateway'],
    email: ['Email', 'Automatic notifications and delivery log'],
    settings: ['Settings', 'Storefront behaviour and limits'],
    audit: ['Audit log', 'Every privileged action'],
    sessions: ['Sessions', 'Active admin sessions'],
  };

  /* --- mobile drawer ------------------------------------------------------ */
  function setNav(open) {
    var body = document.body;
    var toggle = $('#nav-toggle');
    var backdrop = $('#nav-backdrop');
    body.classList.toggle('nav-open', Boolean(open));
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (backdrop) backdrop.hidden = !open;
  }

  function closeNav() {
    if (document.body.classList.contains('nav-open')) setNav(false);
  }

  function wireNav() {
    var toggle = $('#nav-toggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        setNav(!document.body.classList.contains('nav-open'));
      });
    }
    var backdrop = $('#nav-backdrop');
    if (backdrop) backdrop.addEventListener('click', closeNav);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeNav();
    });
    // a wider screen must never keep the phone drawer state
    window.addEventListener('resize', function () {
      if (window.innerWidth > 860) closeNav();
    });
  }

  function showSection(name) {
    state.section = name;
    closeNav();
    $$('.section').forEach(function (section) {
      section.classList.toggle('hidden', section.id !== 'sec-' + name);
    });
    $$('.side-link').forEach(function (link) {
      link.classList.toggle('active', link.dataset.section === name);
    });
    if (location.hash !== '#' + name) {
      history.replaceState(null, '', '#' + name);
    }
    var meta = SECTION_META[name] || ['', ''];
    $('#section-title').textContent = meta[0];
    $('#section-sub').textContent = meta[1];
    if (name === 'overview') loadOverview();
    if (name === 'orders') loadOrders();
    if (name === 'users') loadUsers();
    if (name === 'topups') loadTopups();
    if (name === 'pricing') loadPricing();
    if (name === 'catalog') loadCatalog();
    if (name === 'payments') loadPayments();
    if (name === 'email') loadEmail();
    if (name === 'settings') loadSettings();
    if (name === 'audit') loadAudit();
    if (name === 'sessions') loadSessions();
  }

  // --- overview -----------------------------------------------------------
  function loadOverview() {
    return api('/api/admin/overview').then(function (data) {
      state.overview = data;
      if (data.settings && Number(data.settings.pkrRate) > 0) {
        state.pkrRate = Number(data.settings.pkrRate);
      }
      renderKpis(data);
      renderChart(data.stats.series);
      renderSystem(data);
      renderTopTables(data.stats);
      renderRecentOrders(data.recentOrders);
      renderBadges(data);
      renderSettingsForm(data.settings);
    }).catch(function (error) {
      toast(error.message, 'error');
    });
  }

  function renderBadges(data) {
    var provider = $('#provider-badge');
    provider.textContent = data.provider.mode === 'live' ? 'Live provider' : 'Demo provider';
    provider.className = 'badge ' + (data.provider.mode === 'live' ? 'badge-live' : 'badge-warn');
    var catalog = $('#catalog-badge');
    catalog.textContent = (data.catalog.stats.services || 0) + ' services · ' + (data.catalog.stats.countries || 0) + ' countries';
    if (data.stats.pendingTopups) {
      var badge = $('#count-topups');
      badge.textContent = data.stats.pendingTopups;
      badge.classList.remove('hidden');
    } else {
      $('#count-topups').classList.add('hidden');
    }
  }

  function renderKpis(data) {
    var s = data.stats;
    var grid = $('#kpi-grid');
    grid.replaceChildren();
    var cards = [
      ['Revenue (all time)', money(s.revenue), s.orders + ' orders · ' + money(s.revenueToday) + ' today'],
      ['Profit', money(s.profit), 'margin ' + pct(s.marginPercent)],
      ['Orders today', String(s.ordersToday), s.active + ' active now'],
      ['Refunded', money(s.refundedAmount), s.cancelled + ' cancelled · ' + s.failed + ' failed'],
      ['Users', String(s.users), s.usersToday + ' joined today'],
      ['Wallet liability', money(s.walletLiability), data.stats.pendingTopups + ' top-ups pending'],
    ];
    cards.forEach(function (card) {
      var node = el('div', 'kpi');
      node.appendChild(el('span', 'kpi-label', card[0]));
      node.appendChild(el('span', 'kpi-value', card[1]));
      node.appendChild(el('span', 'kpi-foot', card[2]));
      grid.appendChild(node);
    });
    $('#margin-badge').textContent = 'Margin ' + pct(s.marginPercent);
    $('#chart-sub').textContent = money(s.revenue7d) + ' in the last 7 days · ' + money(s.revenue30d) + ' in 30 days';
  }

  function renderChart(series) {
    var svg = $('#revenue-chart');
    var NS = 'http://www.w3.org/2000/svg';
    svg.replaceChildren();
    if (!series || !series.length) return;
    var width = 640;
    var height = 180;
    var pad = 8;
    var values = series.map(function (point) { return point.revenue; });
    var max = Math.max.apply(null, values.concat([1]));
    var stepX = (width - pad * 2) / Math.max(1, series.length - 1);

    var defs = document.createElementNS(NS, 'defs');
    var gradient = document.createElementNS(NS, 'linearGradient');
    gradient.setAttribute('id', 'areaGrad');
    gradient.setAttribute('x1', '0'); gradient.setAttribute('y1', '0');
    gradient.setAttribute('x2', '0'); gradient.setAttribute('y2', '1');
    var stop1 = document.createElementNS(NS, 'stop');
    stop1.setAttribute('offset', '0'); stop1.setAttribute('stop-color', '#5b4bf5'); stop1.setAttribute('stop-opacity', '0.3');
    var stop2 = document.createElementNS(NS, 'stop');
    stop2.setAttribute('offset', '1'); stop2.setAttribute('stop-color', '#5b4bf5'); stop2.setAttribute('stop-opacity', '0');
    gradient.appendChild(stop1); gradient.appendChild(stop2);
    defs.appendChild(gradient);
    svg.appendChild(defs);

    var points = series.map(function (point, index) {
      var x = pad + index * stepX;
      var y = height - pad - (point.revenue / max) * (height - pad * 2 - 18);
      return { x: x, y: y, point: point };
    });

    var areaPath = 'M' + points[0].x + ',' + (height - pad) + ' ' +
      points.map(function (p) { return 'L' + p.x + ',' + p.y; }).join(' ') +
      ' L' + points[points.length - 1].x + ',' + (height - pad) + ' Z';
    var area = document.createElementNS(NS, 'path');
    area.setAttribute('d', areaPath);
    area.setAttribute('fill', 'url(#areaGrad)');
    svg.appendChild(area);

    var line = document.createElementNS(NS, 'polyline');
    line.setAttribute('points', points.map(function (p) { return p.x + ',' + p.y; }).join(' '));
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#5b4bf5');
    line.setAttribute('stroke-width', '2');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);

    points.forEach(function (p, index) {
      if (index % 2 !== 0 && index !== points.length - 1) return;
      var dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', p.x);
      dot.setAttribute('cy', p.y);
      dot.setAttribute('r', '2.6');
      dot.setAttribute('fill', '#0f9b9b');
      svg.appendChild(dot);
      if (index === points.length - 1 || index === 0) {
        var label = document.createElementNS(NS, 'text');
        label.setAttribute('x', Math.min(width - 40, Math.max(10, p.x)));
        label.setAttribute('y', Math.max(12, p.y - 7));
        label.setAttribute('fill', '#667085');
        label.setAttribute('font-size', '10');
        label.setAttribute('font-family', 'ui-monospace, monospace');
        label.textContent = money(p.point.revenue);
        svg.appendChild(label);
      }
    });
  }

  function renderSystem(data) {
    var host = $('#system-list');
    host.replaceChildren();
    var catalog = data.catalog;
    var rows = [
      ['Provider mode', data.provider.mode.toUpperCase()],
      ['Provider balance', data.provider.balance == null ? 'unavailable' : money(data.provider.balance)],
      ['Offers cached', String(catalog.stats.offers || 0)],
      ['Catalog age', catalog.ageSeconds == null ? '—' : catalog.ageSeconds + ' s'],
      ['Cache TTL', catalog.ttlSeconds + ' s'],
      ['Store currency', data.settings.currency],
      ['Order lifetime', data.settings.orderTtlMinutes + ' min'],
      ['Max active / user', String(data.settings.maxActiveOrders)],
      ['Registration', data.settings.registrationOpen ? 'open' : 'closed'],
      ['Maintenance', data.settings.maintenance ? 'ON' : 'off'],
    ];
    rows.forEach(function (row) {
      var line = el('div', 'system-row');
      line.appendChild(el('span', '', row[0]));
      line.appendChild(el('span', '', row[1]));
      host.appendChild(line);
    });
    $('#sys-uptime').textContent = 'up ' + Math.round(data.version.uptime / 60) + ' min';
    if (catalog.lastError) {
      host.appendChild(el('p', 'tiny muted', 'Last sync error: ' + catalog.lastError.message));
    }
  }

  function renderTopTables(stats) {
    var services = $('#top-services');
    services.replaceChildren();
    if (!stats.topServices.length) services.appendChild(emptyRow(3, 'No orders yet.'));
    stats.topServices.forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', 'cell-strong', row.name || row.service));
      tr.appendChild(el('td', 'right mono', String(row.orders)));
      tr.appendChild(el('td', 'right mono', money(row.revenue)));
      services.appendChild(tr);
    });
    var countries = $('#top-countries');
    countries.replaceChildren();
    if (!stats.topCountries.length) countries.appendChild(emptyRow(3, 'No orders yet.'));
    stats.topCountries.forEach(function (row) {
      var tr = el('tr');
      tr.appendChild(el('td', 'cell-strong', row.country));
      tr.appendChild(el('td', 'right mono', String(row.orders)));
      tr.appendChild(el('td', 'right mono', money(row.revenue)));
      countries.appendChild(tr);
    });
  }

  function renderRecentOrders(orders) {
    var host = $('#recent-orders');
    host.replaceChildren();
    if (!orders || !orders.length) {
      host.appendChild(emptyRow(7, 'No orders yet.'));
      return;
    }
    orders.forEach(function (order) {
      var tr = el('tr');
      tr.appendChild(el('td', 'cell-mono', '#' + order.number));
      tr.appendChild(el('td', 'cell-muted ellipsis', order.userEmail));
      tr.appendChild(el('td', 'cell-muted', order.serviceName + ' · ' + order.country));
      tr.appendChild(el('td', 'cell-mono', order.phone || '—'));
      tr.appendChild(el('td', 'cell-mono', order.code || '—'));
      tr.appendChild(el('td', 'right cell-mono', money(order.price)));
      var status = el('td');
      status.appendChild(statusBadge(order.status));
      tr.appendChild(status);
      host.appendChild(tr);
    });
  }

  // --- orders -------------------------------------------------------------
  function loadOrders() {
    var query = '/api/admin/orders?status=' + encodeURIComponent(state.orders.status) +
      '&q=' + encodeURIComponent(state.orders.q) + '&page=' + state.orders.page + '&limit=25';
    return api(query).then(function (data) {
      var host = $('#orders-table');
      host.replaceChildren();
      if (!data.items.length) host.appendChild(emptyRow(11, 'No orders match this filter.'));
      data.items.forEach(function (order) {
        var tr = el('tr');
        tr.appendChild(el('td', 'cell-mono', '#' + order.number));
        tr.appendChild(el('td', 'cell-muted ellipsis', order.userEmail));
        tr.appendChild(el('td', 'cell-muted', order.serviceName + ' · ' + order.country));
        tr.appendChild(el('td', 'cell-mono', order.phone || '—'));
        tr.appendChild(el('td', 'cell-mono', order.code || '—'));
        tr.appendChild(el('td', 'right cell-mono', money(order.price)));
        tr.appendChild(el('td', 'right cell-mono cell-muted', money(order.costUsd)));
        var marginCell = el('td', 'right cell-mono ' + (order.marginUsd >= 0 ? 'margin-pos' : 'margin-neg'), money(order.marginUsd));
        tr.appendChild(marginCell);
        var status = el('td');
        status.appendChild(statusBadge(order.status));
        tr.appendChild(status);
        tr.appendChild(el('td', 'cell-muted', new Date(order.createdAt).toLocaleString()));

        var actions = el('td');
        var wrap = el('div', 'row-actions');
        if (order.canCancel) {
          var cancel = el('button', 'btn btn-sm btn-danger', 'Cancel');
          cancel.type = 'button';
          cancel.addEventListener('click', function () {
            confirmModal({
              title: 'Cancel order #' + order.number,
              message: 'The activation is cancelled at the provider and the customer wallet is refunded ' + money(order.price) + '.',
              submitLabel: 'Cancel & refund',
              danger: true,
            }).then(function (ok) {
              if (!ok) return;
              api('/api/admin/orders/' + order.id + '/cancel', { method: 'POST', body: {} })
                .then(function () { toast('Order cancelled.', 'success'); loadOrders(); loadOverview(); })
                .catch(function (error) { toast(error.message, 'error'); });
            });
          });
          wrap.appendChild(cancel);
        }
        if (order.canRetry) {
          var retry = el('button', 'btn btn-sm', 'Retry');
          retry.type = 'button';
          retry.addEventListener('click', function () {
            api('/api/admin/orders/' + order.id + '/retry', { method: 'POST', body: {} })
              .then(function () { toast('SMS requested again.', 'success'); loadOrders(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
          wrap.appendChild(retry);
        }
        if (order.canComplete) {
          var done = el('button', 'btn btn-sm btn-success', 'Finish');
          done.type = 'button';
          done.addEventListener('click', function () {
            api('/api/admin/orders/' + order.id + '/complete', { method: 'POST', body: {} })
              .then(function () { toast('Order completed.', 'success'); loadOrders(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
          wrap.appendChild(done);
        }
        if (!order.refunded && order.status !== 'failed') {
          var refund = el('button', 'btn btn-sm btn-ghost', 'Refund');
          refund.type = 'button';
          refund.addEventListener('click', function () {
            confirmModal({
              title: 'Refund order #' + order.number,
              message: 'Credit ' + money(order.price) + ' back to ' + order.userEmail + ' without cancelling the activation.',
              submitLabel: 'Refund',
              danger: true,
            }).then(function (ok) {
              if (!ok) return;
              api('/api/admin/orders/' + order.id + '/refund', { method: 'POST', body: {} })
                .then(function () { toast('Refunded.', 'success'); loadOrders(); loadOverview(); })
                .catch(function (error) { toast(error.message, 'error'); });
            });
          });
          wrap.appendChild(refund);
        }
        if (!wrap.childElementCount) wrap.appendChild(el('span', 'cell-muted', '—'));
        actions.appendChild(wrap);
        tr.appendChild(actions);
        host.appendChild(tr);
      });
      renderPager($('#orders-pager'), data.meta, function (page) {
        state.orders.page = page;
        loadOrders();
      });
      var counts = data.counts || {};
      var badge = $('#count-orders');
      var active = (counts.waiting || 0) + (counts.received || 0);
      if (active) {
        badge.textContent = active;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  // --- users --------------------------------------------------------------
  function loadUsers() {
    var query = '/api/admin/users?q=' + encodeURIComponent(state.users.q) + '&page=' + state.users.page + '&limit=25';
    return api(query).then(function (data) {
      var host = $('#users-table');
      host.replaceChildren();
      if (!data.items.length) host.appendChild(emptyRow(7, 'No users found.'));
      data.items.forEach(function (user) {
        var tr = el('tr');
        var emailCell = el('td');
        emailCell.appendChild(el('div', 'cell-strong', user.email));
        emailCell.appendChild(el('div', 'tiny muted', user.id));
        tr.appendChild(emailCell);
        tr.appendChild(el('td', 'right cell-mono', money(user.balanceCents / 100)));
        tr.appendChild(el('td', 'right mono', String(user.orderCount)));
        tr.appendChild(el('td', 'right cell-mono', money(user.spent)));
        var status = el('td');
        status.appendChild(statusBadge(user.status));
        tr.appendChild(status);
        tr.appendChild(el('td', 'cell-muted', new Date(user.createdAt).toLocaleDateString()));

        var actions = el('td');
        var wrap = el('div', 'row-actions');
        var credit = el('button', 'btn btn-sm', 'Balance');
        credit.type = 'button';
        credit.addEventListener('click', function () {
          formModal({
            title: 'Adjust balance',
            message: user.email + ' · current balance ' + money(user.balanceCents / 100),
            fields: [
              {
                id: 'action', label: 'Action', type: 'select', value: 'credit',
                options: [{ value: 'credit', label: 'Credit (add funds)' }, { value: 'debit', label: 'Debit (remove funds)' }],
              },
              { id: 'amountPkr', label: 'Amount (PKR)', type: 'number', min: 1, max: 1500000, step: 10, placeholder: '1000' },
              { id: 'note', label: 'Note (visible to the user)', type: 'text', placeholder: 'Manual adjustment' },
            ],
            submitLabel: 'Apply',
          }).then(function (values) {
            if (!values) return;
            api('/api/admin/users/' + user.id + '/balance', { method: 'POST', body: values })
              .then(function () { toast('Balance updated.', 'success'); loadUsers(); loadOverview(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
        });
        wrap.appendChild(credit);

        var toggle = el('button', 'btn btn-sm ' + (user.status === 'active' ? 'btn-danger' : 'btn-success'), user.status === 'active' ? 'Block' : 'Unblock');
        toggle.type = 'button';
        toggle.addEventListener('click', function () {
          var next = user.status === 'active' ? 'blocked' : 'active';
          confirmModal({
            title: (next === 'blocked' ? 'Block ' : 'Unblock ') + user.email,
            message: next === 'blocked'
              ? 'All sessions are destroyed and the customer cannot sign in or buy.'
              : 'The customer regains access immediately.',
            submitLabel: next === 'blocked' ? 'Block user' : 'Unblock',
            danger: next === 'blocked',
          }).then(function (ok) {
            if (!ok) return;
            api('/api/admin/users/' + user.id + '/status', { method: 'POST', body: { status: next } })
              .then(function () { toast('User ' + next + '.', 'success'); loadUsers(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
        });
        wrap.appendChild(toggle);
        actions.appendChild(wrap);
        tr.appendChild(actions);
        host.appendChild(tr);
      });
      renderPager($('#users-pager'), data.meta, function (page) {
        state.users.page = page;
        loadUsers();
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  // --- top-ups ------------------------------------------------------------
  function loadTopups() {
    var query = '/api/admin/topups?status=' + encodeURIComponent(state.topups.status) + '&page=' + state.topups.page;
    return api(query).then(function (data) {
      var host = $('#topups-table');
      host.replaceChildren();
      if (!data.items.length) host.appendChild(emptyRow(8, 'No top-up requests.'));
      data.items.forEach(function (row) {
        var tr = el('tr');
        tr.appendChild(el('td', 'cell-mono', row.id.slice(0, 12)));
        tr.appendChild(el('td', 'cell-muted ellipsis', row.userEmail));
        tr.appendChild(el('td', 'right cell-mono cell-strong', money(row.amount)));

        var methodCell = el('td');
        methodCell.appendChild(el('div', 'cell-strong', row.methodName || row.method));
        var sender = [row.senderName, row.senderAccount].filter(Boolean).join(' · ');
        if (sender) methodCell.appendChild(el('div', 'tiny cell-muted ellipsis', sender));
        if (row.provider) {
          methodCell.appendChild(el('div', 'tiny cell-muted', row.provider + (row.providerState ? ' · ' + row.providerState : '')));
        }
        tr.appendChild(methodCell);

        var refCell = el('td', 'cell-muted ellipsis');
        refCell.textContent = row.reference || row.note || '—';
        if (row.hasProof) {
          var proofLink = el('button', 'link-btn tiny', 'View receipt');
          proofLink.type = 'button';
          proofLink.addEventListener('click', function () { openProof(row.id); });
          refCell.appendChild(proofLink);
        }
        tr.appendChild(refCell);

        var status = el('td');
        status.appendChild(statusBadge(row.status));
        tr.appendChild(status);
        tr.appendChild(el('td', 'cell-muted', new Date(row.createdAt).toLocaleString()));
        var actions = el('td');
        var wrap = el('div', 'row-actions');
        if (row.status === 'pending') {
          var approve = el('button', 'btn btn-sm btn-success', 'Approve');
          approve.type = 'button';
          approve.addEventListener('click', function () { decideTopup(row, 'approve'); });
          var reject = el('button', 'btn btn-sm btn-danger', 'Reject');
          reject.type = 'button';
          reject.addEventListener('click', function () { decideTopup(row, 'reject'); });
          wrap.appendChild(approve);
          wrap.appendChild(reject);
        } else {
          wrap.appendChild(el('span', 'cell-muted', '—'));
        }
        actions.appendChild(wrap);
        tr.appendChild(actions);
        host.appendChild(tr);
      });
      renderPager($('#topups-pager'), data.meta, function (page) {
        state.topups.page = page;
        loadTopups();
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function openProof(id) {
    confirmModal({
      title: 'Payment receipt',
      message: 'The receipt opens in a new tab. Approve the request once the payment matches.',
      submitLabel: 'Open receipt',
    }).then(function (ok) {
      if (ok) window.open('/api/admin/topups/' + encodeURIComponent(id) + '/proof', '_blank', 'noopener');
    });
  }

  function decideTopup(row, decision) {
    confirmModal({
      title: (decision === 'approve' ? 'Approve ' : 'Reject ') + money(row.amount),
      message: 'Request from ' + row.userEmail + (decision === 'approve' ? ' — funds will be credited immediately.' : ' — nothing is credited.'),
      submitLabel: decision === 'approve' ? 'Approve & credit' : 'Reject',
      danger: decision === 'reject',
    }).then(function (ok) {
      if (!ok) return;
      api('/api/admin/topups/' + row.id + '/decision', { method: 'POST', body: { decision: decision } })
        .then(function () {
          toast('Top-up ' + (decision === 'approve' ? 'approved.' : 'rejected.'), 'success');
          loadTopups();
          loadOverview();
        })
        .catch(function (error) { toast(error.message, 'error'); });
    });
  }

  // --- pricing ------------------------------------------------------------
  function loadServicesForPickers() {
    return api('/api/services').then(function (data) {
      state.services = data.services || [];
      var select = $('#override-service');
      select.replaceChildren();
      state.services.forEach(function (service) {
        var option = el('option', '', service.name + ' (' + service.code + ')');
        option.value = service.code;
        select.appendChild(option);
      });
    }).catch(function () {});
  }

  function loadPricing() {
    return api('/api/admin/pricing').then(function (data) {
      $('#input-markup').value = data.markupPercent;
      $('#input-minprice').value = data.minPrice;
      if ($('#input-pricing-mode')) $('#input-pricing-mode').value = data.pricingMode || 'fixed_profit';
      if ($('#input-profit-pkr')) $('#input-profit-pkr').value = data.profitPkr != null ? data.profitPkr : 150;
      if ($('#input-pkr-rate')) $('#input-pkr-rate').value = data.pkrRate || 280;
      var host = $('#overrides-table');
      host.replaceChildren();
      $('#override-count').textContent = String(data.overrides.length);
      if (!data.overrides.length) host.appendChild(emptyRow(4, 'No per-service overrides. Global markup applies.'));
      data.overrides.forEach(function (row) {
        var tr = el('tr');
        tr.appendChild(el('td', 'cell-strong', row.name + ' (' + row.code + ')'));
        tr.appendChild(el('td', 'right mono', row.markupPercent == null ? 'global' : row.markupPercent + '%'));
        tr.appendChild(el('td', '', row.enabled ? 'yes' : 'disabled'));
        var actions = el('td');
        var wrap = el('div', 'row-actions');
        var edit = el('button', 'btn btn-sm', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', function () {
          formModal({
            title: 'Override for ' + row.name,
            fields: [
              { id: 'markupPercent', label: 'Markup % (blank = use global)', type: 'number', min: 0, max: 500, step: 0.5, value: row.markupPercent == null ? '' : row.markupPercent },
              { id: 'enabled', label: 'Service enabled', type: 'select', value: row.enabled ? 'true' : 'false', options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No — hide from storefront' }] },
            ],
            submitLabel: 'Save',
          }).then(function (values) {
            if (!values) return;
            api('/api/admin/pricing/service', {
              method: 'POST',
              body: { code: row.code, markupPercent: values.markupPercent, enabled: values.enabled === 'true' },
            }).then(function () { toast('Override saved.', 'success'); loadPricing(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
        });
        var remove = el('button', 'btn btn-sm btn-danger', 'Remove');
        remove.type = 'button';
        remove.addEventListener('click', function () {
          api('/api/admin/pricing/service/' + encodeURIComponent(row.code), { method: 'DELETE', body: {} })
            .then(function () { toast('Override removed.', 'success'); loadPricing(); })
            .catch(function (error) { toast(error.message, 'error'); });
        });
        wrap.appendChild(edit);
        wrap.appendChild(remove);
        actions.appendChild(wrap);
        tr.appendChild(actions);
        host.appendChild(tr);
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  // --- catalog ------------------------------------------------------------
  function loadCatalog() {
    var query = '/api/admin/catalog?q=' + encodeURIComponent(state.catalog.q);
    return api(query).then(function (data) {
      var summary = data.summary;
      $('#catalog-summary').textContent = (summary.stats.offers || 0) + ' offers · synced ' + (summary.ageSeconds == null ? 'never' : summary.ageSeconds + 's ago') + ' · ' + summary.source;
      var host = $('#catalog-table');
      host.replaceChildren();
      if (!data.rows.length) host.appendChild(emptyRow(6, 'No offers cached. Run a sync.'));
      data.rows.slice(0, 200).forEach(function (row) {
        var tr = el('tr');
        tr.appendChild(el('td', 'cell-strong', row.service));
        tr.appendChild(el('td', 'cell-muted', row.country));
        tr.appendChild(el('td', 'right cell-mono cell-muted', money(row.cost)));

        // live price cell - editable in place
        var priceCell = el('td', 'right');
        var priceWrap = el('div', 'price-edit');
        var input = el('input', 'input price-input');
        input.type = 'number';
        input.step = '0.01';
        input.min = '0.01';
        input.value = Number(row.price).toFixed(2);
        input.title = 'Selling price for ' + row.service + ' / ' + row.country;
        var saveBtn = el('button', 'btn btn-sm', 'Save');
        saveBtn.type = 'button';
        var resetBtn = el('button', 'btn btn-sm btn-ghost', row.override != null ? 'Auto' : 'Auto');
        resetBtn.type = 'button';
        resetBtn.disabled = row.override == null;
        resetBtn.title = 'Return to the automatic markup price';
        if (row.override != null) priceWrap.classList.add('is-manual');

        saveBtn.addEventListener('click', function () {
          var value = Number(input.value);
          if (!(value > 0)) { toast('Enter a price above zero.', 'error'); return; }
          saveBtn.disabled = true;
          api('/api/admin/catalog/price', {
            method: 'PATCH',
            body: { service: row.service, countryId: row.countryId, price: value },
          }).then(function () {
            toast('Price updated for ' + row.service + ' / ' + row.country + '.', 'success');
            loadCatalog();
          }).catch(function (error) {
            toast(error.message, 'error');
            saveBtn.disabled = false;
          });
        });

        resetBtn.addEventListener('click', function () {
          resetBtn.disabled = true;
          api('/api/admin/catalog/price', {
            method: 'PATCH',
            body: { service: row.service, countryId: row.countryId, price: null },
          }).then(function () {
            toast('Back to automatic pricing.', 'success');
            loadCatalog();
          }).catch(function (error) {
            toast(error.message, 'error');
            resetBtn.disabled = false;
          });
        });

        priceWrap.appendChild(input);
        priceWrap.appendChild(saveBtn);
        priceWrap.appendChild(resetBtn);
        priceCell.appendChild(priceWrap);
        tr.appendChild(priceCell);

        tr.appendChild(el('td', 'right cell-mono ' + (row.margin >= 0 ? 'margin-pos' : 'margin-neg'), money(row.margin) + ' · ' + row.marginPercent + '%'));
        tr.appendChild(el('td', 'right mono', row.stock.toLocaleString()));
        host.appendChild(tr);
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  // --- payments -----------------------------------------------------------
  function loadPayments() {
    return api('/api/admin/settings').then(function (data) {
      var settings = data.settings || {};
      var payment = settings.payment || { enabled: true, methods: [] };
      state.paymentMethods = (payment.methods || []).map(function (m) { return Object.assign({}, m); });
      $('#pay-enabled').checked = payment.enabled !== false;
      renderPaymentRows();

      var crypto = settings.crypto || { configured: false, provider: 'none' };
      $('#crypto-state').textContent = crypto.configured ? 'Connected' : 'Not connected';
      $('#crypto-state').className = 'badge ' + (crypto.configured ? 'badge-live' : 'badge-warn');
      var list = $('#crypto-system');
      list.replaceChildren();
      [
        ['Provider', crypto.provider || 'none'],
        ['Auto credit', crypto.configured ? 'enabled' : 'waiting for API keys'],
        ['Webhook path', '/api/webhooks/crypto/' + (crypto.provider || 'provider')],
        ['Limits', crypto.configured ? money(crypto.minTopup) + ' – ' + money(crypto.maxTopup) : '—'],
      ].forEach(function (pair) {
        var row = el('div', 'system-row');
        row.appendChild(el('span', '', pair[0]));
        row.appendChild(el('span', '', String(pair[1])));
        list.appendChild(row);
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function renderPaymentRows() {
    var host = $('#payment-table');
    if (!host) return;
    host.replaceChildren();
    if (!state.paymentMethods.length) host.appendChild(emptyRow(6, 'No methods yet.'));
    state.paymentMethods.forEach(function (method, index) {
      var tr = el('tr');
      tr.appendChild(el('td', 'cell-mono', method.code || ''));

      var nameCell = el('td');
      var nameInput = el('input', 'input');
      nameInput.value = method.name || '';
      nameInput.placeholder = 'Label';
      nameInput.addEventListener('input', function () { state.paymentMethods[index].name = nameInput.value; });
      nameCell.appendChild(nameInput);
      tr.appendChild(nameCell);

      var accountCell = el('td');
      var accountInput = el('input', 'input');
      accountInput.value = method.account || '';
      accountInput.placeholder = 'Account number / wallet address';
      accountInput.addEventListener('input', function () { state.paymentMethods[index].account = accountInput.value; });
      accountCell.appendChild(accountInput);
      tr.appendChild(accountCell);

      var infoCell = el('td');
      var infoInput = el('input', 'input');
      infoInput.value = method.instructions || '';
      infoInput.placeholder = 'What the customer should do';
      infoInput.addEventListener('input', function () { state.paymentMethods[index].instructions = infoInput.value; });
      infoCell.appendChild(infoInput);
      tr.appendChild(infoCell);

      var onCell = el('td');
      var toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = method.enabled !== false;
      toggle.addEventListener('change', function () { state.paymentMethods[index].enabled = toggle.checked; });
      onCell.appendChild(toggle);
      tr.appendChild(onCell);

      var actions = el('td');
      var wrap = el('div', 'row-actions');
      var remove = el('button', 'btn btn-sm btn-danger', 'Remove');
      remove.type = 'button';
      remove.addEventListener('click', function () {
        state.paymentMethods.splice(index, 1);
        renderPaymentRows();
      });
      wrap.appendChild(remove);
      actions.appendChild(wrap);
      tr.appendChild(actions);

      host.appendChild(tr);
    });
  }

  function savePayments() {
    var button = $('#btn-save-payments');
    button.disabled = true;
    api('/api/admin/settings', {
      method: 'PATCH',
      body: {
        payment: {
          enabled: $('#pay-enabled').checked,
          methods: state.paymentMethods.filter(function (m) { return m.code; }),
        },
      },
    }).then(function () {
      toast('Payment methods saved.', 'success');
      loadPayments();
    }).catch(function (error) { toast(error.message, 'error'); })
      .finally(function () { button.disabled = false; });
  }

  // --- email --------------------------------------------------------------
  var MAIL_EVENTS = [
    ['welcome', 'New account created'],
    ['login', 'New sign-in alert'],
    ['order_created', 'Number reserved'],
    ['code_received', 'SMS code received'],
    ['order_cancelled', 'Order cancelled / refunded'],
    ['topup_requested', 'Top-up request received'],
    ['topup_approved', 'Wallet credited'],
    ['topup_rejected', 'Top-up declined'],
    ['payment_received', 'Crypto payment confirmed'],
  ];

  function loadEmail() {
    return Promise.all([api('/api/admin/mail'), api('/api/admin/settings')]).then(function (results) {
      var mail = results[0];
      var settings = (results[1] && results[1].settings) || {};
      var emailSettings = settings.email || { enabled: true, events: {} };

      $('#mail-state').textContent = mail.enabled ? 'Sending' : 'Off';
      $('#mail-state').className = 'badge ' + (mail.enabled ? 'badge-live' : 'badge-warn');
      $('#mail-enabled').checked = emailSettings.enabled !== false;
      if ($('#mail-from')) $('#mail-from').value = emailSettings.fromEmail || (mail.sender && mail.sender.fromEmail) || '';
      if ($('#mail-reply')) $('#mail-reply').value = emailSettings.replyTo || (mail.sender && mail.sender.replyTo) || '';
      if ($('#mail-from-hint')) {
        var fromAddr = String(emailSettings.fromEmail || (mail.sender && mail.sender.fromEmail) || '');
        var siteDomain = String(mail.siteDomain || '');
        var offDomain = fromAddr && siteDomain && fromAddr.split('@')[1].toLowerCase() !== siteDomain.toLowerCase();
        $('#mail-from-hint').textContent = offDomain
          ? 'This address is not on ' + siteDomain + ' — Gmail and Outlook usually send it to spam. Switch to no-reply@' + siteDomain + ' after verifying the domain in Brevo.'
          : 'Use an address on your own domain so recipients see a real sender.';
        $('#mail-from-hint').className = 'tiny ' + (offDomain ? 'danger-text' : 'muted');
      }

      var list = $('#mail-system');
      list.replaceChildren();
      [
        ['Relay', mail.host ? mail.host + ':' + mail.port : 'not configured'],
        ['Sign-in', mail.user || '—'],
        ['From address', mail.from || '—'],
        ['Sent / failed', (mail.stats ? mail.stats.sent : 0) + ' / ' + (mail.stats ? mail.stats.failed : 0)],
        ['Last error', (mail.stats && mail.stats.lastError) || 'none'],
      ].forEach(function (pair) {
        var row = el('div', 'system-row');
        row.appendChild(el('span', '', pair[0]));
        row.appendChild(el('span', 'ellipsis', String(pair[1])));
        list.appendChild(row);
      });

      var eventsHost = $('#mail-events');
      eventsHost.replaceChildren();
      MAIL_EVENTS.forEach(function (pair) {
        var key = pair[0];
        var enabled = (emailSettings.events || {})[key] !== false;
        var label = document.createElement('label');
        label.className = 'switch';
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = enabled;
        input.dataset.event = key;
        var text = document.createElement('span');
        text.textContent = pair[1];
        input.addEventListener('change', saveMailToggles);
        label.appendChild(input);
        label.appendChild(text);
        eventsHost.appendChild(label);
      });

      var recent = $('#mail-recent');
      recent.replaceChildren();
      if (!mail.recent || !mail.recent.length) {
        recent.appendChild(emptyRow(4, 'No attempts yet.'));
      } else {
        mail.recent.forEach(function (item) {
          var tr = el('tr');
          tr.appendChild(el('td', 'cell-muted', new Date(item.at).toLocaleTimeString()));
          tr.appendChild(el('td', 'cell-muted ellipsis', item.to));
          tr.appendChild(el('td', 'cell-muted', item.event));
          var result = el('td');
          result.appendChild(el('span', 'badge ' + (item.status === 'sent' ? 'badge-live' : item.status === 'failed' ? 'badge-danger' : 'badge-neutral'), item.status));
          tr.appendChild(result);
          recent.appendChild(tr);
        });
      }
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function saveMailToggles() {
    var events = {};
    $$('#mail-events input[data-event]').forEach(function (input) {
      events[input.dataset.event] = input.checked;
    });
    api('/api/admin/settings', {
      method: 'PATCH',
      body: { email: { enabled: $('#mail-enabled').checked, events: events } },
    }).then(function () { toast('Email settings saved.', 'success'); loadEmail(); })
      .catch(function (error) { toast(error.message, 'error'); });
  }

  function showMailResult(ok, lines) {
    var box = $('#mail-result');
    if (!box) return;
    box.classList.remove('hidden');
    box.className = 'mail-result ' + (ok ? 'ok' : 'bad');
    box.replaceChildren();
    lines.forEach(function (line) { box.appendChild(el('div', 'mail-result-line', line)); });
  }

  function sendTestMail() {
    var button = $('#btn-mail-test');
    button.disabled = true;
    button.textContent = 'Sending…';
    api('/api/admin/mail/test', { method: 'POST', body: { to: $('#mail-test-to').value.trim() } })
      .then(function (data) {
        if (data.ok) {
          showMailResult(true, [
            'SMTP accepted the message for ' + data.to,
            'From: ' + (data.from || '—') + ' · login: ' + (data.auth || '—'),
            'If it is not in the inbox within a minute, check the spam folder — that means the DNS records below are still missing.',
          ]);
          toast('Test email sent to ' + data.to + '.', 'success');
        } else {
          showMailResult(false, [
            'The relay rejected the message.',
            data.error || 'Unknown SMTP error',
            data.authError ? 'Sign-in check: ' + data.authError : 'Sign-in check passed (' + (data.auth || 'n/a') + ')',
          ]);
          toast('Test failed: ' + (data.error || 'SMTP error'), 'error');
        }
        loadEmail();
      })
      .catch(function (error) {
        showMailResult(false, ['Request failed: ' + error.message]);
        toast(error.message, 'error');
      })
      .finally(function () { button.disabled = false; button.textContent = 'Send test email'; });
  }

  function saveMailSender() {
    var button = $('#btn-mail-sender');
    if (button) button.disabled = true;
    api('/api/admin/settings', {
      method: 'PATCH',
      body: {
        email: {
          fromEmail: $('#mail-from').value.trim(),
          replyTo: $('#mail-reply').value.trim(),
        },
      },
    })
      .then(function () {
        toast('Sender saved. Send a test to confirm.', 'success');
        loadEmail();
      })
      .catch(function (error) { toast(error.message, 'error'); })
      .finally(function () { if (button) button.disabled = false; });
  }

  // --- settings -----------------------------------------------------------
  function renderSettingsForm(settings) {
    if (!settings) return;
    $('#set-site-name').value = settings.siteName;
    $('#set-support').value = settings.supportEmail || '';
    $('#set-announcement').value = settings.announcement || '';
    $('#set-welcome').value = settings.welcomeCredit;
    $('#set-ttl').value = settings.orderTtlMinutes;
    $('#set-maxactive').value = settings.maxActiveOrders;
    $('#set-registration').checked = Boolean(settings.registrationOpen);
    $('#set-maintenance').checked = Boolean(settings.maintenance);
    $('#sidebar-site').textContent = settings.siteName;
  }

  function loadSettings() {
    if ($('#acc-email') && state.admin) $('#acc-email').value = state.admin.email || '';
    if ($('#staff-card')) {
      $('#staff-card').classList.toggle('hidden', !state.admin || state.admin.role !== 'owner');
    }
    if (state.admin && state.admin.role === 'owner') loadStaff();
    return api('/api/admin/settings').then(function (data) {
      renderSettingsForm(data.settings);
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function saveAccountCredentials() {
    var currentPassword = $('#acc-current-password') ? $('#acc-current-password').value : '';
    var email = $('#acc-email') ? $('#acc-email').value.trim() : '';
    var newPassword = $('#acc-new-password') ? $('#acc-new-password').value : '';
    if (!currentPassword) { toast('Enter your current password.', 'error'); return; }
    var button = $('#btn-save-account');
    if (button) button.disabled = true;
    api('/api/admin/me/credentials', {
      method: 'PATCH',
      body: { currentPassword: currentPassword, email: email, newPassword: newPassword },
    })
      .then(function (data) {
        if (data && data.admin) {
          state.admin = data.admin;
          $('#admin-email').textContent = data.admin.email;
        }
        if ($('#acc-current-password')) $('#acc-current-password').value = '';
        if ($('#acc-new-password')) $('#acc-new-password').value = '';
        toast('Credentials updated.', 'success');
        loadStaff();
      })
      .catch(function (error) { toast(error.message, 'error'); })
      .finally(function () { if (button) button.disabled = false; });
  }

  function loadStaff() {
    var host = $('#staff-table');
    if (!host || !state.admin || state.admin.role !== 'owner') return Promise.resolve();
    return api('/api/admin/staff').then(function (data) {
      host.replaceChildren();
      var list = data.admins || [];
      if (!list.length) { host.appendChild(emptyRow(4, 'No accounts.')); return; }
      list.forEach(function (row) {
        var tr = el('tr');
        var tdEmail = el('td', '', row.email);
        tdEmail.setAttribute('data-label', 'Email');
        var tdRole = el('td');
        tdRole.setAttribute('data-label', 'Role');
        tdRole.appendChild(el('span', 'badge ' + (row.role === 'owner' ? 'badge-info' : 'badge-neutral'), row.role));
        var tdStatus = el('td');
        tdStatus.setAttribute('data-label', 'Status');
        tdStatus.appendChild(el('span', 'badge ' + (row.disabled ? 'badge-danger' : 'badge-live'), row.disabled ? 'disabled' : 'active'));

        var tdAct = el('td', 'right');
        tdAct.setAttribute('data-label', 'Actions');
        var wrap = el('div', 'row gap-6 wrap');
        wrap.style.justifyContent = 'flex-end';

        var resetBtn = el('button', 'btn btn-sm btn-ghost', 'Reset pass');
        resetBtn.type = 'button';
        resetBtn.addEventListener('click', function () {
          formModal({
            title: 'Reset password',
            message: 'Set a new password for ' + row.email,
            fields: [{ id: 'password', label: 'New password', type: 'password', placeholder: 'Min 8 characters' }],
            submitLabel: 'Save password',
          }).then(function (values) {
            if (!values) return;
            api('/api/admin/staff/' + row.id + '/password', { method: 'POST', body: { password: values.password } })
              .then(function () { toast('Password updated.', 'success'); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
        });
        wrap.appendChild(resetBtn);

        if (!state.admin || row.id !== state.admin.id) {
          var toggleBtn = el('button', 'btn btn-sm ' + (row.disabled ? 'btn-success' : 'btn-ghost'), row.disabled ? 'Enable' : 'Disable');
          toggleBtn.type = 'button';
          toggleBtn.addEventListener('click', function () {
            api('/api/admin/staff/' + row.id + '/status', { method: 'POST', body: { disabled: !row.disabled } })
              .then(function () { toast(row.disabled ? 'Account enabled.' : 'Account disabled.', 'success'); loadStaff(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
          wrap.appendChild(toggleBtn);

          var delBtn = el('button', 'btn btn-sm btn-danger', 'Delete');
          delBtn.type = 'button';
          delBtn.addEventListener('click', function () {
            confirmModal({
              title: 'Delete ' + row.email + '?',
              message: 'This staff account will be permanently removed.',
              submitLabel: 'Delete',
            }).then(function (ok) {
              if (!ok) return;
              api('/api/admin/staff/' + row.id, { method: 'DELETE' })
                .then(function () { toast('Account deleted.', 'success'); loadStaff(); })
                .catch(function (error) { toast(error.message, 'error'); });
            });
          });
          wrap.appendChild(delBtn);
        }

        tdAct.appendChild(wrap);
        tr.appendChild(tdEmail);
        tr.appendChild(tdRole);
        tr.appendChild(tdStatus);
        tr.appendChild(tdAct);
        host.appendChild(tr);
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function addStaff() {
    var email = $('#staff-email') ? $('#staff-email').value.trim() : '';
    var password = $('#staff-password') ? $('#staff-password').value : '';
    var role = $('#staff-role') ? $('#staff-role').value : 'staff';
    if (!email || !password) { toast('Enter staff email and password.', 'error'); return; }
    var button = $('#btn-add-staff');
    if (button) button.disabled = true;
    api('/api/admin/staff', { method: 'POST', body: { email: email, password: password, role: role } })
      .then(function () {
        if ($('#staff-email')) $('#staff-email').value = '';
        if ($('#staff-password')) $('#staff-password').value = '';
        toast('Staff account created.', 'success');
        loadStaff();
      })
      .catch(function (error) { toast(error.message, 'error'); })
      .finally(function () { if (button) button.disabled = false; });
  }

  function saveSettings() {
    var body = {
      siteName: $('#set-site-name').value,
      supportEmail: $('#set-support').value,
      announcement: $('#set-announcement').value,
      welcomeCredit: Number($('#set-welcome').value || 0),
      orderTtlMinutes: Number($('#set-ttl').value || 20),
      maxActiveOrders: Number($('#set-maxactive').value || 3),
      registrationOpen: $('#set-registration').checked,
      maintenance: $('#set-maintenance').checked,
    };
    var button = $('#btn-save-settings');
    button.disabled = true;
    api('/api/admin/settings', { method: 'PATCH', body: body })
      .then(function (data) {
        toast('Settings saved.', 'success');
        renderSettingsForm(data.settings);
      })
      .catch(function (error) { toast(error.message, 'error'); })
      .finally(function () { button.disabled = false; });
  }

  // --- audit & sessions ---------------------------------------------------
  function loadAudit() {
    return api('/api/admin/audit?page=' + state.audit.page + '&limit=30').then(function (data) {
      var host = $('#audit-table');
      host.replaceChildren();
      if (!data.items.length) host.appendChild(emptyRow(5, 'No audit entries.'));
      data.items.forEach(function (row) {
        var tr = el('tr');
        tr.appendChild(el('td', 'cell-muted', new Date(row.createdAt).toLocaleString()));
        tr.appendChild(el('td', 'cell-strong ellipsis', row.actor));
        tr.appendChild(el('td', 'cell-mono', row.action));
        tr.appendChild(el('td', 'cell-muted ellipsis', row.target || '—'));
        tr.appendChild(el('td', 'cell-mono cell-muted', row.ip || '—'));
        host.appendChild(tr);
      });
      renderPager($('#audit-pager'), data.meta, function (page) {
        state.audit.page = page;
        loadAudit();
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  function loadSessions() {
    return api('/api/admin/sessions').then(function (data) {
      var host = $('#sessions-table');
      host.replaceChildren();
      if (!data.sessions.length) host.appendChild(emptyRow(7, 'No active admin sessions.'));
      data.sessions.forEach(function (row) {
        var tr = el('tr');
        var first = el('td', 'cell-mono');
        first.appendChild(el('span', '', row.id));
        if (row.current) first.appendChild(el('span', 'badge badge-live', ' this session'));
        tr.appendChild(first);
        tr.appendChild(el('td', 'cell-mono', row.ip || '—'));
        tr.appendChild(el('td', 'cell-muted ellipsis', row.userAgent || '—'));
        tr.appendChild(el('td', 'cell-muted', new Date(row.createdAt).toLocaleString()));
        tr.appendChild(el('td', 'cell-muted', new Date(row.lastSeenAt).toLocaleString()));
        tr.appendChild(el('td', 'cell-muted', new Date(row.expiresAt).toLocaleTimeString()));
        var actions = el('td');
        if (!row.current) {
          var revoke = el('button', 'btn btn-sm btn-danger', 'Revoke');
          revoke.type = 'button';
          revoke.addEventListener('click', function () {
            api('/api/admin/sessions/' + row.id, { method: 'DELETE', body: {} })
              .then(function () { toast('Session revoked.', 'success'); loadSessions(); })
              .catch(function (error) { toast(error.message, 'error'); });
          });
          var wrap = el('div', 'row-actions');
          wrap.appendChild(revoke);
          actions.appendChild(wrap);
        }
        tr.appendChild(actions);
        host.appendChild(tr);
      });
    }).catch(function (error) { toast(error.message, 'error'); });
  }

  // --- wiring -------------------------------------------------------------
  function wire() {
    var form = $('#login-form');
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var button = $('#login-submit');
      button.disabled = true;
      button.replaceChildren(el('span', 'spinner'), el('span', '', 'Signing in…'));
      login($('#login-email').value.trim(), $('#login-password').value)
        .catch(function (error) {
          toast(error.message, 'error');
          $('#login-hint').textContent = 'Sign-in failed. Attempts are rate limited and logged.';
        })
        .finally(function () {
          button.disabled = false;
          button.textContent = 'Sign in';
        });
    });

    $('#btn-logout').addEventListener('click', logout);

    $$('.side-link').forEach(function (link) {
      link.addEventListener('click', function () { showSection(link.dataset.section); });
    });
    $$('[data-section-link]').forEach(function (button) {
      button.addEventListener('click', function () { showSection(button.dataset.sectionLink); });
    });

    $('#orders-search').addEventListener('input', debounce(function (event) {
      state.orders.q = event.target.value.trim();
      state.orders.page = 1;
      loadOrders();
    }, 350));
    $('#orders-status').addEventListener('change', function (event) {
      state.orders.status = event.target.value;
      state.orders.page = 1;
      loadOrders();
    });
    $('#orders-reload').addEventListener('click', function () { loadOrders(); toast('Reloaded.', 'success'); });

    $('#users-search').addEventListener('input', debounce(function (event) {
      state.users.q = event.target.value.trim();
      state.users.page = 1;
      loadUsers();
    }, 350));
    $('#users-reload').addEventListener('click', function () { loadUsers(); });

    $('#topups-status').addEventListener('change', function (event) {
      state.topups.status = event.target.value;
      state.topups.page = 1;
      loadTopups();
    });
    $('#topups-reload').addEventListener('click', function () { loadTopups(); });

    $('#btn-save-pricing').addEventListener('click', function () {
      var button = $('#btn-save-pricing');
      button.disabled = true;
      api('/api/admin/pricing', {
        method: 'PATCH',
        body: {
          pricingMode: $('#input-pricing-mode') ? $('#input-pricing-mode').value : 'fixed_profit',
          profitPkr: $('#input-profit-pkr') ? Number($('#input-profit-pkr').value) : undefined,
          pkrRate: $('#input-pkr-rate') ? Number($('#input-pkr-rate').value) : undefined,
          markupPercent: Number($('#input-markup').value),
          minPrice: Number($('#input-minprice').value),
        },
      }).then(function (data) {
        var note = data.pricingMode === 'fixed_profit'
          ? 'Profit ' + data.profitPkr + ' PKR per number (rate ' + data.pkrRate + ').'
          : data.markupPercent + '% markup, min ' + money(data.minPrice) + '.';
        toast('Pricing applied — ' + note, 'success');
        loadPricing();
        loadCatalog();
      }).catch(function (error) { toast(error.message, 'error'); })
        .finally(function () { button.disabled = false; });
    });

    $('#btn-add-override').addEventListener('click', function () {
      var code = $('#override-service').value;
      var markup = $('#override-markup').value;
      if (!code) { toast('Pick a service first.', 'error'); return; }
      api('/api/admin/pricing/service', { method: 'POST', body: { code: code, markupPercent: markup, enabled: true } })
        .then(function () { toast('Override saved.', 'success'); $('#override-markup').value = ''; loadPricing(); })
        .catch(function (error) { toast(error.message, 'error'); });
    });

    $('#catalog-search').addEventListener('input', debounce(function (event) {
      state.catalog.q = event.target.value.trim();
      loadCatalog();
    }, 350));
    $('#catalog-sync').addEventListener('click', function () {
      var button = $('#catalog-sync');
      button.disabled = true;
      button.replaceChildren(el('span', 'spinner'), el('span', '', 'Syncing…'));
      api('/api/admin/catalog/sync', { method: 'POST', body: {} })
        .then(function (data) {
          toast('Catalog synced: ' + data.summary.stats.offers + ' offers.', 'success');
          loadCatalog();
          loadOverview();
        })
        .catch(function (error) { toast(error.message, 'error'); })
        .finally(function () {
          button.disabled = false;
          button.textContent = 'Sync from provider';
        });
    });

    $('#btn-save-settings').addEventListener('click', saveSettings);
    if ($('#btn-save-account')) $('#btn-save-account').addEventListener('click', saveAccountCredentials);
    if ($('#btn-add-staff')) $('#btn-add-staff').addEventListener('click', addStaff);

    if ($('#btn-save-payments')) $('#btn-save-payments').addEventListener('click', savePayments);
    if ($('#pay-enabled')) $('#pay-enabled').addEventListener('change', function () { toast('Remember to save the payment settings.', 'warn'); });
    if ($('#btn-add-method')) {
      $('#btn-add-method').addEventListener('click', function () {
        var code = String(window.prompt('Method code (letters, e.g. paypal)') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
        if (!code) return;
        state.paymentMethods.push({ code: code, name: code.toUpperCase(), account: '', instructions: '', enabled: true });
        renderPaymentRows();
      });
    }
    if ($('#btn-mail-test')) $('#btn-mail-test').addEventListener('click', sendTestMail);
    if ($('#btn-mail-sender')) $('#btn-mail-sender').addEventListener('click', saveMailSender);
    if ($('#mail-enabled')) $('#mail-enabled').addEventListener('change', saveMailToggles);
    $('#audit-reload').addEventListener('click', function () { loadAudit(); });
    $('#sessions-reload').addEventListener('click', function () { loadSessions(); });
  }

  function debounce(fn, wait) {
    var timer = null;
    return function (event) {
      clearTimeout(timer);
      var target = event;
      timer = setTimeout(function () { fn(target); }, wait);
    };
  }

  /* Mobile: stacked-card tables need each cell to know its column name. */
  function labelTables(root) {
    var scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('.table').forEach(function (table) {
      var heads = [].map.call(table.querySelectorAll('thead th'), function (th) {
        return (th.textContent || '').trim();
      });
      if (!heads.length) return;
      table.querySelectorAll('tbody tr').forEach(function (tr) {
        [].forEach.call(tr.children, function (cell, index) {
          if (!cell || cell.tagName !== 'TD') return;
          if (cell.hasAttribute('colspan')) return;
          var label = heads[index] || '';
          if (label && cell.getAttribute('data-label') !== label) {
            cell.setAttribute('data-label', label);
          }
        });
      });
    });
  }

  function watchTables() {
    labelTables(document);
    if (typeof MutationObserver !== 'function') return;
    var pending = null;
    var observer = new MutationObserver(function () {
      if (pending) return;
      pending = setTimeout(function () {
        pending = null;
        labelTables(document);
      }, 40);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('DOMContentLoaded', function () {
    wire();
    wireNav();
    watchTables();
    document.documentElement.dataset.adminReady = '1';
    checkSession().then(function (signedIn) {
      if (!signedIn) return;
      var hash = (location.hash || '').replace('#', '');
      if (hash && SECTION_META[hash]) showSection(hash);
    });
    window.addEventListener('hashchange', function () {
      var hash = (location.hash || '').replace('#', '');
      if (hash && SECTION_META[hash] && state.admin) showSection(hash);
    });
    setInterval(function () {
      if (state.admin && state.section === 'overview' && !document.hidden) loadOverview();
    }, 60000);
  });
})();
