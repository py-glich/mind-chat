// MindChat / RuleMind Controller
const app = {
  currentUser: null,
  activeBotId: 'bot-default',
  bots: [],
  currentDashTab: 'sub-inbox',
  activeConvId: null,
  activeDbTab: 'orders',
  rules: [],
  conversations: [],

  // Wizard state
  wizardData: {
    botType: 'E-Commerce Customer Support',
    platform: 'Shopify',
    botName: 'Apex Minimalist Support',
    rules: ['rule-order-track', 'rule-product-stock', 'rule-return-refund', 'rule-discounts', 'rule-human-escalate']
  },

  activeApiLang: 'curl',

  init() {
    this.importSyncHashIfPresent();
    this.checkAuth();
    this.loadBots();
    this.loadRules();
    this.loadConversations();
    this.loadDatabaseData();
    this.startPolling();
    this.initGalaxyCanvas();
    this.initMockChatLoop();
    window.addEventListener('rulemind:chat-response', (e) => {
      this.handleWidgetChatResponse(e.detail);
    });
  },

  getUserEmail() {
    return String((this.currentUser && this.currentUser.email) || '').trim().toLowerCase();
  },

  importSyncHashIfPresent() {
    try {
      const h = window.location.hash || '';
      if (!h.startsWith('#sync=')) return;
      const encoded = h.slice(6);
      if (!encoded) return;
      const json = decodeURIComponent(escape(atob(encoded)));
      const payload = JSON.parse(json);
      if (payload && payload.user && payload.user.email) {
        payload.user.email = String(payload.user.email).trim().toLowerCase();
        localStorage.setItem('rulemind_user', JSON.stringify(payload.user));
        this.currentUser = payload.user;
      }
      if (payload && Array.isArray(payload.bots) && payload.bots.length) {
        const existing = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]');
        const map = new Map();
        existing.forEach(b => { if (b && b.id) map.set(b.id, b); });
        payload.bots.forEach(b => {
          if (b && b.id) {
            map.set(b.id, map.has(b.id) ? this.mergeBotRecords(map.get(b.id), b) : b);
            fetch(`/api/bots/${b.id}/hydrate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-user-email': b.owner_email || this.getUserEmail() },
              body: JSON.stringify(b)
            }).catch(() => {});
          }
        });
        localStorage.setItem('rulemind_custom_bots', JSON.stringify(Array.from(map.values())));
      }
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (e) {
      console.error('Sync import error:', e);
    }
  },

  copyAccountSyncLink() {
    const email = this.getUserEmail();
    const botsToSync = (this.bots || []).filter(b => b && b.id && (!b.owner_email || b.owner_email.toLowerCase() === email));
    const payload = { user: this.currentUser, bots: botsToSync };
    try {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
      const link = `${window.location.origin}/#sync=${encoded}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(() => {
          alert('Cross-device sync link copied! Open that link on your laptop or another browser to import all bots for "' + (email || 'your account') + '".');
        }).catch(() => { prompt('Copy this link and open it on your other device:', link); });
      } else {
        prompt('Copy this link and open it on your other device:', link);
      }
    } catch (e) {
      alert('Could not create sync link.');
    }
  },

  // -------------------------------------------------------------
  // AUTHENTICATION
  // -------------------------------------------------------------
  checkAuth() {
    const saved = localStorage.getItem('rulemind_user');
    if (saved) {
      try {
        this.currentUser = JSON.parse(saved);
        this.updateNavUser();
      } catch (e) {}
    }
  },

  updateNavUser() {
    const guestNav = document.getElementById('nav-guest-actions');
    const userNav = document.getElementById('nav-user-actions');

    if (this.currentUser) {
      guestNav.style.display = 'none';
      userNav.classList.add('active');
      document.getElementById('nav-user-name').textContent = this.currentUser.name || 'Merchant';
      document.getElementById('nav-user-avatar').textContent = (this.currentUser.name || 'M').charAt(0).toUpperCase();
    } else {
      guestNav.style.display = 'flex';
      userNav.classList.remove('active');
    }
  },

  openAuthModal(mode = 'login') {
    document.getElementById('modal-auth').classList.add('active');
    this.switchAuthMode(mode);
  },

  closeAuthModal() {
    document.getElementById('modal-auth').classList.remove('active');
  },

  switchAuthMode(mode) {
    const isLogin = mode === 'login';
    document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
    document.getElementById('auth-tab-signup').classList.toggle('active', !isLogin);
    document.getElementById('auth-form-login').style.display = isLogin ? 'block' : 'none';
    document.getElementById('auth-form-signup').style.display = !isLogin ? 'block' : 'none';
  },

  async handleAuth(e, mode) {
    e.preventDefault();
    let email, name;
    if (mode === 'login') {
      email = document.getElementById('login-email').value.trim().toLowerCase();
      name = email.split('@')[0];
    } else {
      name = document.getElementById('signup-name').value.trim();
      email = document.getElementById('signup-email').value.trim().toLowerCase();
    }

    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name })
      });
      const data = await res.json();
      if (data.success) {
        this.currentUser = data.user;
        this.bots = [];
        this.currentDetailBotId = null;
        localStorage.setItem('rulemind_user', JSON.stringify(this.currentUser));
        this.updateNavUser();
        this.closeAuthModal();
        this.showDashboard();
      }
    } catch (err) {
      console.error(err);
    }
  },

  quickDemoLogin() {
    this.currentUser = {
      name: 'Shopify Merchant',
      email: 'merchant@apex-gear.store',
      token: 'demo-token-123'
    };
    this.bots = [];
    this.currentDetailBotId = null;
    localStorage.setItem('rulemind_user', JSON.stringify(this.currentUser));
    this.updateNavUser();
    this.closeAuthModal();
    this.showDashboard();
  },

  logout() {
    this.currentUser = null;
    this.bots = [];
    this.currentDetailBotId = null;
    localStorage.removeItem('rulemind_user');
    this.updateNavUser();
    this.showLanding();
  },

  // -------------------------------------------------------------
  // VIEW SWITCHING (Homepage vs Dashboard)
  // -------------------------------------------------------------
  showLanding() {
    document.getElementById('view-homepage').style.display = 'block';
    document.getElementById('view-dashboard').classList.remove('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  showDashboard() {
    if (!this.currentUser) {
      this.openAuthModal('login');
      return;
    }
    document.getElementById('view-homepage').style.display = 'none';
    document.getElementById('view-dashboard').classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.showBotsStack();
  },

  scrollToSection(id) {
    this.showLanding();
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  },

  // -------------------------------------------------------------
  // STACK OF BOTS & BOT DETAIL MANAGEMENT
  // -------------------------------------------------------------
  currentDetailBotId: null,
  activeBotDetailTab: 'unanswered',

  mergeBotRecords(localBot, serverBot) {
    if (!localBot) return serverBot;
    if (!serverBot) return localBot;

    const isServerStub = serverBot.name === 'Apex Minimalist Assistant' && localBot.name && localBot.name !== 'Apex Minimalist Assistant';
    const merged = isServerStub ? { ...serverBot, ...localBot } : { ...localBot, ...serverBot };

    // Union Custom Q&A
    const qaMap = new Map();
    [...(localBot.custom_qa || []), ...(serverBot.custom_qa || [])].forEach(q => {
      if (!q || !q.question) return;
      const key = q.id || q.question.trim().toLowerCase();
      qaMap.set(key, q);
    });
    merged.custom_qa = Array.from(qaMap.values());

    // Union Unanswered Questions (keep resolved status if resolved on either copy, newest first)
    const unansByQuestion = new Map();
    const allUnans = [...(localBot.unanswered_questions || []), ...(serverBot.unanswered_questions || [])];
    allUnans.forEach(item => {
      if (!item || !item.question) return;
      const key = item.question.trim().toLowerCase();
      const prev = unansByQuestion.get(key);
      if (!prev) {
        unansByQuestion.set(key, { ...item });
      } else {
        const isResolved = prev.status === 'resolved' || item.status === 'resolved';
        const newer = new Date(item.timestamp || 0) >= new Date(prev.timestamp || 0) ? item : prev;
        unansByQuestion.set(key, { ...newer, status: isResolved ? 'resolved' : 'unanswered' });
      }
    });
    merged.unanswered_questions = Array.from(unansByQuestion.values())
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    // Union Restock Requests by SKU
    const restockMap = new Map();
    [...(localBot.restock_requests || []), ...(serverBot.restock_requests || [])].forEach(r => {
      if (!r) return;
      const key = r.sku || r.id;
      const prev = restockMap.get(key);
      if (!prev) {
        restockMap.set(key, { ...r });
      } else {
        restockMap.set(key, {
          ...r,
          count: Math.max(prev.count || 1, r.count || 1)
        });
      }
    });
    merged.restock_requests = Array.from(restockMap.values());

    return merged;
  },

  syncBotToLocalStorage(bot) {
    if (!bot || !bot.id) return;
    try {
      const ownerEmail = String(bot.owner_email || this.getUserEmail() || '').trim().toLowerCase();
      const tagged = ownerEmail ? { ...bot, owner_email: ownerEmail } : { ...bot };
      const localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]');
      const idx = localBots.findIndex(b => b && b.id === tagged.id);
      if (idx >= 0) {
        localBots[idx] = tagged;
      } else {
        localBots.unshift(tagged);
      }
      localStorage.setItem('rulemind_custom_bots', JSON.stringify(localBots));
    } catch (e) {}
  },

  handleWidgetChatResponse(detail) {
    if (!detail || !detail.response) return;
    const { botId, message, customer, response } = detail;
    const targetBotId = botId || this.activeBotId || 'bot-default';

    if (response.isUnanswered && message) {
      const item = response.unansweredItem || {
        id: `unans-${Date.now()}`,
        question: message,
        customer: (customer && (customer.email || customer.name)) || 'Guest Shopper',
        timestamp: new Date().toISOString(),
        status: 'unanswered'
      };

      let bot = this.bots.find(b => b.id === targetBotId);
      if (!bot) {
        try {
          const localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]');
          bot = localBots.find(b => b && b.id === targetBotId) || null;
        } catch (err) {}
      }
      if (!bot) {
        bot = {
          id: targetBotId,
          name: targetBotId === 'bot-default' ? 'Apex Minimalist Store Bot' : 'Active Store Bot',
          store_type: 'Shopify Storefront',
          custom_qa: [],
          unanswered_questions: [],
          restock_requests: []
        };
        this.bots.unshift(bot);
      }
      if (!bot.unanswered_questions) bot.unanswered_questions = [];
      const cleanQ = String(item.question || '').trim().toLowerCase();
      const exists = bot.unanswered_questions.some(
        q => String(q.question || '').trim().toLowerCase() === cleanQ && q.status !== 'resolved'
      );
      if (!exists) {
        bot.unanswered_questions.unshift(item);
      }
      this.syncBotToLocalStorage(bot);
      this.renderBotsStack();
      this.updateBotsCountBadge();
    }

    if (this.currentDetailBotId && (this.currentDetailBotId === targetBotId || response.isUnanswered || response.dbActionExecuted)) {
      this.loadBotDetail(this.currentDetailBotId, { silent: true });
    } else {
      this.loadBots();
    }
  },

  renderCloudSyncBanner(persistence) {
    const banner = document.getElementById('cloud-sync-banner');
    if (!banner) return;
    const email = this.getUserEmail();
    if (!persistence) {
      banner.style.display = 'none';
      return;
    }

    if (persistence.persistent) {
      banner.style.display = 'block';
      banner.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.75rem; padding:0.75rem 1rem; border-radius:10px; background:#ecfdf5; border:1px solid #a7f3d0; font-size:0.82rem; color:#065f46;">
          <div style="display:flex; align-items:center; gap:8px;">
            ${this.svgIcon('check')}
            <span><strong>Cross-Device Cloud Sync Active</strong> &bull; Bots for <strong>${this.escapeHtml(email || 'your ID')}</strong> sync automatically across phone, laptop &amp; all browsers.</span>
          </div>
        </div>
      `;
      return;
    }

    banner.style.display = 'block';
    banner.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.75rem; padding:0.9rem 1.1rem; border-radius:10px; background:#fffbeb; border:1px solid #fde68a; font-size:0.82rem; color:#92400e;">
        <div style="flex:1; min-width:240px;">
          <div style="font-weight:700; color:#78350f;">Temporary Serverless Storage Active &mdash; Connect Upstash Redis for Auto Phone-to-Laptop Sync</div>
          <div style="margin-top:2px; line-height:1.45;">
            Without a cloud database in Vercel Storage (<code>KV_REST_API_URL</code> / <code>UPSTASH_REDIS_REST_URL</code>), newly created bots stay only on this device unless transferred. Use <strong>Copy Sync Link</strong> to open your bots on your laptop right now, or connect Upstash Redis in Vercel Storage once for instant automatic sync across every device signed in as <strong>${this.escapeHtml(email || 'your ID')}</strong>.
          </div>
        </div>
        <button type="button" class="btn-pill btn-pill-primary" style="font-size:0.78rem; padding:0.45rem 0.9rem; display:inline-flex; align-items:center; gap:6px;" onclick="app.copyAccountSyncLink()">
          ${this.svgIcon('copy')} Copy Sync Link for Laptop
        </button>
      </div>
    `;
  },

  async loadBots() {
    const email = this.getUserEmail();
    try {
      const qs = email ? `?ownerEmail=${encodeURIComponent(email)}` : '';
      const res = await fetch(`/api/bots${qs}`, {
        headers: email ? { 'x-user-email': email } : {}
      });
      const data = await res.json();
      const serverBots = data.bots || [];
      this.persistenceInfo = data.persistence || null;
      this.renderCloudSyncBanner(this.persistenceInfo);

      // Load client-persisted bots belonging to this ID (or starter/unowned legacy bots)
      let localBots = [];
      try {
        localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]')
          .filter(b => b && b.id && (!email || !b.owner_email || String(b.owner_email).trim().toLowerCase() === email));
      } catch (err) {}

      // Push any client bots missing on the current server instance up to server
      const serverIds = new Set(serverBots.map(b => b.id));
      localBots.forEach(lb => {
        if (!serverIds.has(lb.id)) {
          fetch(`/api/bots/${lb.id}/hydrate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(email ? { 'x-user-email': email } : {}) },
            body: JSON.stringify({ ...lb, owner_email: lb.owner_email || email })
          }).catch(() => {});
        }
      });

      // Merge memory (this.bots) + scoped localStorage + serverBots
      const map = new Map();
      (this.bots || []).forEach(b => {
        if (b && b.id && (!email || !b.owner_email || String(b.owner_email).trim().toLowerCase() === email)) {
          map.set(b.id, b);
        }
      });
      localBots.forEach(b => {
        if (b && b.id) {
          map.set(b.id, map.has(b.id) ? this.mergeBotRecords(map.get(b.id), b) : b);
        }
      });
      serverBots.forEach(b => {
        if (b && b.id) {
          map.set(b.id, map.has(b.id) ? this.mergeBotRecords(map.get(b.id), b) : b);
        }
      });

      this.bots = Array.from(map.values()).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

      // Keep active widget synced to persisted active bot ID if available
      try {
        const savedId = localStorage.getItem('rulemind_active_bot_id');
        if (savedId && this.bots.some(b => b.id === savedId)) {
          this.activeBotId = savedId;
          if (window.RuleMindWidget && window.RuleMindWidget.setBotId) {
            window.RuleMindWidget.setBotId(savedId);
          }
        }
      } catch (err) {}

      this.renderBotsStack();
      this.updateBotsCountBadge();
    } catch (e) {
      console.error('Error loading bots:', e);
      let localBots = [];
      try {
        localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]')
          .filter(b => b && b.id && (!email || !b.owner_email || String(b.owner_email).trim().toLowerCase() === email));
      } catch (err) {}
      if (localBots.length > 0) {
        this.bots = localBots;
        this.renderBotsStack();
        this.updateBotsCountBadge();
      }
    }
  },

  updateBotsCountBadge() {
    const badge = document.getElementById('dash-bots-count-badge');
    if (badge) {
      const count = this.bots.length;
      badge.textContent = `● ${count} ${count === 1 ? 'Bot' : 'Bots'} Active`;
    }
  },

  showBotsStack() {
    this.currentDetailBotId = null;
    const stackView = document.getElementById('view-bots-stack');
    const detailView = document.getElementById('view-bot-detail');
    if (stackView) stackView.style.display = 'block';
    if (detailView) detailView.style.display = 'none';
    this.loadBots();
  },

  svgIcon(name) {
    const attrs = 'class="ui-svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    const paths = {
      bot: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/>',
      bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
      globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
      code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
      chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
      user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      sparkles: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
      plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
      key: '<path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
      clipboard: '<rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'
    };
    return `<svg ${attrs}>${paths[name] || paths.bot}</svg>`;
  },

  formatBotHtml(text) {
    return this.escapeHtml(String(text || ''))
      .replace(/`([^`]+)`/g, '<code style="background:rgba(0,33,255,0.08);color:#0021ff;padding:1px 5px;border-radius:4px;font-family:var(--font-mono);font-size:0.86em;">$1</code>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  },

  renderBotsStack() {
    const grid = document.getElementById('bots-stack-grid');
    if (!grid) return;

    if (!this.bots || this.bots.length === 0) {
      grid.innerHTML = `
        <div class="bot-empty-state">
          <div style="width:64px; height:64px; margin:0 auto 1rem; border-radius:16px; background:var(--bg-ice); color:var(--finch-blue); display:flex; align-items:center; justify-content:center;">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>
          </div>
          <h2 style="font-size:1.8rem; font-weight:800; color:var(--text-primary); margin-bottom:0.75rem;">No Bots Created Yet</h2>
          <p style="color:var(--text-secondary); max-width:480px; margin:0 auto 2rem; font-size:0.95rem; line-height:1.6;">
            Create your first zero-AI deterministic bot. It connects directly to Shopify, WooCommerce, or your custom store database.
          </p>
          <button class="btn-new-bot-glow" style="margin:0 auto;" onclick="app.launchStarWizard()">
            ${this.svgIcon('sparkles')}
            <span>Create New Bot</span>
          </button>
        </div>
      `;
      return;
    }

    grid.innerHTML = this.bots.map(b => {
      const qaCount = (b.custom_qa && b.custom_qa.length) || 0;
      const unansCount = (b.unanswered_questions && b.unanswered_questions.filter(q => q.status !== 'resolved').length) || 0;
      const restockCount = (b.restock_requests && b.restock_requests.length) || 0;

      let platformIcon = this.svgIcon('code');
      if ((b.store_type || '').includes('Shopify')) platformIcon = this.svgIcon('bag');
      else if ((b.store_type || '').includes('WordPress')) platformIcon = this.svgIcon('globe');

      return `
        <div class="bot-stack-card" onclick="app.openBotDetail('${b.id}')">
          <div>
            <div class="bot-stack-card-top">
              <div class="bot-stack-name">${this.escapeHtml(b.name)}</div>
              <span class="bot-platform-badge" style="display:inline-flex;align-items:center;gap:5px;">${platformIcon} ${this.escapeHtml(b.store_type || 'Custom Web')}</span>
            </div>

            <div class="bot-stack-purpose">
              ${this.escapeHtml(b.purpose || 'Order Tracking, Stock Check & Customer Service')}
            </div>

            <div class="bot-metrics-row">
              <div class="bot-metric-chip">
                ${this.svgIcon('chat')}
                <span><strong class="tabular-nums">${qaCount}</strong> Q&amp;A Pairs</span>
              </div>
              <div class="bot-metric-chip ${unansCount > 0 ? 'alert' : ''}">
                ${this.svgIcon('help')}
                <span><strong class="tabular-nums">${unansCount}</strong> Unanswered</span>
              </div>
              <div class="bot-metric-chip">
                ${this.svgIcon('box')}
                <span><strong class="tabular-nums">${restockCount}</strong> Restock Reqs</span>
              </div>
            </div>
          </div>

          <div class="bot-stack-card-footer">
            <div class="bot-status-pill">
              <span class="bot-status-dot"></span>
              <span>Connected &amp; Active</span>
            </div>
            <button class="bot-open-btn" onclick="event.stopPropagation(); app.openBotDetail('${b.id}')">
              <span>Open Studio</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  },

  async openBotDetail(botId) {
    this.currentDetailBotId = botId;
    this.activeBotId = botId;
    try { localStorage.setItem('rulemind_active_bot_id', botId); } catch (e) {}
    if (window.RuleMindWidget && window.RuleMindWidget.setBotId) {
      window.RuleMindWidget.setBotId(botId);
    }
    const stackView = document.getElementById('view-bots-stack');
    const detailView = document.getElementById('view-bot-detail');

    if (stackView) stackView.style.display = 'none';
    if (detailView) detailView.style.display = 'block';

    window.scrollTo({ top: 0, behavior: 'smooth' });
    await this.loadBotDetail(botId);
  },

  async loadBotDetail(botId, opts = {}) {
    try {
      const res = await fetch(`/api/bots/${botId}`);
      const data = await res.json();
      if (!data.success || !data.bot) {
        if (!opts.silent) alert('Bot details could not be loaded.');
        return;
      }

      let localBot = this.bots.find(b => b.id === botId) || null;
      if (!localBot) {
        try {
          const localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]');
          localBot = localBots.find(b => b && b.id === botId) || null;
        } catch (err) {}
      }

      const bot = this.mergeBotRecords(localBot, data.bot);
      const botIdx = this.bots.findIndex(b => b.id === botId);
      if (botIdx >= 0) this.bots[botIdx] = bot;
      else this.bots.unshift(bot);
      this.syncBotToLocalStorage(bot);

      // If client copy has unanswered/Q&A items missing from server instance (cold start / split lambda), hydrate server quietly
      const serverUnansLen = (data.bot.unanswered_questions || []).length;
      const mergedUnansLen = (bot.unanswered_questions || []).length;
      if (mergedUnansLen > serverUnansLen || (data.bot.name === 'Apex Minimalist Assistant' && bot.name !== 'Apex Minimalist Assistant')) {
        fetch(`/api/bots/${botId}/hydrate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bot)
        }).catch(() => {});
      }

      // Update header details
      const nameEl = document.getElementById('detail-bot-name');
      const badgeEl = document.getElementById('detail-bot-platform-badge');
      const purposeEl = document.getElementById('detail-bot-purpose');

      if (nameEl) nameEl.textContent = bot.name;
      if (badgeEl) {
        let icon = '💻';
        if ((bot.store_type || '').includes('Shopify')) icon = '🛍️';
        else if ((bot.store_type || '').includes('WordPress')) icon = '🌐';
        badgeEl.textContent = `${icon} ${bot.store_type || 'Custom Website'}`;
      }
      if (purposeEl) purposeEl.textContent = `Purpose: ${bot.purpose || 'Order Tracking, Stock Check & Customer Service'}`;

      // Update Tab Badges
      const unansCount = (bot.unanswered_questions || []).filter(q => q.status !== 'resolved').length;
      const qaCount = (bot.custom_qa || []).length;
      const restockCount = (bot.restock_requests || []).length;
      const productsCount = (bot.products || []).length;

      const bUnans = document.getElementById('badge-unanswered-count');
      const bQa = document.getElementById('badge-qa-count');
      const bRestock = document.getElementById('badge-restock-count');
      const bProd = document.getElementById('badge-products-count');

      if (bUnans) bUnans.textContent = unansCount;
      if (bQa) bQa.textContent = qaCount;
      if (bRestock) bRestock.textContent = restockCount;
      if (bProd) bProd.textContent = productsCount;

      // Avoid interrupting if merchant is actively typing an answer in Unanswered Log during silent poll
      const activeEl = document.activeElement;
      const isTypingAnswer = opts.silent && (
        (activeEl && activeEl.id && activeEl.id.startsWith('answer-input-')) ||
        Array.from(document.querySelectorAll('[id^="answer-input-"]')).some(inp => inp.value && inp.value.trim().length > 0)
      );

      if (!isTypingAnswer) {
        this.renderUnansweredList(bot);
      }
      this.renderQAList(bot);
      this.renderRestockTable(bot);
      this.renderProductsCatalogPane(bot);
      if (!opts.silent) {
        this.renderIntegrationGuide(bot);
      }

    } catch (e) {
      console.error('Error fetching bot details:', e);
    }
  },

  switchBotDetailTab(tabName) {
    this.activeBotDetailTab = tabName;
    const tabs = ['unanswered', 'qa', 'restock', 'products', 'integration'];
    tabs.forEach(t => {
      const btn = document.getElementById(`tab-btn-${t}`);
      const pane = document.getElementById(`pane-${t}`);
      if (btn) btn.classList.toggle('active', t === tabName);
      if (pane) pane.classList.toggle('active', t === tabName);
    });
  },

  // 1. Unanswered Questions Renderer
  renderUnansweredList(bot) {
    const container = document.getElementById('detail-unanswered-list');
    if (!container) return;

    const list = bot.unanswered_questions || [];
    if (list.length === 0) {
      container.innerHTML = `
        <div style="background:var(--bg-card); border:1px dashed var(--border-color); border-radius:var(--radius-md); padding:3rem 1.5rem; text-align:center;">
          <div style="width:48px; height:48px; margin:0 auto 0.75rem; border-radius:12px; background:#ecfdf5; color:#059669; display:flex; align-items:center; justify-content:center;">
            ${this.svgIcon('check')}
          </div>
          <div style="font-weight:700; color:var(--text-primary); font-size:1.1rem; margin-bottom:0.25rem;">No Unanswered Questions!</div>
          <div style="font-size:0.85rem; color:var(--text-muted); max-width:400px; margin:0 auto;">
            Your bot is answering every shopper query with precision rules and database records. When a customer asks a question without an answer, it will appear here.
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(q => {
      const isResolved = q.status === 'resolved';
      const timeStr = q.timestamp ? new Date(q.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently';

      return `
        <div class="unanswered-item-card ${isResolved ? 'resolved' : ''}">
          <div class="unanswered-header">
            <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
              <span style="display:inline-flex; align-items:center; gap:5px; font-size:0.82rem; font-weight:600; color:var(--text-primary);">${this.svgIcon('user')} ${this.escapeHtml(q.customer || 'Guest Shopper')}</span>
              <span class="tabular-nums" style="font-size:0.75rem; color:var(--text-muted);">&bull; ${timeStr}</span>
            </div>
            <div>
              ${isResolved 
                ? '<span class="brand-badge" style="color:#059669; background:#ecfdf5; border-color:#a7f3d0;">Answer Added to Bot</span>' 
                : '<span class="brand-badge" style="color:#e11d48; background:#fff1f2; border-color:#fecdd3;">Awaiting Answer</span>'}
            </div>
          </div>

          <div class="unanswered-question-box">
            "${this.escapeHtml(q.question)}"
          </div>

          ${!isResolved ? `
            <div class="unanswered-answer-form">
              <input type="text" id="answer-input-${q.id}" class="auth-input" style="flex:1;" placeholder="Type the answer your bot should give for this question...">
              <button class="btn-pill btn-pill-primary" style="font-size:0.8rem; white-space:nowrap; display:inline-flex; align-items:center; gap:6px;" onclick="app.resolveUnanswered('${q.id}')">
                ${this.svgIcon('check')} Save Answer to Bot
              </button>
            </div>
          ` : `
            <div style="font-size:0.78rem; color:var(--text-muted);">
              This question has been answered and added to the bot's permanent Custom Q&amp;A database.
            </div>
          `}
        </div>
      `;
    }).join('');
  },

  async resolveUnanswered(qId) {
    const input = document.getElementById(`answer-input-${qId}`);
    const answer = input ? input.value.trim() : '';
    if (!answer) {
      alert('Please enter an answer to teach the bot.');
      return;
    }

    try {
      const res = await fetch(`/api/bots/${this.currentDetailBotId}/unanswered/${qId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer })
      });
      const data = await res.json();
      if (data.success) {
        const bot = this.bots.find(b => b.id === this.currentDetailBotId);
        if (bot) {
          const target = (bot.unanswered_questions || []).find(q => q.id === qId);
          if (target) {
            target.status = 'resolved';
            if (!bot.custom_qa) bot.custom_qa = [];
            bot.custom_qa.push({ id: `qa-${Date.now()}`, question: target.question, answer });
          }
          this.syncBotToLocalStorage(bot);
        }
        alert('✨ Success! The answer has been saved and your bot will now answer this question automatically!');
        this.loadBotDetail(this.currentDetailBotId);
      }
    } catch (e) {
      console.error(e);
      alert('Error saving answer.');
    }
  },

  // 2. Q&A Manager Renderer
  renderQAList(bot) {
    const container = document.getElementById('detail-qa-list');
    if (!container) return;

    const list = bot.custom_qa || [];
    if (list.length === 0) {
      container.innerHTML = `
        <div style="background:var(--bg-card); border:1px dashed var(--border-color); border-radius:var(--radius-md); padding:3rem 1.5rem; text-align:center;">
          <div style="width:48px; height:48px; margin:0 auto 0.75rem; border-radius:12px; background:var(--bg-ice); color:var(--finch-blue); display:flex; align-items:center; justify-content:center;">
            ${this.svgIcon('chat')}
          </div>
          <div style="font-weight:700; color:var(--text-primary); font-size:1.1rem; margin-bottom:0.25rem;">No Custom Q&amp;A Pairs Added Yet</div>
          <div style="font-size:0.85rem; color:var(--text-muted); max-width:400px; margin:0 auto 1.5rem;">
            Add store-specific answers to FAQs (e.g. shipping zones, warranty, materials) so your bot can answer instantly.
          </div>
          <button class="btn-pill btn-pill-primary" style="font-size:0.82rem;" onclick="app.toggleAddQAForm(true)">
            + Add First Question &amp; Answer
          </button>
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(qa => `
      <div class="qa-card-item">
        <div style="flex:1; min-width:0;">
          <div class="qa-question-text">Q: ${this.escapeHtml(qa.question)}</div>
          <div class="qa-answer-text">A: ${this.escapeHtml(qa.answer)}</div>
        </div>
        <button class="btn-pill btn-pill-secondary" style="font-size:0.75rem; border-color:#fecdd3; color:#e11d48; background:#fff1f2;" onclick="app.deleteQA('${qa.id}')">
          Delete
        </button>
      </div>
    `).join('');
  },

  toggleAddQAForm(show) {
    const form = document.getElementById('form-add-qa');
    if (!form) return;
    if (show === undefined) {
      form.style.display = form.style.display === 'none' ? 'block' : 'none';
    } else {
      form.style.display = show ? 'block' : 'none';
    }
    if (form.style.display === 'block') {
      const qInput = document.getElementById('input-new-question');
      if (qInput) qInput.focus();
    }
  },

  async saveNewQA() {
    const qInput = document.getElementById('input-new-question');
    const aInput = document.getElementById('input-new-answer');
    const question = qInput ? qInput.value.trim() : '';
    const answer = aInput ? aInput.value.trim() : '';

    if (!question || !answer) {
      alert('Please enter both a question and an answer.');
      return;
    }

    try {
      const res = await fetch(`/api/bots/${this.currentDetailBotId}/qa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, answer })
      });
      const data = await res.json();
      if (data.success) {
        const bot = this.bots.find(b => b.id === this.currentDetailBotId);
        if (bot) {
          if (!bot.custom_qa) bot.custom_qa = [];
          bot.custom_qa.push(data.qa || { id: `qa-${Date.now()}`, question, answer });
          this.syncBotToLocalStorage(bot);
        }
        if (qInput) qInput.value = '';
        if (aInput) aInput.value = '';
        this.toggleAddQAForm(false);
        this.loadBotDetail(this.currentDetailBotId);
      }
    } catch (e) {
      console.error(e);
      alert('Error saving Q&A.');
    }
  },

  async deleteQA(qaId) {
    if (!confirm('Are you sure you want to remove this Q&A from this bot?')) return;
    try {
      await fetch(`/api/bots/${this.currentDetailBotId}/qa/${qaId}`, { method: 'DELETE' });
      const bot = this.bots.find(b => b.id === this.currentDetailBotId);
      if (bot && bot.custom_qa) {
        bot.custom_qa = bot.custom_qa.filter(q => q.id !== qaId);
        this.syncBotToLocalStorage(bot);
      }
      this.loadBotDetail(this.currentDetailBotId);
    } catch (e) {
      console.error(e);
    }
  },

  // 3. Restock Requests Renderer
  renderRestockTable(bot) {
    const tbody = document.getElementById('detail-restock-tbody');
    if (!tbody) return;

    const list = bot.restock_requests || [];
    if (list.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; padding:3rem; color:var(--text-muted);">
            No restock requests yet. When customers query out-of-stock items, the bot registers their inquiry here.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = list.map(r => {
      const timeStr = r.requested_at ? new Date(r.requested_at).toLocaleDateString() : 'Today';
      return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--text-primary);">${this.escapeHtml(r.product_title || r.sku)}</div>
            <div style="font-size:0.75rem; color:var(--text-muted); font-family:var(--font-mono);">SKU: ${this.escapeHtml(r.sku)}</div>
          </td>
          <td>${this.escapeHtml(r.customer_email || 'guest@store.com')}</td>
          <td>
            <span class="brand-badge tabular-nums" style="background:#f3e8ff; color:#7e22ce; border-color:#e9d5ff; display:inline-flex; align-items:center; gap:5px;">
              ${this.svgIcon('flame')} ${r.count || 1} Shoppers
            </span>
          </td>
          <td style="font-size:0.8rem; color:var(--text-secondary);">${timeStr}</td>
          <td>
            <span class="brand-badge" style="background:#fff1f2; color:#e11d48; border-color:#fecdd3;">
              Out of Stock
            </span>
          </td>
          <td>
            <button class="btn-pill btn-pill-secondary" style="font-size:0.75rem;" onclick="alert('Notification alert sent to inventory manager for ${this.escapeHtml(r.product_title)}!')">
              Notify Warehouse
            </button>
          </td>
        </tr>
      `;
    }).join('');
  },

  // 4. Products & Website Knowledge Renderer
  renderProductsCatalogPane(bot) {
    const container = document.getElementById('detail-products-content');
    if (!container) return;

    const products = Array.isArray(bot.products) ? bot.products : [];
    const totalInv = products.reduce((sum, p) => sum + (Number(p.inventory_size ?? p.stock_qty) || 0), 0);
    const isCustom = !(bot.store_type || '').includes('Shopify') && !(bot.store_type || '').includes('WordPress');
    const accessGranted = Boolean(bot.website_access && bot.website_access.authorized);

    container.innerHTML = `
      <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.5rem; margin-bottom:1.5rem;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-bottom:1rem;">
          <div>
            <h3 style="font-size:1.1rem; color:var(--text-primary); font-weight:700; margin:0 0 0.25rem;">Storefront Website &amp; Synced Product Catalog</h3>
            <div style="font-size:0.82rem; color:var(--text-secondary);">
              Connected Website: <strong>${this.escapeHtml(bot.website_url || 'Not scanned yet')}</strong>
              &bull; <span class="tabular-nums"><strong>${products.length}</strong> Products</span>
              &bull; <span class="tabular-nums"><strong>${totalInv}</strong> Total Inventory Units</span>
            </div>
          </div>
          ${isCustom ? (accessGranted
            ? '<span class="brand-badge" style="color:#059669; background:#ecfdf5; border-color:#a7f3d0;">Custom Website Access Verified</span>'
            : '<span class="brand-badge" style="color:#b45309; background:#fffbeb; border-color:#fde68a;">Custom Website Access Required First</span>')
          : '<span class="brand-badge">Auto Product &amp; Inventory Sync Enabled</span>'}
        </div>

        <div class="wizard-two-col-grid" style="margin-bottom:0.75rem;">
          <div>
            <label class="auth-label">Store Website URL</label>
            <input type="url" id="detail-rescan-url" class="auth-input" value="${this.escapeHtml(bot.website_url || '')}" placeholder="https://yourstore.com">
          </div>
          <div>
            <label class="auth-label">${isCustom ? 'Custom Access Key / Products Endpoint (Required First)' : 'Optional Store API Key'}</label>
            <input type="text" id="detail-rescan-key" class="auth-input" value="${this.escapeHtml((bot.website_access && bot.website_access.products_endpoint) || '')}" placeholder="${isCustom ? 'https://yourstore.com/api/products or bearer key' : 'Optional access token'}">
          </div>
        </div>
        <div style="display:flex; gap:0.65rem; flex-wrap:wrap; align-items:center;">
          <button type="button" class="btn-pill btn-pill-primary" style="font-size:0.8rem;" onclick="app.rescanBotWebsite('${bot.id}')">
            ${isCustom ? 'Verify Access &amp; Import Products' : 'Scan Website &amp; Refresh Products'}
          </button>
          <span id="detail-rescan-status" style="font-size:0.8rem; color:var(--text-secondary);"></span>
        </div>
      </div>

      ${products.length === 0 ? `
        <div style="background:var(--bg-card); border:1px dashed var(--border-color); border-radius:var(--radius-md); padding:2.5rem 1.5rem; text-align:center;">
          <div style="font-weight:700; color:var(--text-primary); font-size:1rem; margin-bottom:0.25rem;">No Website Products Synced Yet</div>
          <div style="font-size:0.84rem; color:var(--text-muted); max-width:460px; margin:0 auto;">
            Scan your website above, or paste your Shopify / WordPress integration code into your storefront to automatically import every product detail and inventory size.
          </div>
        </div>
      ` : `
        <div class="restock-table-wrap">
          <table class="restock-table">
            <thead>
              <tr>
                <th>Product Title &amp; Details</th>
                <th>SKU</th>
                <th>Price</th>
                <th>Inventory Size</th>
                <th>Variants / Sizes</th>
              </tr>
            </thead>
            <tbody>
              ${products.map(p => {
                const qty = Number(p.inventory_size ?? p.stock_qty) || 0;
                const vars = Array.isArray(p.variants) && p.variants.length > 0
                  ? p.variants.map(v => `${this.escapeHtml(v.title)}${v.inventory_size !== undefined ? ` (${v.inventory_size})` : ''}`).join(', ')
                  : 'Standard';
                return `
                  <tr>
                    <td>
                      <div style="font-weight:700; color:var(--text-primary);">${this.escapeHtml(p.title)}</div>
                      ${p.description ? `<div style="font-size:0.75rem; color:var(--text-muted); max-width:340px;">${this.escapeHtml(p.description.slice(0, 120))}</div>` : ''}
                    </td>
                    <td><code>${this.escapeHtml(p.sku)}</code></td>
                    <td class="tabular-nums">$${Number(p.price || 0).toFixed(2)}</td>
                    <td><span class="brand-badge tabular-nums" style="${qty > 0 ? 'color:#059669;background:#ecfdf5;border-color:#a7f3d0;' : 'color:#e11d48;background:#fff1f2;border-color:#fecdd3;'}">${qty} units</span></td>
                    <td style="font-size:0.78rem; color:var(--text-secondary);">${vars}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;
  },

  async rescanBotWebsite(botId) {
    const bot = this.bots.find(b => b.id === botId);
    const urlInput = document.getElementById('detail-rescan-url');
    const keyInput = document.getElementById('detail-rescan-key');
    const statusEl = document.getElementById('detail-rescan-status');
    const rawUrl = (urlInput && urlInput.value.trim()) || '';
    const extraVal = (keyInput && keyInput.value.trim()) || '';
    const isEndpoint = /^https?:\/\//i.test(extraVal);
    const isCustom = bot && !(bot.store_type || '').includes('Shopify') && !(bot.store_type || '').includes('WordPress');

    if (!rawUrl) {
      alert('Please enter your website URL first.');
      return;
    }
    if (isCustom && !extraVal) {
      alert('Custom websites require access credentials or a products endpoint first to fetch your catalog.');
      return;
    }

    if (statusEl) statusEl.textContent = 'Scanning website catalog & inventory sizes...';
    try {
      const scanRes = await fetch('/api/bots/scan-website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: rawUrl,
          platform: (bot && bot.store_type) || 'Custom Web & API',
          products_endpoint: isEndpoint ? extraVal : '',
          access_token: !isEndpoint ? extraVal : '',
          access_granted: Boolean(extraVal || !isCustom)
        })
      });
      const scanData = await scanRes.json();
      if (!scanRes.ok || !scanData.success) {
        if (statusEl) statusEl.textContent = scanData.error || 'Could not scan website.';
        return;
      }

      const syncRes = await fetch(`/api/bots/${botId}/sync-products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          website_url: scanData.website_url || rawUrl,
          products: scanData.products || [],
          website_access: {
            authorized: Boolean(scanData.access_verified),
            store_url: scanData.website_url || rawUrl,
            products_endpoint: isEndpoint ? extraVal : '',
            verified_at: new Date().toISOString()
          }
        })
      });
      const syncData = await syncRes.json();
      if (syncData.success && bot) {
        bot.website_url = scanData.website_url || rawUrl;
        bot.products = syncData.products || [];
        bot.website_access = { authorized: Boolean(scanData.access_verified), store_url: bot.website_url, verified_at: new Date().toISOString() };
        this.syncBotToLocalStorage(bot);
      }
      if (statusEl) statusEl.textContent = scanData.message || 'Catalog synced!';
      this.loadBotDetail(botId);
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Error connecting to website scanner.';
    }
  },

  buildShopifyIntegrationCode(serverUrl, botId, botName = 'Store Bot') {
    return [
      `<!-- MindChat Bot + Auto Product & Inventory Size Sync (${botName}) -->`,
      `<script>`,
      `  window.__mindchatShopifyCatalog = [`,
      `    {% for product in collections.all.products limit: 100 %}`,
      `    {`,
      `      sku: {{ product.selected_or_first_available_variant.sku | default: product.handle | json }},`,
      `      title: {{ product.title | json }},`,
      `      price: {{ product.price | divided_by: 100.0 }},`,
      `      category: {{ product.type | default: "Shopify Catalog" | json }},`,
      `      description: {{ product.description | strip_html | truncate: 280 | json }},`,
      `      url: {{ product.url | json }},`,
      `      in_stock: {{ product.available | json }},`,
      `      variants: [{% for v in product.variants %}{ title: {{ v.title | json }}, sku: {{ v.sku | json }}, price: {{ v.price | divided_by: 100.0 }}, inventory_size: {{ v.inventory_quantity | default: 0 }}, in_stock: {{ v.available | json }} }{% unless forloop.last %},{% endunless %}{% endfor %}]`,
      `    }{% unless forloop.last %},{% endunless %}`,
      `    {% endfor %}`,
      `  ];`,
      `  (function(){`,
      `    try {`,
      `      if (window.__mindchatShopifyCatalog.length && !sessionStorage.getItem('mc_cat_${botId}')) {`,
      `        sessionStorage.setItem('mc_cat_${botId}', '1');`,
      `        fetch('${serverUrl}/api/bots/${botId}/sync-products', { method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'}, body:JSON.stringify({ website_url: location.origin, products: window.__mindchatShopifyCatalog }) }).catch(function(){});`,
      `      }`,
      `    } catch(e) {}`,
      `  })();`,
      `<\/script>`,
      `<script src="${serverUrl}/widget.js"`,
      `  data-server="${serverUrl}"`,
      `  data-bot-id="${botId}"`,
      `  data-source="Shopify Storefront"`,
      `  data-customer-email="{{ customer.email }}"`,
      `  data-customer-name="{{ customer.name }}"`,
      `  async><\/script>`
    ].join('\n');
  },

  buildWordPressIntegrationCode(serverUrl, botId, botName = 'Store Bot') {
    return [
      `// MindChat Bot + Auto WooCommerce Product & Inventory Size Sync (${botName})`,
      `add_action('wp_footer', function() { ?>`,
      `  <script src="${serverUrl}/widget.js"`,
      `          data-server="${serverUrl}"`,
      `          data-bot-id="${botId}"`,
      `          data-source="WordPress / WooCommerce" async><\/script>`,
      `<?php });`,
      ``,
      `function mindchat_sync_wc_products_${botId.replace(/[^a-z0-9]/gi, '_')}() {`,
      `  if (!function_exists('wc_get_products')) return;`,
      `  $items = array();`,
      `  foreach (wc_get_products(array('status' => 'publish', 'limit' => 250)) as $p) {`,
      `    $qty = $p->get_stock_quantity();`,
      `    $inv = ($qty !== null) ? intval($qty) : ($p->is_in_stock() ? 25 : 0);`,
      `    $items[] = array('sku' => $p->get_sku() ?: ('WC-' . $p->get_id()), 'title' => $p->get_name(), 'price' => floatval($p->get_price()), 'inventory_size' => $inv, 'stock_qty' => $inv, 'in_stock' => $p->is_in_stock(), 'description' => wp_strip_all_tags($p->get_short_description()), 'url' => get_permalink($p->get_id()));`,
      `  }`,
      `  wp_remote_post('${serverUrl}/api/bots/${botId}/sync-products', array('blocking' => false, 'headers' => array('Content-Type' => 'application/json'), 'body' => wp_json_encode(array('website_url' => home_url('/'), 'products' => $items))));`,
      `}`,
      `add_action('woocommerce_update_product', 'mindchat_sync_wc_products_${botId.replace(/[^a-z0-9]/gi, '_')}');`,
      `add_action('woocommerce_product_set_stock', 'mindchat_sync_wc_products_${botId.replace(/[^a-z0-9]/gi, '_')}');`
    ].join('\n');
  },

  // 5. Platform Integration Guide Renderer
  renderIntegrationGuide(bot) {
    const container = document.getElementById('detail-integration-content');
    if (!container) return;

    const serverUrl = window.location.origin;
    const isShopify = (bot.store_type || '').includes('Shopify');
    const isWp = (bot.store_type || '').includes('WordPress');

    if (isShopify) {
      container.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.75rem; margin-bottom:1.5rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
            <div style="font-weight:700; font-size:1.05rem; color:var(--text-primary); display:inline-flex; align-items:center; gap:8px;">${this.svgIcon('bag')} Shopify theme.liquid Integration</div>
            <span class="brand-badge">Webhooks &amp; Inventory Sync Active</span>
          </div>

          <p style="font-size:0.86rem; color:var(--text-secondary); line-height:1.6; margin-bottom:1.5rem;">
            Your bot is linked to your Shopify Storefront. It automatically checks inventory levels, verifies customer order numbers, and tracks live FedEx/DHL shipments directly against your store database with <strong>0% AI hallucinations</strong>.
          </p>

          <!-- Step-by-Step Instructions -->
          <div style="margin-bottom:1.5rem;">
            <div style="font-weight:700; font-size:0.92rem; color:var(--text-primary); margin-bottom:0.75rem; display:inline-flex; align-items:center; gap:7px;">
              ${this.svgIcon('clipboard')} Step-by-Step Plugin Guide for Shopify
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">1</div>
              <div class="step-content">
                Open your <strong>Shopify Admin</strong> dashboard and go to <strong>Online Store → Themes</strong>.
              </div>
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">2</div>
              <div class="step-content">
                Next to your active theme, click the <strong>&quot;...&quot;</strong> (Actions) button and select <strong>Edit code</strong>.
              </div>
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">3</div>
              <div class="step-content">
                In the left file navigator under <strong>Layout</strong>, click to open <code>theme.liquid</code>.
              </div>
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">4</div>
              <div class="step-content">
                Scroll to the bottom of <code>theme.liquid</code> and paste the snippet below right above the closing <code>&lt;/body&gt;</code> tag:
              </div>
            </div>
          </div>

          <!-- Code Snippet -->
          <div class="code-header-bar">
            <span>Shopify theme.liquid (Widget + Auto Product &amp; Inventory Size Sync)</span>
            <button class="btn-copy-mini" onclick="app.copyCode('detail-shopify-code')">Copy Snippet</button>
          </div>
          <div class="code-box" id="detail-shopify-code" style="margin-top:0;">${this.escapeHtml(this.buildShopifyIntegrationCode(serverUrl, bot.id, bot.name))}</div>

          <!-- Step 5 & 6 -->
          <div style="margin-top:1.25rem;">
            <div class="instruction-step">
              <div class="step-num-badge">5</div>
              <div class="step-content">
                <strong>Real-Time Order & Inventory Sync:</strong> In Shopify Admin, navigate to <strong>Settings → Notifications → Webhooks</strong>. Click <strong>Create webhook</strong>, select Event: <code>orders/create</code>, and paste your webhook endpoint URL:
                <div style="margin-top:0.35rem; font-family:var(--font-mono); font-size:0.75rem; color:var(--finch-blue); background:var(--bg-ice); padding:0.4rem 0.75rem; border-radius:4px; border:1px solid rgba(0,33,255,0.15); overflow-wrap:anywhere; word-break:break-all; max-width:100%; box-sizing:border-box;">
                  ${serverUrl}/api/integrations/shopify/webhook
                </div>
              </div>
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">6</div>
              <div class="step-content">
                Click <strong>Save</strong> in Shopify. The bot widget is now live on your storefront! When shoppers ask about order numbers or stock, it verifies your database and replies in under 50ms.
              </div>
            </div>
          </div>

          <!-- Connection Keys & Direct DB Explanation -->
          <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:8px; padding:1.25rem; margin-top:1.5rem;">
            <div style="font-weight:700; font-size:0.88rem; color:var(--text-primary); margin-bottom:0.75rem; display:inline-flex; align-items:center; gap:7px;">
              ${this.svgIcon('key')} Connection Keys &amp; Database Direct Query Routing
            </div>
            <div class="conn-keys-grid">
              <div>
                <span style="color:var(--text-muted); display:block;">Bot ID:</span>
                <code style="color:var(--finch-blue);">${bot.id}</code>
              </div>
              <div>
                <span style="color:var(--text-muted); display:block;">Orders Database Table:</span>
                <span style="color:var(--text-primary); font-weight:600;">Live Shopify Orders Sync</span>
              </div>
              <div>
                <span style="color:var(--text-muted); display:block;">Inventory Query Method:</span>
                <span style="color:var(--text-primary); font-weight:600;">Sub-50ms Exact Match</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (isWp) {
      container.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.75rem; margin-bottom:1.5rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
            <div style="font-weight:700; font-size:1.05rem; color:var(--text-primary); display:inline-flex; align-items:center; gap:8px;">${this.svgIcon('globe')} WordPress / WooCommerce Integration</div>
            <span class="brand-badge">WooCommerce Webhook Sync Active</span>
          </div>

          <p style="font-size:0.86rem; color:var(--text-secondary); line-height:1.6; margin-bottom:1.5rem;">
            Your bot is connected to WooCommerce. It executes direct SQL/REST lookups against orders, stock levels, and promotional discount codes with <strong>0% AI hallucinations</strong>.
          </p>

          <!-- 1-Click Official Plugin Download Card -->
          <div class="wp-plugin-card">
            <div class="wp-plugin-card-header">
              <div style="display:flex; align-items:center; gap:14px;">
                <div class="wp-plugin-icon">${this.svgIcon('plug')}</div>
                <div>
                  <div style="font-weight:800; font-size:1.1rem; color:var(--text-primary);">MindChat WordPress &amp; WooCommerce Plugin</div>
                  <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:2px;">Pre-configured for "${this.escapeHtml(bot.name)}" (ID: <code>${bot.id}</code>) &bull; Zero Coding Needed</div>
                </div>
              </div>
              <a href="/downloads/mindchat-wordpress.zip" download="mindchat-wordpress.zip" class="btn-pill btn-pill-primary" style="white-space:nowrap; text-decoration:none;">
                ⬇️ Download Plugin (.zip)
              </a>
            </div>

            <div style="font-size:0.88rem; font-weight:700; color:var(--text-primary); margin-bottom:0.85rem;">
              Quick 3-Step Setup in WordPress:
            </div>
            <div class="instruction-step">
              <div class="step-num-badge">1</div>
              <div class="step-content">Click <strong>Download Plugin (.zip)</strong> above to save <code>mindchat-wordpress.zip</code>.</div>
            </div>
            <div class="instruction-step">
              <div class="step-num-badge">2</div>
              <div class="step-content">In your WordPress Admin, go to <strong>Plugins → Add New → Upload Plugin</strong>, select the zip file, and click <strong>Activate</strong>.</div>
            </div>
            <div class="instruction-step">
              <div class="step-num-badge">3</div>
              <div class="step-content">Go to <strong>Settings → MindChat Bot</strong>. Enter Bot ID: <span class="wp-copy-code">${bot.id}</span> and Server URL: <span class="wp-copy-code">${serverUrl}</span>. Save changes and your bot is instantly live!</div>
            </div>
          </div>

          <!-- Alternative: Manual PHP Functions Method -->
          <details style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.25rem; margin-bottom:1.5rem; cursor:pointer;">
            <summary style="font-weight:700; font-size:0.88rem; color:var(--text-secondary);">
              ▸ Or integrate manually via theme functions.php (For Developers)
            </summary>
            <div style="margin-top:1rem;">
              <div class="instruction-step">
                <div class="step-num-badge">1</div>
                <div class="step-content">Open your theme's <code>functions.php</code> file and paste the snippet below:</div>
              </div>
              <div class="code-header-bar">
                <span>functions.php (Widget + Auto Product &amp; Inventory Size Sync)</span>
                <button class="btn-copy-mini" onclick="app.copyCode('detail-wp-code')">Copy PHP Snippet</button>
              </div>
              <div class="code-box" id="detail-wp-code" style="margin-top:0;">${this.escapeHtml(this.buildWordPressIntegrationCode(serverUrl, bot.id, bot.name))}</div>
            </div>
          </details>

          <!-- Step 5 & 6 -->
          <div style="margin-top:1.25rem;">
            <div class="instruction-step">
              <div class="step-num-badge">5</div>
              <div class="step-content">
                <strong>WooCommerce Database Webhook Sync:</strong> In WP-Admin, navigate to <strong>WooCommerce → Settings → Advanced → Webhooks</strong>. Click <strong>Add webhook</strong>, set Status: <code>Active</code>, Topic: <code>Order created</code>, and Delivery URL:
                <div style="margin-top:0.35rem; font-family:var(--font-mono); font-size:0.75rem; color:var(--finch-blue); background:var(--bg-ice); padding:0.4rem 0.75rem; border-radius:4px; border:1px solid rgba(0,33,255,0.15); overflow-wrap:anywhere; word-break:break-all; max-width:100%; box-sizing:border-box;">
                  ${serverUrl}/api/integrations/woocommerce/webhook
                </div>
              </div>
            </div>

            <div class="instruction-step">
              <div class="step-num-badge">6</div>
              <div class="step-content">
                Click <strong>Save Webhook</strong>. Your WordPress bot is ready to check orders, inventory, and promotions in real time!
              </div>
            </div>
          </div>

          <!-- Connection Keys -->
          <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:8px; padding:1.25rem; margin-top:1.5rem;">
            <div style="font-weight:700; font-size:0.88rem; color:var(--text-primary); margin-bottom:0.75rem; display:inline-flex; align-items:center; gap:7px;">
              ${this.svgIcon('key')} Connection Keys &amp; Database Sync Details
            </div>
            <div class="conn-keys-grid">
              <div>
                <span style="color:var(--text-muted); display:block;">Bot ID:</span>
                <code style="color:var(--finch-blue);">${bot.id}</code>
              </div>
              <div>
                <span style="color:var(--text-muted); display:block;">WooCommerce Orders:</span>
                <span style="color:var(--text-primary); font-weight:600;">Direct Webhook &amp; DB Hook</span>
              </div>
              <div>
                <span style="color:var(--text-muted); display:block;">Product Catalog:</span>
                <span style="color:var(--text-primary); font-weight:600;">Real-time Stock Querying</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } else {
      const dbConfig = bot.db_config || {};
      container.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.75rem; margin-bottom:1.5rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
            <div style="font-weight:700; font-size:1.05rem; color:var(--text-primary); display:inline-flex; align-items:center; gap:8px;">${this.svgIcon('code')} Custom Website &amp; Database Access</div>
            <span class="brand-badge">Direct DB Queries Enabled</span>
          </div>

          <p style="font-size:0.86rem; color:var(--text-secondary); line-height:1.6; margin-bottom:1.5rem;">
            Plug into custom HTML websites, React, Vue, Next.js, or query the bot directly via REST API with your database credentials.
          </p>

          <!-- Database Configuration Cards -->
          <div class="conn-keys-grid" style="margin-bottom:1.5rem;">
            <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:6px; padding:0.85rem; min-width:0;">
              <div style="font-size:0.75rem; color:var(--text-muted);">Database Type</div>
              <div style="font-weight:700; color:var(--text-primary); font-size:0.9rem; margin-top:2px;">${this.escapeHtml(dbConfig.db_type || 'Custom PostgreSQL / MySQL')}</div>
            </div>
            <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:6px; padding:0.85rem; min-width:0;">
              <div style="font-size:0.75rem; color:var(--text-muted);">Database Endpoint</div>
              <div style="font-weight:700; color:var(--text-primary); font-size:0.9rem; margin-top:2px; overflow-wrap:anywhere;">${this.escapeHtml(dbConfig.endpoint || serverUrl + '/api/database')}</div>
            </div>
            <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:6px; padding:0.85rem; min-width:0;">
              <div style="font-size:0.75rem; color:var(--text-muted);">Access Token</div>
              <div style="font-weight:700; color:var(--text-primary); font-size:0.9rem; margin-top:2px; font-family:var(--font-mono); overflow-wrap:anywhere;">${this.escapeHtml(dbConfig.api_key || 'rm_live_key_' + bot.id.substring(0, 8))}</div>
            </div>
          </div>

          <!-- Step-by-Step Instructions -->
          <div style="margin-bottom:1.5rem;">
            <div style="font-weight:700; font-size:0.92rem; color:var(--text-primary); margin-bottom:0.75rem; display:inline-flex; align-items:center; gap:7px;">
              ${this.svgIcon('clipboard')} Step-by-Step Option 1: Universal HTML Script Embed
            </div>
            <div class="instruction-step">
              <div class="step-num-badge">1</div>
              <div class="step-content">
                Copy the script tag below and paste it before the closing <code>&lt;/body&gt;</code> tag on any webpage:
              </div>
            </div>
          </div>

          <div class="code-header-bar">
            <span>HTML Embed Tag</span>
            <button class="btn-copy-mini" onclick="app.copyCode('detail-custom-code')">Copy Script</button>
          </div>
          <div class="code-box" id="detail-custom-code" style="margin-top:0;">&lt;script src="${serverUrl}/widget.js" 
  data-server="${serverUrl}" 
  data-bot-id="${bot.id}" 
  data-theme="black" 
  async&gt;&lt;/script&gt;
&lt;script&gt;
  // Sync your Custom Website products &amp; inventory sizes after authorizing website access
  fetch('${(bot.website_access && bot.website_access.products_endpoint) || '/api/products'}')
    .then(r =&gt; r.json())
    .then(d =&gt; fetch('${serverUrl}/api/bots/${bot.id}/sync-products', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ website_url: location.origin, products: d.products || d || [] })
    })).catch(() =&gt; {});
&lt;/script&gt;</div>

          <div style="margin:2rem 0 0.75rem;">
            <div style="font-weight:700; font-size:0.92rem; color:var(--text-primary); margin-bottom:0.75rem; display:inline-flex; align-items:center; gap:7px;">
              ${this.svgIcon('clipboard')} Step-by-Step Option 2: Direct REST API Access
            </div>
            <div class="instruction-step">
              <div class="step-num-badge">2</div>
              <div class="step-content">
                Send a <code>POST</code> request to <code>${serverUrl}/api/chat/message</code> with your <code>botId</code>:
              </div>
            </div>
          </div>

          <div class="code-header-bar">
            <span>Terminal (cURL)</span>
            <button class="btn-copy-mini" onclick="app.copyCode('detail-custom-curl')">Copy cURL</button>
          </div>
          <div class="code-box" id="detail-custom-curl" style="margin-top:0; font-size:0.75rem;">curl -X POST ${serverUrl}/api/chat/message \\
  -H "Content-Type: application/json" \\
  -d '{
    "botId": "${bot.id}",
    "message": "Where is order #1042?",
    "customer": { "name": "Jane Doe", "email": "jane@example.com" }
  }'</div>
        </div>
      `;
    }

    // Append Complete Interactive Chat UI + Bot API Code Generator for ALL platforms
    container.innerHTML += this.renderUiApiGeneratorCard(bot);
    this.updateUiApiGenerator();
  },

  uiGenConfig: {
    format: 'html',
    title: '',
    color: '#0021ff',
    position: 'bottom-right',
    greeting: 'Hi! 👋 Ask me about order tracking, stock availability, returns, or store FAQs.'
  },

  renderUiApiGeneratorCard(bot) {
    const title = this.escapeHtml(bot.name || 'Store Support Bot');
    const cfg = this.uiGenConfig;
    const defaultFormat = (bot.store_type || '').includes('Shopify')
      ? 'shopify'
      : ((bot.store_type || '').includes('WordPress') ? 'wordpress' : 'html');
    cfg.format = defaultFormat;
    cfg.title = bot.name || 'Store Support Bot';

    return `
      <div class="ui-gen-card" id="ui-api-gen-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
          <div>
            <div style="font-weight:800; font-size:1.12rem; color:var(--text-primary); display:inline-flex; align-items:center; gap:8px;">
              ${this.svgIcon('sparkles')} Complete Bot UI + Live API Code Generator
            </div>
            <div style="font-size:0.84rem; color:var(--text-secondary); margin-top:2px;">
              Generates both the ready-to-use <strong>Chat Widget UI</strong> and live <strong>Bot API connection</strong> (<code>${bot.id}</code>) for Shopify, WordPress, React, or any HTML website.
            </div>
          </div>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
            <button type="button" class="btn-pill btn-pill-secondary" style="font-size:0.78rem; padding:0.45rem 0.9rem; display:inline-flex; align-items:center; gap:6px;" onclick="app.openHostedUiPreview()">
              ${this.svgIcon('globe')} Open Live Hosted Preview
            </button>
            <button type="button" class="btn-pill btn-pill-secondary" style="font-size:0.78rem; padding:0.45rem 0.9rem; display:inline-flex; align-items:center; gap:6px;" onclick="app.downloadUiHtmlFile()">
              ${this.svgIcon('download')} Download UI + API (.html)
            </button>
            <button type="button" class="btn-pill btn-pill-primary" style="font-size:0.78rem; padding:0.45rem 0.95rem; display:inline-flex; align-items:center; gap:6px;" onclick="app.copyCode('ui-gen-code-output')">
              ${this.svgIcon('copy')} Copy UI + API Code
            </button>
          </div>
        </div>

        <!-- Customization Controls -->
        <div class="ui-gen-controls">
          <div>
            <label class="auth-label" style="font-size:0.72rem;">Bot UI Header Title</label>
            <input type="text" id="ui-gen-title" class="auth-input" value="${title}" oninput="app.updateUiApiGenerator()">
          </div>
          <div>
            <label class="auth-label" style="font-size:0.72rem;">Welcome Greeting</label>
            <input type="text" id="ui-gen-greeting" class="auth-input" value="${this.escapeHtml(cfg.greeting)}" oninput="app.updateUiApiGenerator()">
          </div>
          <div>
            <label class="auth-label" style="font-size:0.72rem;">Position</label>
            <select id="ui-gen-position" class="auth-input" onchange="app.updateUiApiGenerator()">
              <option value="bottom-right" selected>Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
            </select>
          </div>
          <div>
            <label class="auth-label" style="font-size:0.72rem;">Brand Accent Color</label>
            <div class="ui-color-swatches">
              <button type="button" class="ui-color-dot" style="background:#0021ff;" title="Royal Blue" onclick="app.setUiGenColor('#0021ff')"></button>
              <button type="button" class="ui-color-dot" style="background:#10b981;" title="Emerald" onclick="app.setUiGenColor('#10b981')"></button>
              <button type="button" class="ui-color-dot" style="background:#7c3aed;" title="Violet" onclick="app.setUiGenColor('#7c3aed')"></button>
              <button type="button" class="ui-color-dot" style="background:#101820;" title="Obsidian" onclick="app.setUiGenColor('#101820')"></button>
              <input type="color" id="ui-gen-color" value="#0021ff" style="width:28px; height:24px; border:none; background:none; cursor:pointer;" onchange="app.setUiGenColor(this.value)">
            </div>
          </div>
        </div>

        <!-- 2-Column Builder & Live Preview -->
        <div class="ui-gen-workspace">
          <div>
            <div class="api-snippet-tabs" id="ui-gen-format-tabs" style="flex-wrap:wrap;">
              <button type="button" class="api-tab-pill ${defaultFormat === 'html' ? 'active' : ''}" onclick="app.switchUiGenFormat('html', this)">Full UI + API (HTML/JS)</button>
              <button type="button" class="api-tab-pill ${defaultFormat === 'shopify' ? 'active' : ''}" onclick="app.switchUiGenFormat('shopify', this)">Shopify UI + API</button>
              <button type="button" class="api-tab-pill ${defaultFormat === 'wordpress' ? 'active' : ''}" onclick="app.switchUiGenFormat('wordpress', this)">WordPress UI + API</button>
              <button type="button" class="api-tab-pill" onclick="app.switchUiGenFormat('react', this)">React / Next.js UI</button>
              <button type="button" class="api-tab-pill" onclick="app.switchUiGenFormat('script', this)">1-Line Widget Tag</button>
            </div>

            <div class="code-header-bar">
              <span id="ui-gen-filename">mindchat-ui-api.html</span>
              <button type="button" class="btn-copy-mini" onclick="app.copyCode('ui-gen-code-output')">Copy Code</button>
            </div>
            <pre class="code-box" id="ui-gen-code-output" style="margin-top:0; border-top-left-radius:0; border-top-right-radius:0; height:320px; overflow:auto; white-space:pre; font-size:0.72rem; line-height:1.45;"></pre>
          </div>

          <!-- Live Interactive Preview -->
          <div class="ui-preview-panel">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
              <span style="font-size:0.75rem; font-weight:700; color:var(--finch-blue); text-transform:uppercase; letter-spacing:0.05em;">Live UI + API Preview</span>
              <span style="font-size:0.7rem; color:#047857; font-weight:600;">● Connected: ${bot.id}</span>
            </div>

            <div class="ui-preview-box">
              <div class="ui-preview-head">
                <div style="display:flex; align-items:center; gap:0.55rem;">
                  <div id="ui-prev-avatar" style="width:30px; height:30px; border-radius:8px; background:#0021ff; color:#fff; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.85rem;">M</div>
                  <div>
                    <div id="ui-prev-title" style="font-weight:700; font-size:0.85rem; color:#101820;">${title}</div>
                    <div style="font-size:0.68rem; color:#059669; font-weight:600;">● Zero-AI Live Database Bot</div>
                  </div>
                </div>
                <span style="font-size:0.72rem; color:#64748b;" id="ui-prev-pos-tag">Bottom Right</span>
              </div>

              <div class="ui-preview-body" id="ui-prev-messages">
                <div class="ui-preview-msg bot" id="ui-prev-greeting">${this.escapeHtml(cfg.greeting)}</div>
              </div>

              <form class="ui-preview-foot" onsubmit="app.testUiPreviewSend(event)">
                <input type="text" id="ui-prev-input" class="auth-input" placeholder="Test live UI + API (e.g. #1042)..." style="flex:1; padding:0.45rem 0.7rem; font-size:0.78rem;">
                <button type="submit" id="ui-prev-send-btn" class="btn-pill btn-pill-primary" style="padding:0.45rem 0.9rem; font-size:0.76rem; background:#0021ff;">Send</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  setUiGenColor(color) {
    this.uiGenConfig.color = color;
    const colorInput = document.getElementById('ui-gen-color');
    if (colorInput) colorInput.value = color;
    this.updateUiApiGenerator();
  },

  switchUiGenFormat(format, btn) {
    this.uiGenConfig.format = format;
    document.querySelectorAll('#ui-gen-format-tabs .api-tab-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    this.updateUiApiGenerator();
  },

  updateUiApiGenerator() {
    const titleEl = document.getElementById('ui-gen-title');
    const greetEl = document.getElementById('ui-gen-greeting');
    const posEl = document.getElementById('ui-gen-position');
    const colorEl = document.getElementById('ui-gen-color');
    const codeEl = document.getElementById('ui-gen-code-output');
    const fileEl = document.getElementById('ui-gen-filename');
    if (!codeEl) return;

    const bot = this.bots.find(b => b.id === this.currentDetailBotId) || {
      id: this.currentDetailBotId || 'bot-default',
      name: (this.wizardData && this.wizardData.botName) || 'Store Support Bot',
      store_type: 'Custom Website'
    };

    const cfg = {
      title: (titleEl && titleEl.value.trim()) || bot.name || 'Store Support Bot',
      greeting: (greetEl && greetEl.value.trim()) || 'Hi! 👋 Ask me about order tracking, stock, or returns.',
      position: (posEl && posEl.value) || 'bottom-right',
      color: (colorEl && colorEl.value) || this.uiGenConfig.color || '#0021ff',
      format: this.uiGenConfig.format || 'html'
    };

    // Update Live Preview UI
    const prevAvatar = document.getElementById('ui-prev-avatar');
    const prevTitle = document.getElementById('ui-prev-title');
    const prevGreet = document.getElementById('ui-prev-greeting');
    const prevBtn = document.getElementById('ui-prev-send-btn');
    const prevPos = document.getElementById('ui-prev-pos-tag');
    if (prevAvatar) {
      prevAvatar.style.background = cfg.color;
      prevAvatar.textContent = cfg.title.charAt(0).toUpperCase();
    }
    if (prevTitle) prevTitle.textContent = cfg.title;
    if (prevGreet) prevGreet.textContent = cfg.greeting;
    if (prevBtn) prevBtn.style.background = cfg.color;
    if (prevPos) prevPos.textContent = cfg.position === 'bottom-left' ? 'Bottom Left' : 'Bottom Right';

    const filenames = {
      html: 'mindchat-ui-api.html (Any Website)',
      shopify: 'theme.liquid (Shopify UI + API)',
      wordpress: 'functions.php (WordPress UI + API)',
      react: 'MindChatWidget.jsx (React / Next.js)',
      script: '1-Line Embed Tag'
    };
    if (fileEl) fileEl.textContent = filenames[cfg.format] || 'mindchat-ui-api.html';

    codeEl.textContent = this.generateBotUiBundle(bot, cfg.format, cfg);
  },

  async testUiPreviewSend(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('ui-prev-input');
    const body = document.getElementById('ui-prev-messages');
    const msg = input ? input.value.trim() : '';
    if (!msg || !body) return;
    input.value = '';

    const botId = this.currentDetailBotId || this.activeBotId || 'bot-default';
    const color = (document.getElementById('ui-gen-color')?.value) || '#0021ff';

    const uDiv = document.createElement('div');
    uDiv.className = 'ui-preview-msg user';
    uDiv.style.background = color;
    uDiv.textContent = msg;
    body.appendChild(uDiv);
    body.scrollTop = body.scrollHeight;

    try {
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ botId, message: msg, source: 'Studio UI Preview' })
      });
      const data = await res.json();
      const bDiv = document.createElement('div');
      bDiv.className = 'ui-preview-msg bot';
      bDiv.innerHTML = this.formatBotHtml(data.reply);
      body.appendChild(bDiv);
      body.scrollTop = body.scrollHeight;
      this.handleWidgetChatResponse({ botId, message: msg, customer: { email: 'preview@store.com' }, response: data });
    } catch (err) {
      console.error(err);
    }
  },

  openHostedUiPreview() {
    const botId = this.currentDetailBotId || 'bot-default';
    const title = document.getElementById('ui-gen-title')?.value || 'Store Support Bot';
    const greeting = document.getElementById('ui-gen-greeting')?.value || this.uiGenConfig.greeting;
    const position = document.getElementById('ui-gen-position')?.value || 'bottom-right';
    const color = document.getElementById('ui-gen-color')?.value || this.uiGenConfig.color || '#0021ff';
    const q = new URLSearchParams({ botId, title, greeting, position, color });
    window.open(`${window.location.origin}/widget-preview.html?${q.toString()}`, '_blank');
  },

  downloadUiHtmlFile() {
    const bot = this.bots.find(b => b.id === this.currentDetailBotId) || {
      id: this.currentDetailBotId || 'bot-default',
      name: document.getElementById('ui-gen-title')?.value || 'Store Support Bot',
      store_type: 'Custom Website'
    };
    const cfg = {
      title: document.getElementById('ui-gen-title')?.value || bot.name,
      greeting: document.getElementById('ui-gen-greeting')?.value || this.uiGenConfig.greeting,
      position: document.getElementById('ui-gen-position')?.value || 'bottom-right',
      color: document.getElementById('ui-gen-color')?.value || this.uiGenConfig.color || '#0021ff'
    };
    // Always export pure standalone HTML+CSS+JS (never unrendered Liquid/PHP)
    const code = this.generateBotUiBundle(bot, 'html', cfg);
    const fullDoc = [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>MindChat Bot UI Preview</title></head>',
      '<body style="font-family:sans-serif;padding:40px;background:#f8fafc;">',
      '<h2>MindChat Live Storefront Widget Preview</h2><p>Bot ID: ' + bot.id + '</p>',
      code,
      '</body></html>'
    ].join('\n');
    const blob = new Blob([fullDoc], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mindchat-widget-${bot.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  },

  generateBotUiBundle(bot, format, cfg = {}) {
    const origin = (window.location.origin && /^https?:\/\//i.test(window.location.origin))
      ? window.location.origin
      : 'https://mind-chat-323j.vercel.app';
    const botId = (bot && bot.id) || 'bot-default';
    const title = String(cfg.title || (bot && bot.name) || 'Store Support Bot').replace(/"/g, '&quot;');
    const greeting = String(cfg.greeting || 'Hi! 👋 Ask me about your order, stock, or return policy.').replace(/"/g, '&quot;');
    const color = /^#[0-9a-fA-F]{3,8}$/.test(cfg.color || '') ? cfg.color : '#0021ff';
    const side = cfg.position === 'bottom-left' ? 'left' : 'right';

    if (format === 'script') {
      return [
        `<!-- 1-Line Complete Chat UI + Bot API (${title}) -->`,
        `<script src="${origin}/widget.js"`,
        `  data-server="${origin}"`,
        `  data-bot-id="${botId}"`,
        `  data-bot-name="${title}"`,
        `  data-primary-color="${color}"`,
        `  data-greeting="${greeting}"`,
        `  data-position="${cfg.position || 'bottom-right'}"`,
        `  async></script>`
      ].join('\n');
    }

    if (format === 'react') {
      return [
        `'use client';`,
        `import React, { useState } from 'react';`,
        ``,
        `export default function MindChatWidget({ customer = { name: 'Visitor', email: 'visitor@store.com' } }) {`,
        `  const [open, setOpen] = useState(false);`,
        `  const [convId, setConvId] = useState(null);`,
        `  const [input, setInput] = useState('');`,
        `  const [loading, setLoading] = useState(false);`,
        `  const [messages, setMessages] = useState([`,
        `    { sender: 'bot', text: ${JSON.stringify(greeting)}, quickReplies: ['Track order #1042', 'Check stock', 'Return policy'] }`,
        `  ]);`,
        ``,
        `  async function sendMessage(textToSend) {`,
        `    const msg = (textToSend || input).trim();`,
        `    if (!msg || loading) return;`,
        `    if (!textToSend) setInput('');`,
        `    setMessages((prev) => [...prev, { sender: 'user', text: msg }]);`,
        `    setLoading(true);`,
        `    try {`,
        `      const res = await fetch('${origin}/api/chat/message', {`,
        `        method: 'POST',`,
        `        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },`,
        `        body: JSON.stringify({ conversationId: convId, botId: '${botId}', message: msg, customer })`,
        `      });`,
        `      const data = await res.json();`,
        `      if (data.conversationId) setConvId(data.conversationId);`,
        `      setMessages((prev) => [...prev, { sender: 'bot', text: data.reply, quickReplies: data.quickReplies || [] }]);`,
        `    } catch (err) {`,
        `      setMessages((prev) => [...prev, { sender: 'bot', text: 'Connection error. Please try again.' }]);`,
        `    } finally {`,
        `      setLoading(false);`,
        `    }`,
        `  }`,
        ``,
        `  return (`,
        `    <div style={{ position: 'fixed', bottom: 24, ${side}: 24, zIndex: 999999, fontFamily: 'sans-serif' }}>`,
        `      {open && (`,
        `        <div style={{ width: 370, maxWidth: 'calc(100vw - 32px)', height: 520, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 18, boxShadow: '0 20px 50px rgba(0,0,0,0.12)', display: 'flex', flexDirection: 'column', overflow: 'hidden', marginBottom: 14 }}>`,
        `          <div style={{ padding: '14px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>`,
        `            <div>`,
        `              <div style={{ fontWeight: 700, fontSize: 14, color: '#101820' }}>${title}</div>`,
        `              <div style={{ fontSize: 11, color: '#059669', fontWeight: 600 }}>● Online • Instant DB Answers</div>`,
        `            </div>`,
        `            <button onClick={() => setOpen(false)} style={{ border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>&times;</button>`,
        `          </div>`,
        `          <div style={{ flex: 1, padding: 14, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>`,
        `            {messages.map((m, i) => (`,
        `              <div key={i} style={{ alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start', maxWidth: '84%', padding: '10px 13px', borderRadius: 14, fontSize: 13, background: m.sender === 'user' ? '${color}' : '#f1f5f9', color: m.sender === 'user' ? '#fff' : '#101820', whiteSpace: 'pre-wrap' }}>`,
        `                {m.text}`,
        `                {m.quickReplies && m.quickReplies.length > 0 && (`,
        `                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>`,
        `                    {m.quickReplies.map((qr, idx) => (`,
        `                      <button key={idx} onClick={() => sendMessage(qr)} style={{ fontSize: 11, padding: '4px 9px', borderRadius: 12, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>{qr}</button>`,
        `                    ))}`,
        `                  </div>`,
        `                )}`,
        `              </div>`,
        `            ))}`,
        `            {loading && <div style={{ fontSize: 12, color: '#64748b' }}>Checking database...</div>}`,
        `          </div>`,
        `          <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} style={{ padding: 10, borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', gap: 8 }}>`,
        `            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask order #, stock, or question..." style={{ flex: 1, padding: '8px 12px', borderRadius: 20, border: '1px solid #cbd5e1', fontSize: 13 }} />`,
        `            <button type="submit" style={{ background: '${color}', color: '#fff', border: 'none', borderRadius: 20, padding: '8px 16px', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Send</button>`,
        `          </form>`,
        `        </div>`,
        `      )}`,
        `      <button onClick={() => setOpen(!open)} style={{ width: 58, height: 58, borderRadius: '50%', background: '${color}', color: '#fff', border: '2px solid #fff', boxShadow: '0 10px 28px rgba(0,33,255,0.35)', fontSize: 22, cursor: 'pointer', float: '${side}' }}>💬</button>`,
        `    </div>`,
        `  );`,
        `}`
      ].join('\n');
    }

    const isShopify = format === 'shopify';
    const isWp = format === 'wordpress';
    const customerExpr = isShopify
      ? `{ name: {{ customer.name | json }}, email: {{ customer.email | json }} }`
      : (isWp
        ? `{ name: '<?php echo esc_js($mc_name); ?>', email: '<?php echo esc_js($mc_email); ?>' }`
        : `{ name: 'Store Visitor', email: 'visitor@store.com' }`);
    const sourceVal = isShopify ? 'Shopify Storefront' : (isWp ? 'WordPress / WooCommerce' : 'Custom Website');

    const htmlUiBlock = [
      `<!-- MindChat Complete Standalone UI + Bot API (${botId}) -->`,
      `<style>`,
      `  #mc-root { position:fixed; bottom:24px; ${side}:24px; z-index:999999; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }`,
      `  #mc-btn { width:58px; height:58px; border-radius:50%; border:2px solid #fff; background:${color}; color:#fff; cursor:pointer; box-shadow:0 10px 28px rgba(0,33,255,0.35); display:flex; align-items:center; justify-content:center; padding:0; }`,
      `  #mc-box { display:none; position:absolute; bottom:74px; ${side}:0; width:370px; max-width:calc(100vw - 32px); height:520px; max-height:calc(100vh - 110px); background:#fff; border:1px solid #e5e7eb; border-radius:18px; box-shadow:0 20px 55px rgba(0,0,0,0.14); flex-direction:column; overflow:hidden; }`,
      `  #mc-box.mc-open { display:flex; }`,
      `  .mc-head { padding:14px 16px; background:#f8fafc; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; }`,
      `  .mc-body { flex:1; padding:14px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; background:#fff; }`,
      `  .mc-msg { padding:10px 13px; border-radius:14px; max-width:85%; font-size:13px; line-height:1.5; overflow-wrap:anywhere; }`,
      `  .mc-msg code { background:rgba(0,33,255,0.08); color:${color}; padding:1px 5px; border-radius:4px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:0.9em; }`,
      `  .mc-bot { background:#f1f5f9; color:#101820; align-self:flex-start; border-bottom-left-radius:4px; }`,
      `  .mc-user { background:${color}; color:#fff; align-self:flex-end; border-bottom-right-radius:4px; }`,
      `  .mc-qrs { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }`,
      `  .mc-qr { font-size:11px; padding:5px 10px; border-radius:14px; border:1px solid #cbd5e1; background:#fff; color:#101820; cursor:pointer; font-weight:600; }`,
      `  .mc-foot { padding:10px 12px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; gap:8px; align-items:center; }`,
      `  #mc-in { flex:1; min-width:0; padding:9px 13px; border:1px solid #cbd5e1; border-radius:20px; font-size:13px; outline:none; color:#101820; background:#fff; }`,
      `  #mc-send { background:${color}; color:#fff; border:none; border-radius:20px; padding:9px 16px; font-weight:700; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; }`,
      `  @media (max-width: 480px) { #mc-root { bottom:12px; ${side}:12px; } #mc-btn { width:50px; height:50px; } #mc-box { position:fixed; bottom:74px; left:12px; right:12px; width:auto; max-width:none; height:min(500px, calc(100vh - 96px)); max-height:calc(100vh - 96px); border-radius:16px; } }`,
      `</style>`,
      `<div id="mc-root">`,
      `  <div id="mc-box">`,
      `    <div class="mc-head">`,
      `      <div><strong style="font-size:14px;color:#101820;">${title}</strong><div style="font-size:11px;color:#059669;font-weight:600;">Live Database Support</div></div>`,
      `      <button type="button" id="mc-close" aria-label="Close chat" style="background:none;border:none;font-size:20px;color:#64748b;cursor:pointer;line-height:1;">&times;</button>`,
      `    </div>`,
      `    <div class="mc-body" id="mc-msgs">`,
      `      <div class="mc-msg mc-bot">${greeting}`,
      `        <div class="mc-qrs">`,
      `          <button type="button" class="mc-qr" onclick="mcSend('Where is order #1042?')">Track #1042</button>`,
      `          <button type="button" class="mc-qr" onclick="mcSend('Return Policy')">Returns</button>`,
      `          <button type="button" class="mc-qr" onclick="mcSend('Active promo codes')">Promos</button>`,
      `        </div>`,
      `      </div>`,
      `    </div>`,
      `    <div class="mc-foot" id="mc-form">`,
      `      <input type="text" id="mc-in" placeholder="Type order #, product, or question..." autocomplete="off">`,
      `      <button type="button" id="mc-send">Send</button>`,
      `    </div>`,
      `  </div>`,
      `  <button type="button" id="mc-btn" title="Open Chat" aria-label="Open Chat"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></button>`,
      `</div>`,
      `<script>`,
      `(function() {`,
      `  var API = '${origin}/api/chat/message';`,
      `  var BOT_ID = '${botId}';`,
      `  var convId = null; try { convId = localStorage.getItem('mc_conv_' + BOT_ID) || null; } catch (e) {}`,
      `  var box = document.getElementById('mc-box'), msgs = document.getElementById('mc-msgs'), inp = document.getElementById('mc-in');`,
      `  document.getElementById('mc-btn').onclick = function() { box.classList.toggle('mc-open'); };`,
      `  document.getElementById('mc-close').onclick = function() { box.classList.remove('mc-open'); };`,
      `  function esc(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }`,
      `  function fmt(s) { return esc(s).replace(/\`([^\`]+)\`/g, '<code>$1</code>').replace(/\\*\\*(.*?)\\*\\*/g, '<strong>$1</strong>').replace(/\\*(.*?)\\*/g, '<em>$1</em>').replace(/\\n/g, '<br>'); }`,
      `  function addMsg(role, text, qrs) {`,
      `    var d = document.createElement('div');`,
      `    d.className = 'mc-msg ' + (role === 'user' ? 'mc-user' : 'mc-bot');`,
      `    d.innerHTML = fmt(text);`,
      `    if (qrs && qrs.length) {`,
      `      var row = document.createElement('div'); row.className = 'mc-qrs';`,
      `      qrs.forEach(function(q) { var b = document.createElement('button'); b.type='button'; b.className='mc-qr'; b.textContent=q; b.onclick=function(){ window.mcSend(q); }; row.appendChild(b); });`,
      `      d.appendChild(row);`,
      `    }`,
      `    msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight;`,
      `  }`,
      `  window.mcSend = async function(preset) {`,
      `    var text = (preset || inp.value).trim(); if (!text) return;`,
      `    if (!preset) inp.value = '';`,
      `    addMsg('user', text);`,
      `    var payload = { conversationId: convId, botId: BOT_ID, source: '${sourceVal}', message: text, customer: ${customerExpr} };`,
      `    var jsonpFallback = function(qs) {`,
      `      return new Promise(function(resolve, reject) {`,
      `        var cbName = '__mc_cb_' + Date.now() + '_' + Math.floor(Math.random() * 10000);`,
      `        var sc = document.createElement('script');`,
      `        var timer = setTimeout(function() { cleanup(); reject(new Error('Network/CORS blocked or timeout')); }, 10000);`,
      `        function cleanup() { clearTimeout(timer); try { delete window[cbName]; } catch (e) {} if (sc.parentNode) sc.parentNode.removeChild(sc); }`,
      `        window[cbName] = function(d) { cleanup(); resolve(d); };`,
      `        sc.onerror = function() { cleanup(); reject(new Error('Failed to load API endpoint')); };`,
      `        sc.src = API + '?' + qs + '&callback=' + cbName;`,
      `        (document.head || document.body || document.documentElement).appendChild(sc);`,
      `      });`,
      `    };`,
      `    var tryFetch = async function() {`,
      `      var qs = 'botId=' + encodeURIComponent(BOT_ID) + '&message=' + encodeURIComponent(text) + '&source=' + encodeURIComponent('${sourceVal}') + (convId ? '&conversationId=' + encodeURIComponent(convId) : '');`,
      `      try {`,
      `        var res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(payload) });`,
      `        return await res.json();`,
      `      } catch (postErr) {`,
      `        try {`,
      `          var resGet = await fetch(API + '?' + qs);`,
      `          return await resGet.json();`,
      `        } catch (getErr) {`,
      `          return await jsonpFallback(qs);`,
      `        }`,
      `      }`,
      `    };`,
      `    try {`,
      `      var data = await tryFetch();`,
      `      if (data && data.conversationId) { convId = data.conversationId; try { localStorage.setItem('mc_conv_' + BOT_ID, convId); } catch (se) {} }`,
      `      addMsg('bot', (data && (data.reply || data.error)) || 'Sorry, please try again.', (data && data.quickReplies) || []);`,
      `    } catch (e) { addMsg('bot', 'Connection error (' + API + '): ' + (e && e.message ? e.message : 'Server unreachable')); }`,
      `  };`,
      `  document.getElementById('mc-send').onclick = function() { window.mcSend(); };`,
      `  inp.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); window.mcSend(); } };`,
      `})();`,
      `<` + `/script>`
    ].join('\n');

    if (isWp) {
      return [
        `<?php`,
        `// Paste in your WordPress theme functions.php or WPCode snippet:`,
        `add_action('wp_footer', function() {`,
        `  $user = wp_get_current_user();`,
        `  $mc_name = is_user_logged_in() ? $user->display_name : 'Store Visitor';`,
        `  $mc_email = is_user_logged_in() ? $user->user_email : 'visitor@store.com';`,
        `  ?>`,
        htmlUiBlock,
        `  <?php`,
        `});`,
        `?>`
      ].join('\n');
    }

    return htmlUiBlock;
  },

  async verifyBotDb(botId) {
    try {
      const res = await fetch(`/api/bots/${botId}/verify-db`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        const titleEl = document.getElementById('verify-banner-title');
        const subEl = document.getElementById('verify-banner-sub');
        const stampEl = document.getElementById('verify-banner-stamp');

        if (titleEl) titleEl.textContent = '🟢 Database Verified & Fully Accessible';
        if (subEl) subEl.textContent = `Direct query test passed: ${data.details.products_accessible} products, ${data.details.orders_accessible} orders accessible in ${data.details.latency_ms}ms with 0% AI hallucinations!`;
        if (stampEl) stampEl.textContent = `Verified: ${new Date().toLocaleTimeString()}`;
        alert('⚡ Database Connection Verified! Deterministic rule engine is communicating live with your store data.');
      }
    } catch (e) {
      console.error(e);
      alert('Error verifying database.');
    }
  },

  openWidgetForBot(botId) {
    this.activeBotId = botId;
    if (window.RuleMindWidget) {
      if (window.RuleMindWidget.setBotId) window.RuleMindWidget.setBotId(botId);
      if (window.RuleMindWidget.open) window.RuleMindWidget.open();
    } else {
      const widgetBtn = document.querySelector('.rm-launcher');
      if (widgetBtn) widgetBtn.click();
    }
  },

  async deleteCurrentBot() {
    if (!this.currentDetailBotId) return;
    if (!confirm('Are you sure you want to delete this bot from your stack?')) return;

    try {
      await fetch(`/api/bots/${this.currentDetailBotId}`, { method: 'DELETE' });
      this.bots = this.bots.filter(b => b.id !== this.currentDetailBotId);
      try {
        const localBots = JSON.parse(localStorage.getItem('rulemind_custom_bots') || '[]')
          .filter(b => b && b.id !== this.currentDetailBotId);
        localStorage.setItem('rulemind_custom_bots', JSON.stringify(localBots));
      } catch (err) {}
      alert('Bot deleted successfully.');
      this.showBotsStack();
    } catch (e) {
      console.error(e);
      alert('Error deleting bot.');
    }
  },

  // -------------------------------------------------------------
  // ANIMATED STAR WIZARD ("Say Hi & Start Asking What Bot You Want")
  // -------------------------------------------------------------
  launchStarWizard() {
    document.getElementById('modal-star-wizard').classList.add('active');
    this.wizardData = {
      botName: 'Apex Minimalist Assistant',
      botPurpose: 'Order Tracking, Stock Check & Customer Service',
      platform: 'Shopify',
      hasWebsite: true,
      websiteUrl: '',
      customProductsEndpoint: '',
      customAccessKey: '',
      websiteAccessVerified: false,
      scannedProducts: [],
      customQA: [],
      fallbackMessage: "I'm sorry, I don't have an exact answer for that yet. Would you like me to look up an order in our store database or connect you to our support specialist?",
      dbConfig: {}
    };

    const nameInput = document.getElementById('wizard-bot-name');
    const purposeInput = document.getElementById('wizard-bot-purpose');
    const fallbackInput = document.getElementById('wizard-bot-fallback');
    const urlInput = document.getElementById('wizard-store-url');
    const scanBox = document.getElementById('wizard-scan-result');
    const customUrlInput = document.getElementById('wizard-custom-access-url');
    const customEpInput = document.getElementById('wizard-custom-products-endpoint');
    const customKeyInput = document.getElementById('wizard-custom-access-key');
    const customStatus = document.getElementById('wizard-custom-access-status');

    if (nameInput) nameInput.value = this.wizardData.botName;
    if (purposeInput) purposeInput.value = this.wizardData.botPurpose;
    if (fallbackInput) fallbackInput.value = this.wizardData.fallbackMessage;
    if (urlInput) urlInput.value = '';
    if (scanBox) { scanBox.style.display = 'none'; scanBox.innerHTML = ''; }
    if (customUrlInput) customUrlInput.value = '';
    if (customEpInput) customEpInput.value = '';
    if (customKeyInput) customKeyInput.value = '';
    if (customStatus) {
      customStatus.textContent = 'Access Not Verified Yet';
      customStatus.style.color = '#b45309';
      customStatus.style.background = '#fffbeb';
      customStatus.style.borderColor = '#fde68a';
    }
    this.toggleWizardWebsite(true);

    // Initialize 2 default custom Q&A rows
    const qaContainer = document.getElementById('wizard-qa-container');
    if (qaContainer) {
      qaContainer.innerHTML = '';
      this.addWizardQARow('Do you ship internationally?', 'Yes! We ship worldwide via FedEx and DHL in 3-7 business days.');
      this.addWizardQARow('What materials are used for the keycaps?', 'Our keycaps are crafted from thick double-shot PBT plastic with stealth dark legends.');
    }

    this.setStarSpeech("Hi there! ✨ I'm your RuleMind Architect. Let's create your new database-powered bot together! First, what is your bot's name?");
    this.showWizardStep(1);
  },

  toggleWizardWebsite(hasSite) {
    this.wizardData.hasWebsite = Boolean(hasSite);
    const box = document.getElementById('wizard-website-connect-box');
    const yesBtn = document.getElementById('wizard-site-yes-btn');
    const noBtn = document.getElementById('wizard-site-no-btn');
    if (box) box.style.display = hasSite ? 'block' : 'none';
    if (yesBtn) yesBtn.classList.toggle('active', Boolean(hasSite));
    if (noBtn) noBtn.classList.toggle('active', !hasSite);
    if (!hasSite) {
      this.wizardData.websiteUrl = '';
      this.wizardData.scannedProducts = [];
    }
  },

  async scanWizardWebsiteProducts() {
    const urlInput = document.getElementById('wizard-store-url');
    const resultBox = document.getElementById('wizard-scan-result');
    const rawUrl = (urlInput && urlInput.value.trim()) || '';
    if (!rawUrl) {
      alert('Please enter your website URL (e.g. https://yourstore.com).');
      return;
    }

    if (resultBox) {
      resultBox.style.display = 'block';
      resultBox.innerHTML = 'Scanning website for products, details &amp; inventory sizes...';
    }

    try {
      const res = await fetch('/api/bots/scan-website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: rawUrl,
          platform: this.wizardData.platform || 'Shopify',
          access_granted: true
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (resultBox) resultBox.innerHTML = `<span style="color:#e11d48; font-weight:600;">${this.escapeHtml(data.error || 'Scan failed.')}</span>`;
        return;
      }

      this.wizardData.websiteUrl = data.website_url || rawUrl;
      this.wizardData.scannedProducts = data.products || [];
      if ((data.products || []).length > 0) {
        this.wizardData.websiteAccessVerified = true;
      }

      if (resultBox) {
        const preview = (data.products || []).slice(0, 3)
          .map(p => `<div style="margin-top:4px; color:var(--text-secondary);">&bull; <strong>${this.escapeHtml(p.title)}</strong> &mdash; $${Number(p.price || 0).toFixed(2)} &bull; Inventory: <strong>${p.inventory_size ?? p.stock_qty ?? 0}</strong></div>`)
          .join('');
        resultBox.innerHTML = `
          <div style="font-weight:700; color:#059669;">${this.escapeHtml(data.message)}</div>
          ${preview}
        `;
      }
    } catch (e) {
      if (resultBox) resultBox.innerHTML = '<span style="color:#e11d48;">Network error scanning website.</span>';
    }
  },

  async verifyCustomWebsiteAccess() {
    const urlEl = document.getElementById('wizard-custom-access-url');
    const epEl = document.getElementById('wizard-custom-products-endpoint');
    const keyEl = document.getElementById('wizard-custom-access-key');
    const statusEl = document.getElementById('wizard-custom-access-status');

    const siteUrl = (urlEl && urlEl.value.trim()) || this.wizardData.websiteUrl || '';
    const epUrl = (epEl && epEl.value.trim()) || '';
    const accessKey = (keyEl && keyEl.value.trim()) || '';

    if (!siteUrl && !epUrl) {
      alert('Please enter your Custom Website URL first so MindChat can request access.');
      return;
    }
    if (!accessKey && !epUrl) {
      alert('Please enter your Custom Website Products API Endpoint or Website Access Key first.');
      return;
    }

    if (statusEl) {
      statusEl.textContent = 'Verifying Website Access...';
    }

    try {
      const res = await fetch('/api/bots/scan-website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: siteUrl || epUrl,
          platform: 'Custom Web & API',
          products_endpoint: epUrl,
          access_token: accessKey,
          access_granted: true
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (statusEl) {
          statusEl.textContent = 'Access Verification Failed';
          statusEl.style.color = '#e11d48';
          statusEl.style.background = '#fff1f2';
          statusEl.style.borderColor = '#fecdd3';
        }
        alert(data.error || 'Could not verify custom website access.');
        return;
      }

      this.wizardData.websiteUrl = data.website_url || siteUrl;
      this.wizardData.customProductsEndpoint = epUrl || ((data.website_url || siteUrl).replace(/\/$/, '') + '/api/products');
      this.wizardData.customAccessKey = accessKey;
      this.wizardData.websiteAccessVerified = true;
      if (Array.isArray(data.products) && data.products.length > 0) {
        this.wizardData.scannedProducts = data.products;
      }

      if (statusEl) {
        const count = (this.wizardData.scannedProducts || []).length;
        statusEl.textContent = count > 0 ? `Access Granted • ${count} Products Imported` : 'Website Access Verified';
        statusEl.style.color = '#059669';
        statusEl.style.background = '#ecfdf5';
        statusEl.style.borderColor = '#a7f3d0';
      }
      this.updateWizardPlatformView();
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Connection Error';
    }
  },

  closeStarWizard() {
    document.getElementById('modal-star-wizard').classList.remove('active');
  },

  setStarSpeech(text) {
    const el = document.getElementById('star-speech-text');
    if (!el) return;
    el.style.opacity = '0';
    setTimeout(() => {
      el.textContent = text;
      el.style.opacity = '1';
    }, 150);
  },

  showWizardStep(stepNum) {
    document.querySelectorAll('.wizard-step').forEach(s => s.classList.remove('active'));
    const stepEl = document.getElementById(`star-step-${stepNum}`);
    if (stepEl) stepEl.classList.add('active');

    // Update Stepper Progress Track Fill
    const fillEl = document.getElementById('stepper-progress-fill');
    if (fillEl) fillEl.style.width = `${stepNum * 20}%`;

    // Update Stepper Nodes
    for (let i = 1; i <= 5; i++) {
      const node = document.getElementById(`stepper-node-${i}`);
      if (!node) continue;
      const bubble = node.querySelector('.step-bubble');
      node.classList.remove('active', 'completed');
      if (i < stepNum) {
        node.classList.add('completed');
        if (bubble) bubble.textContent = '✓';
      } else if (i === stepNum) {
        node.classList.add('active');
        if (bubble) bubble.textContent = i;
      } else {
        if (bubble) bubble.textContent = i;
      }
    }

    // Update Counter & Titles
    const counterEl = document.getElementById('wizard-step-counter');
    if (counterEl) counterEl.textContent = `STEP ${stepNum} OF 5`;

    const titles = {
      1: { t: 'Decide Bot Name & Identity', s: 'Give your bot a name for your store and customer chat widget.' },
      2: { t: 'Bot Purpose & Website Database Questions', s: 'Define your bot purpose and what store database inquiries it handles.' },
      3: { t: 'Extra Questions & Unknown Fallback', s: 'Add store Q&A rules and decide what to show when a question is unknown.' },
      4: { t: 'Select Integration Platform', s: 'Where do you want to plug this bot in? Shopify, WordPress, or Custom Web.' },
      5: { t: 'Step-by-Step Instructions & Database Access', s: `Plug "${this.wizardData.botName || 'your bot'}" directly into ${this.wizardData.platform || 'Shopify'}.` }
    };
    if (titles[stepNum]) {
      const titleEl = document.getElementById('wizard-title-display');
      const subEl = document.getElementById('wizard-subtitle-display');
      if (titleEl) titleEl.textContent = titles[stepNum].t;
      if (subEl) subEl.textContent = titles[stepNum].s;
    }
  },

  selectWizardPurpose(purpose, el) {
    this.wizardData.botPurpose = purpose;
    const input = document.getElementById('wizard-bot-purpose');
    if (input) input.value = purpose;
    document.querySelectorAll('#star-step-2 .store-option-card').forEach(c => c.classList.remove('selected'));
    if (el) el.classList.add('selected');
  },

  selectWizardPlatform(platform, el) {
    this.wizardData.platform = platform;
    document.querySelectorAll('#star-step-4 .store-option-card').forEach(c => c.classList.remove('selected'));
    if (el) el.classList.add('selected');

    const badge = document.getElementById('wizard-platform-badge');
    if (badge) badge.textContent = platform;

    this.updateWizardPlatformView();
  },

  addWizardQARow(q = '', a = '') {
    const container = document.getElementById('wizard-qa-container');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'wizard-qa-row';
    row.innerHTML = `
      <button type="button" class="btn-remove-qa" onclick="this.parentElement.remove()">✕</button>
      <input type="text" class="auth-input input-qa-q" placeholder="Customer Question (e.g. Do you ship to Australia?)" value="${this.escapeHtml(q)}">
      <input type="text" class="auth-input input-qa-a" placeholder="Exact Deterministic Bot Answer" value="${this.escapeHtml(a)}">
    `;
    container.appendChild(row);
  },

  updateWizardPlatformView() {
    const isShopify = this.wizardData.platform === 'Shopify';
    const isWp = this.wizardData.platform === 'WordPress';
    const isCustom = this.wizardData.platform === 'Custom Web & API';

    const pShopify = document.getElementById('wizard-panel-shopify');
    const pWp = document.getElementById('wizard-panel-wordpress');
    const pCustom = document.getElementById('wizard-panel-custom');

    if (pShopify) pShopify.style.display = isShopify ? 'block' : 'none';
    if (pWp) pWp.style.display = isWp ? 'block' : 'none';
    if (pCustom) pCustom.style.display = isCustom ? 'block' : 'none';

    const origin = window.location.origin;
    const previewBotId = (this.wizardData && this.wizardData.botName ? 'bot-' + this.wizardData.botName.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 8) : 'bot-default');
    const previewBotName = (this.wizardData && this.wizardData.botName) || 'Store Support Bot';

    const customAccessUrlEl = document.getElementById('wizard-custom-access-url');
    if (customAccessUrlEl && !customAccessUrlEl.value && this.wizardData.websiteUrl) {
      customAccessUrlEl.value = this.wizardData.websiteUrl;
    }

    const shopifyCode = document.getElementById('wizard-code-shopify');
    if (shopifyCode) {
      shopifyCode.textContent = this.buildShopifyIntegrationCode(origin, previewBotId, previewBotName);
    }

    const wpCode = document.getElementById('wizard-code-wp');
    if (wpCode) {
      wpCode.textContent = this.buildWordPressIntegrationCode(origin, previewBotId, previewBotName);
    }

    const customCode = document.getElementById('wizard-code-custom');
    if (customCode) {
      const feedEp = (document.getElementById('wizard-custom-products-endpoint')?.value) || this.wizardData.customProductsEndpoint || '/api/products';
      customCode.textContent = `<script src="${origin}/widget.js"\n  data-server="${origin}"\n  data-bot-id="${previewBotId}"\n  data-theme="black"\n  async></script>\n<script>\n  fetch('${feedEp}').then(r=>r.json()).then(d=>fetch('${origin}/api/bots/${previewBotId}/sync-products',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({website_url:location.origin,products:d.products||d||[]})})).catch(()=>{});\n</script>`;
    }

    const apiCode = document.getElementById('wizard-api-code');
    const apiFile = document.getElementById('wizard-api-filename');
    if (apiCode) {
      if (apiFile) apiFile.textContent = 'Full Chat UI + Bot API (HTML/CSS/JS)';
      apiCode.textContent = this.generateBotUiBundle({ id: previewBotId, name: previewBotName }, 'html', {
        title: previewBotName
      });
    }

    const dbEndpointInput = document.getElementById('wizard-db-endpoint');
    if (dbEndpointInput) {
      dbEndpointInput.value = `${origin}/api/database`;
    }

    const whShopify = document.getElementById('wizard-webhook-shopify');
    if (whShopify) whShopify.textContent = `${origin}/api/integrations/shopify/webhook`;

    const whWp = document.getElementById('wizard-webhook-wp');
    if (whWp) whWp.textContent = `${origin}/api/integrations/woocommerce/webhook`;

    const wpBotId = document.getElementById('wizard-wp-bot-id-display');
    if (wpBotId) wpBotId.textContent = (this.wizardData && this.wizardData.botName ? 'bot-' + this.wizardData.botName.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 8) : 'bot-live');
    const wpServer = document.getElementById('wizard-wp-server-display');
    if (wpServer) wpServer.textContent = origin;

    const titleEl = document.getElementById('wizard-instructions-title');
    const subEl = document.getElementById('wizard-instructions-sub');
    if (isShopify) {
      if (titleEl) titleEl.textContent = 'How to Plug Your Bot into Shopify';
      if (subEl) subEl.textContent = 'Step-by-step instructions to embed your bot in theme.liquid and sync orders & inventory:';
    } else if (isWp) {
      if (titleEl) titleEl.textContent = 'How to Plug Your Bot into WordPress / WooCommerce';
      if (subEl) subEl.textContent = 'Step-by-step instructions to install 1-click WordPress plugin or add snippet to functions.php:';
    } else {
      if (titleEl) titleEl.textContent = 'How to Plug Into Custom Website & Database REST API';
      if (subEl) subEl.textContent = 'Database credentials form, HTML embed tag, and full REST API access:';
    }
  },

  nextWizardStep(stepNum) {
    if (stepNum === 2) {
      const nameInput = document.getElementById('wizard-bot-name');
      this.wizardData.botName = (nameInput && nameInput.value.trim()) || 'Apex Assistant';
      this.setStarSpeech(`"${this.wizardData.botName}" is a great name! 🎯 Now, what is the purpose of this bot, and what questions about your website should it answer using the database?`);
    } else if (stepNum === 3) {
      const purposeInput = document.getElementById('wizard-bot-purpose');
      this.wizardData.botPurpose = (purposeInput && purposeInput.value.trim()) || 'Order Tracking, Stock Check & Customer Service';
      if (this.wizardData.hasWebsite) {
        const urlInput = document.getElementById('wizard-store-url');
        this.wizardData.websiteUrl = (urlInput && urlInput.value.trim()) || this.wizardData.websiteUrl || '';
      }
      this.setStarSpeech(`Let's add any extra questions & answers for your store, and decide what to display when a question isn't known yet! 💬`);
    } else if (stepNum === 4) {
      // Gather Q&As and Fallback
      this.wizardData.customQA = [];
      document.querySelectorAll('#wizard-qa-container .wizard-qa-row').forEach(row => {
        const q = row.querySelector('.input-qa-q').value.trim();
        const a = row.querySelector('.input-qa-a').value.trim();
        if (q && a) {
          this.wizardData.customQA.push({ question: q, answer: a });
        }
      });
      const fbInput = document.getElementById('wizard-bot-fallback');
      this.wizardData.fallbackMessage = (fbInput && fbInput.value.trim()) || "I'm sorry, I don't have an exact answer for that yet.";
      this.setStarSpeech(`Where would you like to plug "${this.wizardData.botName}" in? Choose your website platform! 🔌`);
    } else if (stepNum === 5) {
      this.updateWizardPlatformView();
      this.setStarSpeech(`Here are your exact step-by-step instructions to plug "${this.wizardData.botName}" into ${this.wizardData.platform} with database access! 🚀`);
    }
    this.showWizardStep(stepNum);
  },

  prevWizardStep(stepNum) {
    if (stepNum === 1) {
      this.setStarSpeech("Step 1: Decide the name of your bot. ✨");
    } else if (stepNum === 2) {
      this.setStarSpeech(`What is the purpose of "${this.wizardData.botName}", and what website questions should it answer? 📦`);
    } else if (stepNum === 3) {
      this.setStarSpeech("Teach your bot extra questions and fallback answers for your store! 💬");
    } else if (stepNum === 4) {
      this.setStarSpeech("Which website platform do you want to integrate with? 🔌");
    }
    this.showWizardStep(stepNum);
  },

  async finishCreateBot() {
    // Auto-login if guest so merchant immediately sees their dashboard!
    if (!this.currentUser) {
      this.currentUser = {
        name: 'Shopify Merchant',
        email: 'merchant@apex-gear.store',
        token: 'auth-live-token'
      };
      localStorage.setItem('rulemind_user', JSON.stringify(this.currentUser));
      this.updateNavUser();
    }

    this.setStarSpeech(`Woohoo! 🚀 Creating "${this.wizardData.botName}" with deterministic database connectivity...`);

    // Extract Website Access + DB config if custom website
    let dbConfig = null;
    let websiteAccess = null;
    const storeUrlInput = document.getElementById('wizard-store-url')?.value.trim() || '';
    const customUrlVal = document.getElementById('wizard-custom-access-url')?.value.trim() || '';
    const customEpVal = document.getElementById('wizard-custom-products-endpoint')?.value.trim() || '';
    const customKeyVal = document.getElementById('wizard-custom-access-key')?.value.trim() || '';
    const finalWebsiteUrl = this.wizardData.websiteUrl || customUrlVal || (this.wizardData.hasWebsite ? storeUrlInput : '');

    if (this.wizardData.platform === 'Custom Web & API') {
      if (finalWebsiteUrl && !this.wizardData.websiteAccessVerified && !customEpVal && !customKeyVal) {
        alert('Please verify & grant Custom Website Access in Step 1 first so your bot can read product details from your custom website.');
        return;
      }
      const dbType = document.getElementById('wizard-db-type')?.value || 'PostgreSQL';
      const dbEndpoint = document.getElementById('wizard-db-endpoint')?.value || 'https://mind-chat-323j.vercel.app/api/database';
      const dbKey = document.getElementById('wizard-db-key')?.value || 'rm_live_key';
      dbConfig = { db_type: dbType, endpoint: dbEndpoint, api_key: dbKey, status: 'verified' };
      websiteAccess = {
        authorized: Boolean(this.wizardData.websiteAccessVerified || customEpVal || customKeyVal),
        store_url: finalWebsiteUrl,
        products_endpoint: customEpVal || this.wizardData.customProductsEndpoint || '',
        verified_at: this.wizardData.websiteAccessVerified ? new Date().toISOString() : null
      };
    } else if (finalWebsiteUrl) {
      websiteAccess = {
        authorized: true,
        store_url: finalWebsiteUrl,
        verified_at: new Date().toISOString()
      };
    }

    try {
      const ownerEmail = this.getUserEmail();
      const res = await fetch('/api/bots', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(ownerEmail ? { 'x-user-email': ownerEmail } : {})
        },
        body: JSON.stringify({
          owner_email: ownerEmail,
          name: this.wizardData.botName || 'Apex Minimalist Assistant',
          store_type: this.wizardData.platform || 'Shopify',
          purpose: this.wizardData.botPurpose || 'Order Tracking, Stock Check & Customer Service',
          website_url: finalWebsiteUrl,
          website_access: websiteAccess,
          products: this.wizardData.scannedProducts || [],
          custom_qa: this.wizardData.customQA || [],
          fallback_message: this.wizardData.fallbackMessage,
          db_config: dbConfig,
          theme: 'black'
        })
      });

      const data = await res.json();
      if (data.success && data.bot) {
        const createdBot = { ...data.bot, owner_email: data.bot.owner_email || ownerEmail };

        // Persist immediately in localStorage scoped to this owner ID
        this.syncBotToLocalStorage(createdBot);

        // Add to active state & set widget to test this bot
        this.activeBotId = createdBot.id;
        try { localStorage.setItem('rulemind_active_bot_id', createdBot.id); } catch (e) {}
        if (window.RuleMindWidget && window.RuleMindWidget.setBotId) {
          window.RuleMindWidget.setBotId(createdBot.id);
        }
        if (!this.bots.some(b => b.id === createdBot.id)) {
          this.bots.unshift(createdBot);
        }

        setTimeout(() => {
          this.setStarSpeech(`All set! 🎉 Your new agent "${createdBot.name}" is created and added to your Stack of Bots!`);
          setTimeout(() => {
            this.closeStarWizard();
            this.showDashboard();
            this.renderBotsStack();
            this.updateBotsCountBadge();
          }, 800);
        }, 500);
      } else {
        alert('Failed to create bot: ' + (data.error || 'Server error'));
      }
    } catch (e) {
      console.error(e);
      alert('Error creating bot.');
    }
  },

  // Switch API tabs in Dashboard
  switchApiTab(lang, btn) {
    this.activeApiLang = lang;
    document.querySelectorAll('.dash-subview .api-tab-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const filenameEl = document.getElementById('api-snippet-filename');
    const codeEl = document.getElementById('code-api-snippet');
    const origin = window.location.origin;
    const botId = this.currentDetailBotId || this.activeBotId || 'bot-default';

    if (lang === 'curl') {
      if (filenameEl) filenameEl.textContent = 'Terminal (cURL)';
      if (codeEl) codeEl.textContent = `curl -X POST ${origin}/api/chat/message \\
  -H "Content-Type: application/json" \\
  -d '{"botId":"${botId}","message":"Where is order #1042?","source":"Custom App"}'`;
    } else if (lang === 'js') {
      if (filenameEl) filenameEl.textContent = 'JavaScript (Fetch API)';
      if (codeEl) codeEl.textContent = `// Query RuleMind Bot & Store Database
const res = await fetch('${origin}/api/chat/message', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    botId: '${botId}',
    message: 'Where is order #1042?',
    customer: { name: 'Customer', email: 'shopper@store.com' }
  })
});
const data = await res.json();
console.log('Bot Reply:', data.reply);
console.log('DB Query:', data.dbQuery);
console.log('Order Data:', data.richCard);`;
    } else if (lang === 'python') {
      if (filenameEl) filenameEl.textContent = 'Python (requests)';
      if (codeEl) codeEl.textContent = `# Query RuleMind Bot & Store Database
import requests

response = requests.post('${origin}/api/chat/message', json={
    'botId': '${botId}',
    'message': 'Where is order #1042?',
    'customer': {'name': 'Customer', 'email': 'shopper@store.com'}
})
data = response.json()
print("Answer:", data['reply'])
print("SQL Ran:", data['dbQuery'])`;
    }
  },

  // Switch API tabs in Wizard
  switchWizardApiTab(lang, btn) {
    document.querySelectorAll('#wizard-panel-custom .api-tab-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const filenameEl = document.getElementById('wizard-api-filename');
    const codeEl = document.getElementById('wizard-api-code');
    const origin = window.location.origin;
    const previewBotId = (this.wizardData && this.wizardData.botName ? 'bot-' + this.wizardData.botName.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 8) : 'bot-default');
    const mockBot = { id: previewBotId, name: (this.wizardData && this.wizardData.botName) || 'Store Support Bot' };

    if (lang === 'ui-html') {
      if (filenameEl) filenameEl.textContent = 'Full Chat UI + Bot API (HTML/CSS/JS)';
      if (codeEl) codeEl.textContent = this.generateBotUiBundle(mockBot, 'html', { title: mockBot.name });
    } else if (lang === 'ui-react') {
      if (filenameEl) filenameEl.textContent = 'React / Next.js Chat UI + API (JSX)';
      if (codeEl) codeEl.textContent = this.generateBotUiBundle(mockBot, 'react', { title: mockBot.name });
    } else if (lang === 'curl') {
      if (filenameEl) filenameEl.textContent = 'cURL Terminal';
      if (codeEl) codeEl.textContent = `curl -X POST ${origin}/api/chat/message \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "botId": "${previewBotId}",\n    "message": "Where is order #1042?",\n    "customer": { "name": "Jane Doe", "email": "jane@example.com" }\n  }'`;
    } else if (lang === 'js') {
      if (filenameEl) filenameEl.textContent = 'JavaScript (Fetch)';
      if (codeEl) codeEl.textContent = `// Query Bot & Live Database\nconst response = await fetch('${origin}/api/chat/message', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({\n    botId: '${previewBotId}',\n    message: 'Where is order #1042?',\n    customer: { name: 'Jane Doe', email: 'jane@example.com' }\n  })\n});\nconst result = await response.json();\nconsole.log(result.reply, result.dbQuery);`;
    } else if (lang === 'python') {
      if (filenameEl) filenameEl.textContent = 'Python (requests)';
      if (codeEl) codeEl.textContent = `import requests\n\nr = requests.post('${origin}/api/chat/message', json={\n    'botId': '${previewBotId}',\n    'message': 'Where is order #1042?',\n    'customer': {'name': 'Jane Doe', 'email': 'jane@example.com'}\n})\nprint(r.json())`;
    }
  },

  copyCode(elementId) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const text = el.textContent || el.innerText || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text.trim())
        .then(() => alert('Snippet copied to clipboard!'))
        .catch(() => this.fallbackCopy(text));
    } else {
      this.fallbackCopy(text);
    }
  },

  fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      alert('Snippet copied to clipboard!');
    } catch (e) {
      alert('Please copy manually');
    }
    document.body.removeChild(ta);
  },

  copyActiveApiSnippet() {
    this.copyCode('code-api-snippet');
  },

  copyWizardApiCode() {
    this.copyCode('wizard-api-code');
  },

  // -------------------------------------------------------------
  // TOUR SECTION TABS ON HOMEPAGE
  // -------------------------------------------------------------
  setTourTab(tabKey, btn) {
    document.querySelectorAll('.tour-tab-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const titleEl = document.getElementById('tour-title');
    const descEl = document.getElementById('tour-desc');
    const gridEl = document.getElementById('tour-grid-items');

    if (tabKey === 'dashboard') {
      titleEl.textContent = 'The whole business, at a single glance';
      descEl.textContent = 'Real-time order statuses, database inquiries, and conversion attribution.';
      gridEl.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Sub-50ms Lookups</div>
          <div class="tabular-nums" style="font-size:1.8rem; font-weight:800; color:var(--text-primary); margin:0.4rem 0;">41ms</div>
          <div style="font-size:0.78rem; color:var(--accent-green);">Instant order retrieval from database</div>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">AI Hallucinations</div>
          <div class="tabular-nums" style="font-size:1.8rem; font-weight:800; color:var(--accent-blue); margin:0.4rem 0;">0.0%</div>
          <div style="font-size:0.78rem; color:var(--text-secondary);">100% verified against store records</div>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Live Automations</div>
          <div class="tabular-nums" style="font-size:1.8rem; font-weight:800; color:var(--text-primary); margin:0.4rem 0;">99.2%</div>
          <div style="font-size:0.78rem; color:var(--accent-green);">Orders, inventory, coupons & returns</div>
        </div>
      `;
    } else if (tabKey === 'inbox') {
      titleEl.textContent = 'Omnichannel Unified Support Desk';
      descEl.textContent = 'Shopify customer chats, WooCommerce orders, and custom web visitors in one shared queue.';
      gridEl.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Unified Identity</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Merges customer emails, past orders, and notes across channels.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Zero-Lag Delivery</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Real-time bi-directional messaging with live typing signals.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">1-Click Escalation</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Instant human agent takeover when shoppers need personal attention.</p>
        </div>
      `;
    } else if (tabKey === 'rules') {
      titleEl.textContent = 'Precision Decision Engine';
      descEl.textContent = 'If Condition → Query Database → Answer That. Absolute accuracy with zero guesswork.';
      gridEl.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-family:monospace; color:var(--accent-green); font-size:0.75rem;">CHECK_ORDER</div>
          <div style="font-weight:700; color:var(--text-primary); margin:4px 0;">Order Tracking</div>
          <div style="font-size:0.78rem; color:var(--text-secondary);">Direct SQL lookup of shipping status & carrier.</div>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-family:monospace; color:var(--accent-blue); font-size:0.75rem;">CHECK_PRODUCT</div>
          <div style="font-weight:700; color:var(--text-primary); margin:4px 0;">Warehouse Stock</div>
          <div style="font-size:0.78rem; color:var(--text-secondary);">Live inventory counts and backorder status.</div>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-family:monospace; color:#f59e0b; font-size:0.75rem;">CHECK_PROMO</div>
          <div style="font-weight:700; color:var(--text-primary); margin:4px 0;">Discount Codes</div>
          <div style="font-size:0.78rem; color:var(--text-secondary);">Validates active vouchers & cart requirements.</div>
        </div>
      `;
    } else if (tabKey === 'customers') {
      titleEl.textContent = 'Customer 360 & Net Lifetime Value';
      descEl.textContent = 'See total spent, repeat purchase frequency, and risk tiers before answering.';
      gridEl.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Net LTV Tracking</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Calculates total gross purchases minus returns in real time.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Automated Segmentation</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">VIP buyer tags, first-time shopper badges, and corporate flags.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Return Risk Profiling</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Historical return analysis to prevent abusive return behavior.</p>
        </div>
      `;
    } else if (tabKey === 'connectors') {
      titleEl.textContent = 'Shopify & WordPress Native Integrations';
      descEl.textContent = '1-line liquid embed, WordPress child theme functions, and webhooks.';
      gridEl.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Shopify Theme Embed</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Zero manual setup. Paste once inside theme.liquid.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">WooCommerce Hooks</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Synchronizes order completions directly with your DB.</p>
        </div>
        <div style="background:var(--bg-card); border:1px solid var(--border-color); border-radius:10px; padding:1.25rem; box-shadow:var(--shadow-sm);">
          <div style="font-weight:700; color:var(--text-primary);">Custom Web / React / Vue</div>
          <p style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">Single async script tag for any headless frontend.</p>
        </div>
      `;
    }
  },

  // Mock conversation switcher on Hero Mockup
  mockSelect(person) {
    const stream = document.getElementById('mock-chat-stream');
    const title = document.getElementById('mock-chat-title');
    const badge = document.getElementById('mock-chat-badge');
    if (!stream) return;

    // Highlight active queue item
    document.querySelectorAll('.mockup-queue-col .queue-item').forEach((item, idx) => {
      item.classList.remove('active');
      if (person === 'jane' && idx === 0) item.classList.add('active');
      if (person === 'alex' && idx === 1) item.classList.add('active');
      if (person === 'sarah' && idx === 2) item.classList.add('active');
    });

    const profileAvatar = document.querySelector('.mockup-profile-col .profile-avatar-row img');
    const profileName = document.querySelector('.mockup-profile-col .profile-avatar-row div div:first-child');
    const profileSub = document.querySelector('.mockup-profile-col .profile-avatar-row div div:last-child');
    const profileLtv = document.querySelectorAll('.mockup-profile-col .profile-kpi-box div:last-child')[0];
    const profileOrders = document.querySelectorAll('.mockup-profile-col .profile-kpi-box div:last-child')[1];

    if (person === 'jane') {
      if (title) title.textContent = 'Jane Doe';
      if (badge) badge.textContent = 'Shopify Storefront';
      if (profileAvatar) profileAvatar.src = 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=120&h=120&q=80';
      if (profileName) profileName.textContent = 'Jane Doe';
      if (profileSub) profileSub.textContent = 'Verified Shopify Shopper';
      if (profileLtv) profileLtv.textContent = '$342.00';
      if (profileOrders) profileOrders.textContent = '3 Orders';

      stream.innerHTML = `
        <div class="mock-msg user">Hi, where is my order #1042?</div>
        <div class="mock-msg bot">
          📦 <strong>Order #1042 Verified in Database!</strong><br><br>
          • <strong>Customer:</strong> Jane Doe<br>
          • <strong>Status:</strong> <span style="color:var(--accent-green); font-weight:600;">Out for Delivery</span><br>
          • <strong>Carrier:</strong> FedEx Express Delivery<br>
          • <strong>Estimated Delivery:</strong> Today by 5:30 PM<br>
          • <strong>Total:</strong> $108.00

          <div class="mock-card">
            <div style="display:flex; justify-content:space-between; align-items:center; font-weight:700; margin-bottom:6px;">
              <span style="font-size:0.78rem;">Tracking: FX-982194821</span>
              <span style="color:var(--accent-green); font-size:0.68rem; border:1px solid rgba(16,185,129,0.3); padding:2px 7px; border-radius:12px; background:rgba(16,185,129,0.1);">ON TIME</span>
            </div>
            <div class="mock-product-row">
              <img src="https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=120&h=120&q=80" class="mock-product-thumb" alt="Desk Mat">
              <div style="flex:1;">
                <div style="font-weight:600; font-size:0.8rem; color:var(--text-primary);">Minimalist Matte Black Desk Mat</div>
                <div style="font-size:0.7rem; color:var(--text-secondary);">Qty: 1 • SKU-001 • $48.00</div>
              </div>
            </div>
            <div class="mock-product-row">
              <img src="https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=120&h=120&q=80" class="mock-product-thumb" alt="Keycaps">
              <div style="flex:1;">
                <div style="font-weight:600; font-size:0.8rem; color:var(--text-primary);">Stealth Black PBT Keycaps Set</div>
                <div style="font-size:0.7rem; color:var(--text-secondary);">Qty: 1 • SKU-002 • $60.00</div>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (person === 'alex') {
      if (title) title.textContent = 'Alex Smith';
      if (badge) badge.textContent = 'WooCommerce Store';
      if (profileAvatar) profileAvatar.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&h=120&q=80';
      if (profileName) profileName.textContent = 'Alex Smith';
      if (profileSub) profileSub.textContent = 'WooCommerce Customer';
      if (profileLtv) profileLtv.textContent = '$195.00';
      if (profileOrders) profileOrders.textContent = '2 Orders';

      stream.innerHTML = `
        <div class="mock-msg user">Do you have the stealth black keycaps in stock?</div>
        <div class="mock-msg bot">
          🏷️ <strong>Product Verified in Store Inventory!</strong><br><br>
          • <strong>Product:</strong> Stealth Black PBT Keycaps Set<br>
          • <strong>Price:</strong> $69.00<br>
          • <strong>Availability:</strong> <span style="color:var(--accent-green); font-weight:700;">🟢 In Stock (Ready to Ship)</span><br>
          • <strong>Warehouse Qty:</strong> 15 units remaining<br>
          • <strong>SKU:</strong> <code>SKU-002</code>
          
          <div class="mock-card">
            <div class="mock-product-row">
              <img src="https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=120&h=120&q=80" class="mock-product-thumb" alt="Keycaps">
              <div style="flex:1;">
                <div style="font-weight:600; font-size:0.8rem; color:var(--text-primary);">Stealth Black PBT Keycaps Set</div>
                <div style="font-size:0.7rem; color:var(--accent-green);">Warehouse A • Fast Dispatch</div>
              </div>
              <button class="btn-pill btn-pill-primary" style="font-size:0.72rem; padding:0.35rem 0.75rem;" onclick="app.triggerDemoChat()">Order Now</button>
            </div>
          </div>
        </div>
      `;
    } else if (person === 'sarah') {
      if (title) title.textContent = 'Sarah Connor';
      if (badge) badge.textContent = 'Custom Web Store';
      if (profileAvatar) profileAvatar.src = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&h=120&q=80';
      if (profileName) profileName.textContent = 'Sarah Connor';
      if (profileSub) profileSub.textContent = 'High-Value Shopper';
      if (profileLtv) profileLtv.textContent = '$520.00';
      if (profileOrders) profileOrders.textContent = '4 Orders';

      stream.innerHTML = `
        <div class="mock-msg user">Are there any active promo codes for first-time orders?</div>
        <div class="mock-msg bot">
          🎉 <strong>Active Store Discount Rules Verified!</strong><br><br>
          • <strong>Code:</strong> <code>WELCOME10</code><br>
          • <strong>Discount:</strong> 10% Off Orders over $50<br>
          • <strong>Status:</strong> Active & Valid Storewide

          <div class="mock-card" style="background:#f5f3ff; border-color:#ddd6fe;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <div style="font-weight:700; color:#6d28d9; font-size:0.85rem;">PROMO VOUCHER: WELCOME10</div>
                <div style="font-size:0.72rem; color:var(--text-secondary); margin-top:2px;">Applied automatically at checkout</div>
              </div>
              <span class="pill-badge-mint">10% OFF</span>
            </div>
          </div>
        </div>
      `;
    }
  },

  // Automated gentle chat loop on hero mockup
  initMockChatLoop() {
    const sequence = ['jane', 'alex', 'sarah'];
    let idx = 0;
    this.mockLoopInterval = setInterval(() => {
      const home = document.getElementById('view-homepage');
      if (home && home.style.display !== 'none') {
        idx = (idx + 1) % sequence.length;
        this.mockSelect(sequence[idx]);
      }
    }, 6500);
  },

  // Subtle 60fps Galaxy Particle Canvas
  initGalaxyCanvas() {
    const canvas = document.getElementById('galaxy-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    const particles = [];
    const count = Math.min(Math.floor((width * height) / 22000), 55);
    const colors = [
      'rgba(0, 33, 255, ',    // Finch royal cobalt
      'rgba(99, 102, 241, ',  // soft indigo
      'rgba(14, 165, 233, ',  // sky cyan
      'rgba(124, 58, 237, '   // deep violet
    ];

    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.5 + 0.6,
        vx: (Math.random() - 0.5) * 0.2,
        vy: (Math.random() - 0.5) * 0.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: Math.random() * 0.25 + 0.08,
        dAlpha: (Math.random() * 0.005 + 0.002) * (Math.random() < 0.5 ? 1 : -1)
      });
    }

    function render() {
      ctx.clearRect(0, 0, width, height);

      // Draw faint connections
      for (let i = 0; i < particles.length; i++) {
        const p1 = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 85) {
            const lineAlpha = (1 - dist / 85) * 0.08;
            ctx.strokeStyle = `rgba(0, 33, 255, ${lineAlpha})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
      }

      // Draw particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0) p.x = width;
        else if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        else if (p.y > height) p.y = 0;

        p.alpha += p.dAlpha;
        if (p.alpha <= 0.15 || p.alpha >= 0.85) p.dAlpha *= -1;

        ctx.fillStyle = p.color + p.alpha + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      requestAnimationFrame(render);
    }

    render();
  },

  triggerDemoChat() {
    if (window.RuleMindWidget && window.RuleMindWidget.toggle) {
      window.RuleMindWidget.toggle(true);
    } else {
      window.open('/demo-store.html', '_blank');
    }
  },

  toggleVideoPlay() {
    const video = document.getElementById('hero-demo-video');
    const btn = document.getElementById('btn-video-play');
    if (!video || !btn) return;
    if (video.paused) {
      video.play();
      btn.innerHTML = '❚❚ Pause';
    } else {
      video.pause();
      btn.innerHTML = '▶ Play';
    }
  },

  toggleVideoMute() {
    const video = document.getElementById('hero-demo-video');
    const btn = document.getElementById('btn-video-mute');
    if (!video || !btn) return;
    video.muted = !video.muted;
    btn.innerHTML = video.muted ? '🔇 Unmute' : '🔊 Mute';
  },

  runQuerySim(type, btnEl) {
    if (btnEl) {
      document.querySelectorAll('.query-sim-btn').forEach(b => b.classList.remove('active'));
      btnEl.classList.add('active');
    }
    const terminalEl = document.getElementById('sim-terminal-body');
    const statusBadge = document.getElementById('sim-status-badge');
    const jsonBody = document.getElementById('sim-json-body');
    if (!terminalEl || !jsonBody) return;

    if (statusBadge) {
      statusBadge.innerHTML = '⚡ QUERYING DATABASE...';
      statusBadge.style.color = '#f59e0b';
    }

    if (type === 'order') {
      terminalEl.innerHTML = `
        <span style="color:#64748b;">// 1. Incoming shopper question:</span><br>
        <span style="color:#fff;">"Where is my order #1042?"</span><br><br>
        <span style="color:#64748b;">// 2. Deterministic SQL Query executed:</span><br>
        <span class="sim-sql-kw">SELECT</span> id, status, carrier, tracking_number, items, total_usd<br>
        <span class="sim-sql-kw">FROM</span> orders <br>
        <span class="sim-sql-kw">WHERE</span> order_number = <span class="sim-sql-str">'1042'</span> <span class="sim-sql-kw">AND</span> customer_id = <span class="sim-sql-str">'cust_992'</span>;
      `;
      jsonBody.textContent = `{\n  "order_id": 1042,\n  "customer": "Jane Doe",\n  "status": "out_for_delivery",\n  "carrier": "FedEx Express",\n  "tracking": "FX-982194821",\n  "items": [\n    { "name": "Minimalist Matte Black Desk Mat", "qty": 1, "price": 48.00 },\n    { "name": "Stealth Black PBT Keycaps Set", "qty": 1, "price": 60.00 }\n  ],\n  "total": 108.00,\n  "eta": "Today by 5:30 PM"\n}`;
    } else if (type === 'stock') {
      terminalEl.innerHTML = `
        <span style="color:#64748b;">// 1. Incoming shopper question:</span><br>
        <span style="color:#fff;">"Is the Stealth Black PBT Keycaps Set in stock?"</span><br><br>
        <span style="color:#64748b;">// 2. Warehouse REST & SQL Inventory Query:</span><br>
        <span class="sim-sql-kw">SELECT</span> sku, product_name, stock_qty, warehouse_shelf, reorder_point<br>
        <span class="sim-sql-kw">FROM</span> inventory_items<br>
        <span class="sim-sql-kw">WHERE</span> sku = <span class="sim-sql-str">'SKU-002'</span>;
      `;
      jsonBody.textContent = `{\n  "sku": "SKU-002",\n  "product_name": "Stealth Black PBT Keycaps Set",\n  "stock_qty": 34,\n  "status": "in_stock",\n  "warehouse_shelf": "W3-B12",\n  "ships_in": "24 hours"\n}`;
    } else if (type === 'policy') {
      terminalEl.innerHTML = `
        <span style="color:#64748b;">// 1. Incoming shopper question:</span><br>
        <span style="color:#fff;">"What is your return policy?"</span><br><br>
        <span style="color:#64748b;">// 2. Rule evaluation: rule_code = 'RETURN_POLICY_30D'</span><br>
        <span class="sim-sql-kw">SELECT</span> rule_key, condition_type, action_payload<br>
        <span class="sim-sql-kw">FROM</span> store_rules<br>
        <span class="sim-sql-kw">WHERE</span> rule_key = <span class="sim-sql-str">'RETURN_POLICY_30D'</span> <span class="sim-sql-kw">AND</span> active = <span class="sim-sql-num">1</span>;
      `;
      jsonBody.textContent = `{\n  "rule_key": "RETURN_POLICY_30D",\n  "title": "30-Day Hassle-Free Returns",\n  "conditions": { "order_within_days": 30, "unopened_seal": true },\n  "return_portal_url": "https://mind-chat-323j.vercel.app/returns",\n  "refund_method": "original_payment_method"\n}`;
    }

    setTimeout(() => {
      if (statusBadge) {
        statusBadge.innerHTML = '⚡ 38ms EXECUTION (ZERO-AI)';
        statusBadge.style.color = '#10b981';
      }
    }, 150);
  },

  // -------------------------------------------------------------
  // INBOX LOGIC
  // -------------------------------------------------------------
  async loadConversations() {
    try {
      const res = await fetch('/api/inbox/conversations');
      const data = await res.json();
      this.conversations = data.conversations || [];

      const countBadge = document.getElementById('dash-inbox-count');
      if (countBadge) countBadge.textContent = this.conversations.length;

      this.renderConversationList();

      if (this.activeConvId) {
        this.selectConversation(this.activeConvId, false);
      } else if (this.conversations.length > 0) {
        this.selectConversation(this.conversations[0].id, true);
      }
    } catch (err) {
      console.error(err);
    }
  },

  renderConversationList() {
    const listEl = document.getElementById('inbox-conv-list');
    if (!listEl) return;

    if (this.conversations.length === 0) {
      listEl.innerHTML = `
        <li style="padding:2rem 1rem; text-align:center; color:var(--text-muted); font-size:0.85rem;">
          No customer conversations yet.<br>Test the widget on the demo store to start one!
        </li>
      `;
      return;
    }

    listEl.innerHTML = this.conversations.map(c => {
      const lastMsg = c.messages && c.messages.length > 0 ? c.messages[c.messages.length - 1] : { text: 'Session started', timestamp: c.created_at };
      const isActive = c.id === this.activeConvId ? 'active' : '';
      const timeStr = new Date(lastMsg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const takeoverBadge = c.context && c.context.human_takeover ? '<span class="badge-takeover">Human Active</span>' : '';

      return `
        <li class="conv-item ${isActive}" onclick="app.selectConversation('${c.id}', true)">
          <div class="conv-header">
            <span class="conv-name">${this.escapeHtml(c.customer.name || 'Store Visitor')}</span>
            <span class="conv-time">${timeStr}</span>
          </div>
          <div class="conv-preview">${this.escapeHtml(lastMsg.text)}</div>
          <div class="conv-badges">
            <span class="badge-channel">${c.source || 'Store Web'}</span>
            ${takeoverBadge}
          </div>
        </li>
      `;
    }).join('');
  },

  async selectConversation(convId, scrollToBottom = true) {
    this.activeConvId = convId;
    this.renderConversationList();

    const conv = this.conversations.find(c => c.id === convId);
    if (!conv) return;

    const nameEl = document.getElementById('chat-header-name');
    const emailEl = document.getElementById('chat-header-email');
    const avatarEl = document.getElementById('chat-header-avatar');
    if (nameEl) nameEl.textContent = conv.customer.name || 'Store Visitor';
    if (emailEl) emailEl.textContent = `${conv.customer.email || 'visitor@guest.com'} • Channel: ${conv.source || 'Store Web'}`;
    if (avatarEl) avatarEl.textContent = (conv.customer.name || 'V').charAt(0).toUpperCase();

    const takeoverBtn = document.getElementById('btn-toggle-takeover');
    if (takeoverBtn) {
      if (conv.context && conv.context.human_takeover) {
        takeoverBtn.textContent = 'Release to Auto-Bot';
        takeoverBtn.className = 'btn btn-primary btn-sm';
      } else {
        takeoverBtn.textContent = 'Take Over Conversation';
        takeoverBtn.className = 'btn btn-secondary btn-sm';
      }
    }

    const msgContainer = document.getElementById('chat-messages-container');
    if (msgContainer) {
      msgContainer.innerHTML = conv.messages.map(m => {
        const isUser = m.sender === 'user';
        const isAgent = m.sender === 'agent';
        const senderClass = isUser ? 'user' : (isAgent ? 'agent' : 'bot');
        const senderLabel = isUser ? (conv.customer.name || 'Customer') : (isAgent ? `Support Agent (${m.agentName || 'You'})` : 'RuleMind Engine');
        const timeStr = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let ruleDebugHtml = '';
        if (m.matchedRule) {
          ruleDebugHtml = `<div class="msg-rule-debug">⚡ Rule: ${m.matchedRule.name} ${m.dbActionExecuted ? '| DB Query Executed' : ''}</div>`;
        }

        return `
          <div class="msg-row ${senderClass}">
            <div class="msg-meta">
              <span>${senderLabel}</span>
              <span>•</span>
              <span>${timeStr}</span>
            </div>
            <div class="msg-body">${this.formatMarkdown(m.text)}</div>
            ${ruleDebugHtml}
          </div>
        `;
      }).join('');

      if (scrollToBottom) {
        msgContainer.scrollTop = msgContainer.scrollHeight;
      }
    }

    this.updateCustomer360(conv);
  },

  async updateCustomer360(conv) {
    const custName = conv.customer.name || 'Store Visitor';
    const custEmail = conv.customer.email || 'visitor@guest.com';

    const nameEl = document.getElementById('cust-360-name');
    if (!nameEl) return;

    nameEl.textContent = custName;
    document.getElementById('cust-360-email').textContent = custEmail;
    document.getElementById('cust-360-channel').textContent = `Source: ${conv.source || 'Storefront'}`;

    try {
      const res = await fetch('/api/database/orders');
      const data = await res.json();
      const userOrders = data.orders.filter(o => 
        (conv.customer.email && o.customer_email.toLowerCase() === conv.customer.email.toLowerCase()) ||
        (o.customer_name && o.customer_name.toLowerCase().includes(custName.toLowerCase()))
      );

      const totalSpent = userOrders.reduce((sum, o) => sum + (o.total_price || 0), 0);
      document.getElementById('cust-360-ltv').textContent = `$${totalSpent.toFixed(2)}`;
      document.getElementById('cust-360-orders').textContent = userOrders.length;

      const ordersListEl = document.getElementById('cust-360-orders-list');
      if (userOrders.length === 0) {
        ordersListEl.innerHTML = `<div style="font-size:0.8rem; color:var(--text-muted);">No past orders found for this email.</div>`;
      } else {
        ordersListEl.innerHTML = userOrders.map(o => `
          <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-radius:var(--radius-sm); padding:0.65rem;">
            <div style="display:flex; justify-content:space-between; font-weight:600; font-size:0.82rem;">
              <span>Order #${o.order_id}</span>
              <span style="color:var(--accent-green);">$${o.total_price.toFixed(2)}</span>
            </div>
            <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">
              Status: <strong>${o.status}</strong> (${o.carrier})
            </div>
          </div>
        `).join('');
      }

      const diagEl = document.getElementById('cust-360-diagnostics');
      const lastBotMsg = [...conv.messages].reverse().find(m => m.sender === 'bot');
      if (lastBotMsg && lastBotMsg.matchedRule) {
        diagEl.innerHTML = `
          <strong>Active Rule:</strong> ${lastBotMsg.matchedRule.name}<br>
          <strong>Action Type:</strong> ${lastBotMsg.matchedRule.action_type}<br>
          <strong>DB Query:</strong> ${lastBotMsg.dbQuery || 'None'}<br>
          <strong>State Awaiting:</strong> ${conv.context ? conv.context.awaiting || 'None' : 'None'}
        `;
      } else {
        diagEl.innerHTML = 'No active rule evaluation';
      }
    } catch (e) {
      console.error(e);
    }
  },

  async sendAgentReply() {
    if (!this.activeConvId) {
      alert('Please select a conversation first.');
      return;
    }
    const input = document.getElementById('agent-reply-input');
    const text = input.value.trim();
    if (!text) return;

    input.value = '';

    try {
      const res = await fetch(`/api/inbox/conversation/${this.activeConvId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, agentName: 'Support Agent' })
      });
      const data = await res.json();
      if (data.success) {
        this.loadConversations();
      }
    } catch (err) {
      console.error(err);
    }
  },

  async toggleTakeover() {
    if (!this.activeConvId) return;
    const conv = this.conversations.find(c => c.id === this.activeConvId);
    if (!conv) return;

    const currentStatus = conv.context && conv.context.human_takeover;
    const newStatus = !currentStatus;

    try {
      await fetch(`/api/inbox/conversation/${this.activeConvId}/takeover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: newStatus })
      });
      this.loadConversations();
    } catch (err) {
      console.error(err);
    }
  },

  refreshInbox() {
    this.loadConversations();
  },

  startPolling() {
    setInterval(() => {
      const dash = document.getElementById('view-dashboard');
      const isDashVisible = dash && dash.classList.contains('active');
      if (this.currentUser && isDashVisible) {
        if (this.currentDetailBotId) {
          this.loadBotDetail(this.currentDetailBotId, { silent: true });
        } else {
          this.loadBots();
        }
      }
      if (this.currentDashTab === 'sub-inbox' && this.currentUser) {
        this.loadConversations();
      }
    }, 5000);
  },

  // -------------------------------------------------------------
  // RULE STUDIO
  // -------------------------------------------------------------
  async loadRules() {
    try {
      const res = await fetch('/api/rules');
      const data = await res.json();
      this.rules = data.rules || [];
      this.renderRulesTable();
    } catch (err) {
      console.error(err);
    }
  },

  renderRulesTable() {
    const tbody = document.getElementById('rules-table-body');
    if (!tbody) return;

    tbody.innerHTML = this.rules.map(rule => {
      const triggersHtml = (rule.triggers || []).map(t => `<span class="trigger-tag">${t}</span>`).join('');
      const actionColor = rule.action_type.startsWith('CHECK') ? 'var(--accent-green)' : 'var(--accent-blue)';

      return `
        <tr>
          <td>
            <label class="toggle-switch">
              <input type="checkbox" ${rule.is_active ? 'checked' : ''} onchange="app.toggleRuleActive('${rule.id}')">
              <span class="toggle-slider"></span>
            </label>
          </td>
          <td>
            <div style="font-weight:600; color:var(--text-primary);">${this.escapeHtml(rule.name)}</div>
            <div style="font-size:0.75rem; color:var(--text-muted); font-family:var(--font-mono);">intent: ${rule.intent}</div>
          </td>
          <td style="max-width:280px;">
            ${triggersHtml || '-'}
            ${rule.pattern ? `<div style="font-size:0.7rem; color:var(--text-muted); font-family:monospace;">Regex: ${rule.pattern}</div>` : ''}
          </td>
          <td>
            <span style="font-family:monospace; font-size:0.78rem; font-weight:600; color:${actionColor};">
              ${rule.action_type}
            </span>
          </td>
          <td style="max-width:260px; font-size:0.78rem; color:var(--text-secondary);">
            <div style="max-height:45px; overflow:hidden; text-overflow:ellipsis;">${this.escapeHtml(rule.response_template || '-')}</div>
          </td>
          <td style="text-align:right;">
            <button class="btn btn-secondary btn-sm" onclick="app.deleteRule('${rule.id}')">Delete</button>
          </td>
        </tr>
      `;
    }).join('');
  },

  async toggleRuleActive(ruleId) {
    try {
      await fetch(`/api/rules/${ruleId}/toggle`, { method: 'POST' });
      this.loadRules();
    } catch (e) {
      console.error(e);
    }
  },

  async deleteRule(ruleId) {
    if (!confirm('Are you sure you want to delete this rule?')) return;
    try {
      await fetch(`/api/rules/${ruleId}`, { method: 'DELETE' });
      this.loadRules();
    } catch (e) {
      console.error(e);
    }
  },

  openNewRuleModal() {
    const name = prompt('Rule Name:');
    if (!name) return;
    const triggers = prompt('Trigger keywords (comma separated):', 'shipping, tracking, package');
    const template = prompt('Response Template (use {{order_id}}, {{status}} etc):', 'Your order details are confirmed in our database.');

    fetch('/api/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        triggers,
        action_type: 'DIRECT_RESPONSE',
        response_template: template
      })
    }).then(() => this.loadRules());
  },

  // -------------------------------------------------------------
  // DATABASE EXPLORER
  // -------------------------------------------------------------
  async loadDatabaseData() {
    try {
      const [ordersRes, productsRes, customersRes, promosRes] = await Promise.all([
        fetch('/api/database/orders'),
        fetch('/api/database/products'),
        fetch('/api/database/customers'),
        fetch('/api/database/promotions')
      ]);

      this.dbStore = {
        orders: (await ordersRes.json()).orders || [],
        products: (await productsRes.json()).products || [],
        customers: (await customersRes.json()).customers || [],
        promotions: (await promosRes.json()).promotions || []
      };

      const cOrders = document.getElementById('count-orders');
      if (cOrders) cOrders.textContent = this.dbStore.orders.length;
      const cProducts = document.getElementById('count-products');
      if (cProducts) cProducts.textContent = this.dbStore.products.length;
      const cCustomers = document.getElementById('count-customers');
      if (cCustomers) cCustomers.textContent = this.dbStore.customers.length;
      const cPromos = document.getElementById('count-promotions');
      if (cPromos) cPromos.textContent = this.dbStore.promotions.length;

      this.renderDbTable(this.activeDbTab);
    } catch (err) {
      console.error(err);
    }
  },

  switchDbTab(tabName, btn) {
    this.activeDbTab = tabName;
    document.querySelectorAll('.db-tab-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    this.renderDbTable(tabName);
  },

  renderDbTable(tableType) {
    const tableEl = document.getElementById('db-active-table');
    if (!tableEl || !this.dbStore) return;

    if (tableType === 'orders') {
      tableEl.innerHTML = `
        <thead>
          <tr>
            <th>Order #</th>
            <th>Customer</th>
            <th>Platform</th>
            <th>Status</th>
            <th>Carrier & Tracking</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          ${this.dbStore.orders.map(o => `
            <tr>
              <td style="font-weight:700; color:var(--text-primary);">#${o.order_id}</td>
              <td>${this.escapeHtml(o.customer_name)}<div style="font-size:0.75rem; color:var(--text-muted);">${o.customer_email}</div></td>
              <td><span class="badge-channel">${o.source}</span></td>
              <td><span class="brand-badge" style="font-size:0.7rem;">${o.status}</span></td>
              <td style="font-family:monospace; font-size:0.75rem;">${o.carrier} (${o.tracking_code})</td>
              <td style="font-weight:700; color:var(--text-primary);">$${o.total_price.toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      `;
    } else if (tableType === 'products') {
      tableEl.innerHTML = `
        <thead>
          <tr>
            <th>SKU</th>
            <th>Product Title</th>
            <th>Category</th>
            <th>Stock</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          ${this.dbStore.products.map(p => `
            <tr>
              <td style="font-family:monospace; font-weight:700;">${p.sku}</td>
              <td style="font-weight:600; color:var(--text-primary);">${this.escapeHtml(p.title)}</td>
              <td>${p.category}</td>
              <td><span class="brand-badge">${p.stock_qty} units</span></td>
              <td style="font-weight:700; color:var(--text-primary);">$${p.price.toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      `;
    } else if (tableType === 'customers') {
      tableEl.innerHTML = `
        <thead>
          <tr>
            <th>Customer</th>
            <th>Email</th>
            <th>Platform</th>
            <th>Orders</th>
            <th>Lifetime Spend</th>
          </tr>
        </thead>
        <tbody>
          ${this.dbStore.customers.map(c => `
            <tr>
              <td style="font-weight:600; color:var(--text-primary);">${this.escapeHtml(c.name)}</td>
              <td>${c.email}</td>
              <td><span class="badge-channel">${c.source}</span></td>
              <td>${c.orders_count}</td>
              <td style="font-weight:700; color:var(--accent-green);">$${c.total_spent.toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      `;
    } else if (tableType === 'promotions') {
      tableEl.innerHTML = `
        <thead>
          <tr>
            <th>Coupon Code</th>
            <th>Discount Value</th>
            <th>Description</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${this.dbStore.promotions.map(p => `
            <tr>
              <td style="font-family:monospace; font-weight:700; color:var(--text-primary);">${p.code}</td>
              <td style="font-weight:600; color:var(--accent-green);">${p.discount}</td>
              <td style="color:var(--text-secondary);">${p.description}</td>
              <td><span class="brand-badge" style="font-size:0.7rem;">${p.status}</span></td>
            </tr>
          `).join('')}
        </tbody>
      `;
    }
  },

  openAddOrderModal() {
    const orderId = prompt('Enter Order Number:', Math.floor(1050 + Math.random() * 8000));
    if (!orderId) return;
    const name = prompt('Customer Name:', 'Bruce Wayne');
    const email = prompt('Customer Email:', 'bruce@wayne-enterprises.com');

    fetch('/api/database/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: String(orderId),
        customer_name: name || 'Customer',
        customer_email: email || 'customer@example.com',
        source: 'Shopify Storefront',
        status: 'Out for Delivery',
        carrier: 'FedEx Priority',
        tracking_code: `FX-${Math.floor(10000000 + Math.random() * 90000000)}`,
        estimated_delivery: 'Today by 4:00 PM',
        total_price: 199.00,
        currency: 'USD',
        items: [{ title: 'Stealth Black PBT Keycaps Set', qty: 2, price: 69.00 }]
      })
    }).then(() => {
      this.loadDatabaseData();
      alert(`Order #${orderId} added to store database! Try querying it in the chat widget.`);
    });
  },

  async simulateShopifyWebhook() {
    const orderNum = Math.floor(1050 + Math.random() * 8000);
    await fetch('/api/integrations/shopify/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-shopify-topic': 'orders/create' },
      body: JSON.stringify({ order_number: orderNum, customer_name: 'Shopify Buyer', email: `buyer${orderNum}@shopify.com`, total_price: '145.00' })
    });
    alert(`🎉 Shopify Webhook Simulated! Order #${orderNum} added.`);
    this.loadDatabaseData();
  },

  async simulateWooCommerceWebhook() {
    const orderNum = Math.floor(1050 + Math.random() * 8000);
    await fetch('/api/integrations/woocommerce/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-wc-webhook-topic': 'order.created' },
      body: JSON.stringify({ id: orderNum, status: 'completed', total: '89.00', billing: { first_name: 'Woo', last_name: 'Merchant', email: `wc${orderNum}@wp.org` } })
    });
    alert(`🎉 WooCommerce Webhook Simulated! Order #${orderNum} added.`);
    this.loadDatabaseData();
  },

  // -------------------------------------------------------------
  // UTILITIES
  // -------------------------------------------------------------
  formatMarkdown(text) {
    if (!text) return '';
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  },

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
};

// Expose globally to window
window.app = app;
window.RuleMindApp = app;

// Delegated click listener fallback
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.getAttribute('data-action');
  if (action === 'login') app.openAuthModal('login');
  else if (action === 'signup') app.openAuthModal('signup');
  else if (action === 'dashboard') app.showDashboard();
  else if (action === 'logout') app.logout();
  else if (action === 'demo') app.triggerDemoChat();
});

// Robust DOM initialization
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    app.init();
  });
} else {
  app.init();
}
