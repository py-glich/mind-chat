/**
 * RuleMind Embeddable Chat Widget
 * Minimalist Black Theme • Zero-AI Deterministic Rule Engine
 * Compatible with: Shopify, WordPress / WooCommerce, Custom HTML Websites
 */
(function() {
  if (window.RuleMindWidget) return;

  // 1. Detect script attributes
  const currentScript = document.currentScript || (function() {
    const scripts = document.getElementsByTagName('script');
    for (let i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].src && scripts[i].src.includes('widget.js')) return scripts[i];
    }
    return null;
  })();

  const scriptOrigin = (function() {
    try {
      if (currentScript && currentScript.src && /^https?:\/\//i.test(currentScript.src)) {
        return new URL(currentScript.src).origin;
      }
    } catch (e) {}
    return (window.location.origin && /^https?:\/\//i.test(window.location.origin))
      ? window.location.origin
      : 'https://mind-chat-323j.vercel.app';
  })();

  const SERVER_URL = ((currentScript && currentScript.getAttribute('data-server')) || scriptOrigin).replace(/\/+$/, '');
  const EXPLICIT_BOT_ID = (currentScript && currentScript.getAttribute('data-bot-id')) || null;
  let savedActiveBotId = null;
  try {
    savedActiveBotId = !EXPLICIT_BOT_ID ? localStorage.getItem('rulemind_active_bot_id') : null;
  } catch (e) {}
  let currentBotId = EXPLICIT_BOT_ID || savedActiveBotId || 'bot-default';
  const STORE_SOURCE = (currentScript && currentScript.getAttribute('data-source')) || 'Storefront Web';
  const BOT_NAME = (currentScript && currentScript.getAttribute('data-bot-name')) || 'MindChat Support';
  const PRIMARY_COLOR = (currentScript && currentScript.getAttribute('data-primary-color')) || '#0021ff';
  const GREETING = (currentScript && currentScript.getAttribute('data-greeting')) || '👋 Welcome to our store support desk! I am powered by deterministic store rules and live database lookups.';
  const POSITION = (currentScript && currentScript.getAttribute('data-position')) === 'bottom-left' ? 'left' : 'right';
  const CUST_NAME = (currentScript && currentScript.getAttribute('data-customer-name')) || 'Store Visitor';
  const CUST_EMAIL = (currentScript && currentScript.getAttribute('data-customer-email')) || 'visitor@store.com';

  const STORAGE_KEY = 'rulemind_conv_id';
  let conversationId = null;
  try { conversationId = localStorage.getItem(STORAGE_KEY) || null; } catch (e) {}
  let isOpen = false;

  // 2. Inject CSS
  const style = document.createElement('style');
  style.id = 'rulemind-widget-styles';
  style.textContent = `
    .rm-widget-root {
      --rm-accent: ${PRIMARY_COLOR};
      position: fixed;
      bottom: 24px;
      ${POSITION}: 24px;
      z-index: 999999;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #ffffff;
      -webkit-font-smoothing: antialiased;
    }

    /* Floating Launcher Button */
    .rm-launcher {
      width: 58px;
      height: 58px;
      border-radius: 50%;
      background: var(--rm-accent);
      color: #ffffff;
      border: 2px solid #ffffff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 10px 28px rgba(0, 33, 255, 0.35);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
    }

    .rm-launcher:hover {
      transform: scale(1.08) translateY(-2px);
      box-shadow: 0 14px 34px rgba(0, 33, 255, 0.55);
    }

    .rm-launcher-icon {
      width: 26px;
      height: 26px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: transform 0.2s ease;
    }

    .rm-launcher .rm-status-dot {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 12px;
      height: 12px;
      background: #10b981;
      border: 2px solid #ffffff;
      border-radius: 50%;
      box-shadow: 0 0 8px #10b981;
    }

    /* Chat Window */
    .rm-chat-box {
      position: absolute;
      bottom: 74px;
      ${POSITION}: 0;
      width: 380px;
      height: 560px;
      max-width: calc(100vw - 32px);
      max-height: calc(100vh - 110px);
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 18px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 25px 60px rgba(0, 33, 255, 0.12), 0 8px 30px rgba(0, 0, 0, 0.08);
      opacity: 0;
      transform: translateY(12px) scale(0.97);
      pointer-events: none;
      transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .rm-chat-box.open {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: all;
    }

    /* Header */
    .rm-header {
      padding: 14px 18px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .rm-header-info {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .rm-avatar {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background: linear-gradient(135deg, #0021ff 0%, #2a00cd 100%);
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 13px;
      box-shadow: 0 2px 8px rgba(0, 33, 255, 0.3);
    }

    .rm-title-group h4 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: #101820;
    }

    .rm-subtitle {
      font-size: 11px;
      color: #0021ff;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .rm-close-btn {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      font-size: 18px;
      padding: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
    }

    .rm-close-btn:hover {
      color: #101820;
      background: #e2e8f0;
    }

    /* Message Body */
    .rm-body {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      background: #ffffff;
    }

    .rm-msg {
      max-width: 82%;
      font-size: 13px;
      line-height: 1.5;
      word-break: break-word;
      animation: rmFade 0.2s ease forwards;
    }

    @keyframes rmFade {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .rm-msg.user {
      align-self: flex-end;
      background: linear-gradient(135deg, #0021ff 0%, #2a00cd 100%);
      color: #ffffff;
      padding: 10px 14px;
      border-radius: 14px 14px 2px 14px;
      box-shadow: 0 4px 12px rgba(0, 33, 255, 0.25);
    }

    .rm-msg.bot {
      align-self: flex-start;
      background: #f1f5f9;
      color: #101820;
      padding: 12px 14px;
      border-radius: 14px 14px 14px 2px;
      border: 1px solid #e2e8f0;
    }

    .rm-msg.agent {
      align-self: flex-start;
      background: #ecfdf5;
      color: #065f46;
      padding: 12px 14px;
      border-radius: 14px 14px 14px 2px;
      border: 1px solid #10b981;
    }

    .rm-rule-badge {
      font-size: 10px;
      color: #0021ff;
      margin-top: 6px;
      display: flex;
      align-items: center;
      gap: 4px;
      font-family: monospace;
      font-weight: 600;
    }

    /* Cards */
    .rm-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px;
      margin-top: 8px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
    }

    .rm-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      color: #101820;
      margin-bottom: 6px;
    }

    .rm-status-pill {
      font-size: 10px;
      padding: 2px 7px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid #10b981;
      color: #10b981;
      font-weight: 600;
      text-transform: uppercase;
    }

    /* Quick Reply Chips */
    .rm-quick-replies {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }

    .rm-chip {
      background: #edf4ff;
      border: 1px solid rgba(0, 33, 255, 0.2);
      color: #0021ff;
      font-size: 11px;
      font-weight: 600;
      padding: 5px 11px;
      border-radius: 20px;
      cursor: pointer;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .rm-msg code {
      background: rgba(0, 33, 255, 0.08);
      color: #0021ff;
      padding: 1px 5px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9em;
    }

    .rm-svg {
      display: inline-block;
      vertical-align: middle;
      flex-shrink: 0;
    }

    .rm-chip:hover {
      background: #0021ff;
      color: #ffffff;
      border-color: #0021ff;
    }

    /* Footer Input */
    .rm-footer {
      padding: 12px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .rm-input {
      flex: 1;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #101820;
      padding: 9px 12px;
      font-size: 13px;
      border-radius: 20px;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }

    .rm-input:focus {
      border-color: #0021ff;
      box-shadow: 0 0 0 3px rgba(0, 33, 255, 0.15);
    }

    .rm-send-btn {
      background: linear-gradient(135deg, #0021ff 0%, #2a00cd 100%);
      color: #ffffff;
      border: none;
      border-radius: 20px;
      padding: 9px 16px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(0, 33, 255, 0.3);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
      white-space: nowrap;
    }

    .rm-send-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 33, 255, 0.45);
    }

    .rm-watermark {
      text-align: center;
      font-size: 10px;
      font-weight: 600;
      color: #64748b;
      padding: 6px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
    }

    @media (max-width: 480px) {
      .rm-widget-root {
        bottom: 12px !important;
        right: 12px !important;
      }
      .rm-launcher {
        width: 50px !important;
        height: 50px !important;
      }
      .rm-chat-box {
        position: fixed !important;
        top: 12px !important;
        bottom: 74px !important;
        left: 12px !important;
        right: 12px !important;
        width: auto !important;
        height: auto !important;
        max-width: none !important;
        max-height: none !important;
        border-radius: 16px !important;
      }
    }
  `;
  document.head.appendChild(style);

  // 3. Create DOM Elements
  const root = document.createElement('div');
  root.className = 'rm-widget-root';
  root.innerHTML = `
    <!-- Floating Launcher -->
    <div class="rm-launcher" id="rm-launcher" title="Support Chat">
      <svg class="rm-launcher-icon" viewBox="0 0 24 24">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
      </svg>
      <div class="rm-status-dot"></div>
    </div>

    <!-- Chat Box -->
    <div class="rm-chat-box" id="rm-chat-box">
      <!-- Header -->
      <div class="rm-header">
        <div class="rm-header-info">
          <div class="rm-avatar" style="background: var(--rm-accent);">${BOT_NAME.charAt(0).toUpperCase()}</div>
          <div class="rm-title-group">
            <h4>${BOT_NAME}</h4>
            <div class="rm-subtitle">
              <span>●</span> Connected: ${STORE_SOURCE}
            </div>
          </div>
        </div>
        <button class="rm-close-btn" id="rm-close-btn">&times;</button>
      </div>

      <!-- Messages Stream -->
      <div class="rm-body" id="rm-body">
        <div class="rm-msg bot">
          ${GREETING}<br><br>
          How can I help you today?
          <div class="rm-quick-replies">
            <button class="rm-chip" onclick="RuleMindWidget.send('Track order #1042')"><svg class="rm-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg> Track Order #1042</button>
            <button class="rm-chip" onclick="RuleMindWidget.send('Return Policy')"><svg class="rm-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg> Return Policy</button>
            <button class="rm-chip" onclick="RuleMindWidget.send('Check desk mat stock')"><svg class="rm-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg> Check Stock</button>
            <button class="rm-chip" onclick="RuleMindWidget.send('Active discount codes')"><svg class="rm-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/></svg> Promo Codes</button>
            <button class="rm-chip" onclick="RuleMindWidget.send('Speak to human representative')"><svg class="rm-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> Human Agent</button>
          </div>
        </div>
      </div>

      <!-- Footer Input -->
      <form class="rm-footer" id="rm-form">
        <input type="text" class="rm-input" id="rm-input" placeholder="Type order #, product, or question..." autocomplete="off">
        <button type="submit" class="rm-send-btn" style="gap:5px;">Send <svg class="rm-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>
      </form>

      <div class="rm-watermark">
        Zero-AI Deterministic Rule Engine
      </div>
    </div>
  `;
  document.body.appendChild(root);

  // 4. Widget Logic
  const launcher = document.getElementById('rm-launcher');
  const chatBox = document.getElementById('rm-chat-box');
  const closeBtn = document.getElementById('rm-close-btn');
  const form = document.getElementById('rm-form');
  const input = document.getElementById('rm-input');
  const body = document.getElementById('rm-body');

  function toggle(open) {
    isOpen = (typeof open === 'boolean') ? open : !isOpen;
    chatBox.classList.toggle('open', isOpen);
    if (isOpen) {
      setTimeout(() => input.focus(), 150);
    }
  }

  launcher.addEventListener('click', () => toggle());
  closeBtn.addEventListener('click', () => toggle(false));

  function appendMessage(sender, text, options = {}) {
    const msgDiv = document.createElement('div');
    msgDiv.className = `rm-msg ${sender}`;

    // Markdown simple parse (escape raw HTML first)
    let parsedText = String(text || 'Sorry, I could not process that request.')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');

    msgDiv.innerHTML = parsedText;

    // Rule info badge
    if (options.matchedRule) {
      const badge = document.createElement('div');
      badge.className = 'rm-rule-badge';
      badge.innerHTML = `<svg class="rm-svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> Rule: ${options.matchedRule.name}`;
      msgDiv.appendChild(badge);
    }

    // Rich Cards (e.g. Order Tracking)
    if (options.richCard && options.richCard.type === 'order') {
      const order = options.richCard.data;
      const card = document.createElement('div');
      card.className = 'rm-card';
      card.innerHTML = `
        <div class="rm-card-header">
          <span>Order #${order.order_id}</span>
          <span class="rm-status-pill">${order.status}</span>
        </div>
        <div style="font-size:11px; color:#a1a1aa; line-height:1.4;">
          <strong>Carrier:</strong> ${order.carrier}<br>
          <strong>Tracking:</strong> <code>${order.tracking_code}</code><br>
          <strong>Est. Delivery:</strong> ${order.estimated_delivery}
        </div>
      `;
      msgDiv.appendChild(card);
    }

    // Quick Replies
    if (options.quickReplies && options.quickReplies.length > 0) {
      const qrDiv = document.createElement('div');
      qrDiv.className = 'rm-quick-replies';
      options.quickReplies.forEach(qr => {
        const btn = document.createElement('button');
        btn.className = 'rm-chip';
        btn.type = 'button';
        btn.textContent = qr;
        btn.onclick = () => sendMessage(qr);
        qrDiv.appendChild(btn);
      });
      msgDiv.appendChild(qrDiv);
    }

    body.appendChild(msgDiv);
    body.scrollTop = body.scrollHeight;
  }

  async function sendMessage(text) {
    const msg = (text || input.value).trim();
    if (!msg) return;

    if (!text) input.value = '';

    appendMessage('user', msg);

    const qs = `botId=${encodeURIComponent(currentBotId)}&message=${encodeURIComponent(msg)}&source=${encodeURIComponent(STORE_SOURCE)}` +
      (conversationId ? `&conversationId=${encodeURIComponent(conversationId)}` : '');

    function sendViaJsonp() {
      return new Promise((resolve, reject) => {
        const cbName = '__rm_cb_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
        const sc = document.createElement('script');
        const timer = setTimeout(() => { cleanup(); reject(new Error('Timeout')); }, 10000);
        function cleanup() { clearTimeout(timer); try { delete window[cbName]; } catch (e) {} if (sc.parentNode) sc.parentNode.removeChild(sc); }
        window[cbName] = (d) => { cleanup(); resolve(d); };
        sc.onerror = () => { cleanup(); reject(new Error('JSONP failed')); };
        sc.src = `${SERVER_URL}/api/chat/message?${qs}&callback=${cbName}`;
        document.head.appendChild(sc);
      });
    }

    try {
      let data = null;
      let resOk = true;
      try {
        const res = await fetch(`${SERVER_URL}/api/chat/message`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({
            conversationId: conversationId,
            botId: currentBotId,
            message: msg,
            source: STORE_SOURCE,
            customer: { name: CUST_NAME, email: CUST_EMAIL }
          })
        });
        resOk = res.ok;
        data = await res.json();
      } catch (postErr) {
        try {
          const resGet = await fetch(`${SERVER_URL}/api/chat/message?${qs}`);
          resOk = resGet.ok;
          data = await resGet.json();
        } catch (getErr) {
          data = await sendViaJsonp();
          resOk = Boolean(data && data.success !== false);
        }
      }

      if (!resOk || !data || data.success === false) {
        appendMessage('bot', (data && (data.reply || data.error)) || '⚠️ Unable to process message right now.');
        return;
      }

      if (data.conversationId) {
        conversationId = data.conversationId;
        try { localStorage.setItem(STORAGE_KEY, conversationId); } catch (storageErr) {}
      }

      appendMessage('bot', data.reply, {
        matchedRule: data.matchedRule,
        richCard: data.richCard,
        quickReplies: data.quickReplies
      });

      // Notify host dashboard so unanswered logs & restock requests update immediately
      try {
        window.dispatchEvent(new CustomEvent('rulemind:chat-response', {
          detail: {
            botId: (data && data.botId) || currentBotId,
            message: msg,
            customer: { name: CUST_NAME, email: CUST_EMAIL },
            response: data
          }
        }));
      } catch (evtErr) {}

    } catch (err) {
      console.error('RuleMind send error:', err);
      appendMessage('bot', '⚠️ Connection error. Please ensure the RuleMind backend is running.');
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    sendMessage();
  });

  // Global API
  window.RuleMindWidget = {
    toggle,
    open: () => { if (!isOpen) toggle(); },
    close: () => { if (isOpen) toggle(); },
    send: sendMessage,
    setBotId: (id) => {
      if (id && id !== currentBotId) {
        currentBotId = id;
        conversationId = null;
        localStorage.removeItem(STORAGE_KEY);
      }
      if (id && !EXPLICIT_BOT_ID) {
        try { localStorage.setItem('rulemind_active_bot_id', id); } catch (e) {}
      }
    },
    getBotId: () => currentBotId
  };
})();
