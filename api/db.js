const fs = require('fs');
const path = require('path');

const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
const DATA_DIR = isVercel ? '/tmp' : path.join(__dirname, '../data');
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (e) {
  // Read-only filesystem on serverless handled gracefully
}

const DB_FILE = path.join(DATA_DIR, 'store_db.json');

// Initial seed data representing real-world Shopify / WooCommerce store
const INITIAL_DATA = {
  rules: [
    {
      id: 'rule-order-track',
      name: 'Order Tracking & Status',
      intent: 'order_status',
      trigger_type: 'keywords',
      triggers: ['track order', 'track my order', 'track package', 'order status', 'where is my order', 'where is order', 'delivery update', 'package', 'tracking'],
      pattern: '(?:#|order\\s*(?:id|number|num|no\\.?)?\\s*#?\\s*|tracking\\s*(?:id|code|number)?\\s*#?\\s*)([0-9]{4,8})\\b',
      action_type: 'CHECK_ORDER',
      db_table: 'orders',
      lookup_field: 'order_id',
      response_template: '📦 **Order #{{order_id}} Found!**\n\n' +
        '• **Customer:** {{customer_name}}\n' +
        '• **Status:** {{status}}\n' +
        '• **Carrier:** {{carrier}}\n' +
        '• **Tracking Number:** `{{tracking_code}}`\n' +
        '• **Estimated Delivery:** {{estimated_delivery}}\n' +
        '• **Total:** ${{total_price}}\n\n' +
        '**Items Ordered:**\n{{items_list}}\n\n' +
        'Need to change shipping address or report an issue?',
      fallback_template: '⚠️ **Order Not Found in Database**\n\n' +
        'We checked the store database but could not find an order matching "**{{query}}**".\n\n' +
        '💡 **Tips:**\n' +
        '• Enter your 4-digit order number (e.g. **#1042** or **1043**)\n' +
        '• Or enter the email address used at checkout.',
      prompt_missing: '🔍 **Look up your Order:**\n\nPlease enter your **Order Number** (e.g. **#1042**) or the **Email Address** you used at checkout.',
      quick_replies: ['Try #1042', 'Try #1043', 'Speak with Agent', 'Return Policy'],
      priority: 1,
      is_active: true
    },
    {
      id: 'rule-return-refund',
      name: 'Returns & Refund Policy',
      intent: 'return_policy',
      trigger_type: 'keywords',
      triggers: ['return', 'refund', 'exchange', 'money back', 'send back', 'cancel order', 'return item'],
      action_type: 'DIRECT_RESPONSE',
      response_template: '🔄 **Return & Refund Policy:**\n\n' +
        '• **Window:** 30 days from delivery date.\n' +
        '• **Condition:** Items must be in original condition with tags and packaging intact.\n' +
        '• **Refund Processing:** Issued back to your original payment method within 3–5 business days of receipt.\n' +
        '• **Return Fee:** Free prepaid return label for all domestic orders!\n\n' +
        'To initiate a return right now, please provide your **Order #** or type **"human agent"**.',
      quick_replies: ['Start a Return', 'Track Order', 'Speak with Agent'],
      priority: 2,
      is_active: true
    },
    {
      id: 'rule-product-stock',
      name: 'Product Stock & Price Check',
      intent: 'product_lookup',
      trigger_type: 'keywords',
      triggers: ['in stock', 'out of stock', 'stock', 'inventory', 'desk mat', 'keycaps', 'light bar', 'cable organizer', 'cable sorter', 'sku-001', 'sku-002', 'sku-003', 'sku-004'],
      action_type: 'CHECK_PRODUCT',
      db_table: 'products',
      lookup_field: 'sku_or_title',
      response_template: '🏷️ **Product In Database:**\n\n' +
        '• **Product:** {{title}}\n' +
        '• **Price:** ${{price}}\n' +
        '• **Availability:** {{stock_status}}\n' +
        '• **Warehouse Qty:** {{stock_qty}} units remaining\n' +
        '• **SKU:** `{{sku}}`\n\n' +
        'Would you like a checkout link or have questions about specs?',
      fallback_template: '🔍 We checked our current inventory catalog but couldn\'t find an exact match for "{{query}}".\n\nHere are some of our popular available items:\n• Minimalist Matte Black Desk Mat ($39.00)\n• Stealth Black PBT Keycaps ($69.00)\n• Ultra-slim Monitor Light Bar ($89.00)',
      quick_replies: ['Check Desk Mat', 'Check Keycaps', 'Check Promo Codes'],
      priority: 3,
      is_active: true
    },
    {
      id: 'rule-discounts',
      name: 'Discounts & Coupon Codes',
      intent: 'promotions',
      trigger_type: 'keywords',
      triggers: ['discount', 'coupon', 'promo', 'promo code', 'discount code', 'voucher', 'sale', 'special deal', 'special offer', 'discount offer'],
      action_type: 'CHECK_PROMOTION',
      db_table: 'promotions',
      response_template: '🎉 **Active Store Coupons & Deals:**\n\n' +
        '{{promotions_list}}\n\n' +
        '👉 Apply these codes at checkout on your Shopify or WordPress store.',
      quick_replies: ['Apply WELCOME10', 'Browse Products', 'Track Order'],
      priority: 4,
      is_active: true
    },
    {
      id: 'rule-human-escalate',
      name: 'Live Agent Escalation',
      intent: 'human_takeover',
      trigger_type: 'keywords',
      triggers: ['human', 'agent', 'person', 'representative', 'support team', 'talk to someone', 'operator', 'real person', 'help me'],
      action_type: 'ESCALATE_HUMAN',
      response_template: '👨‍💼 **Routing you to a Live Support Agent...**\n\n' +
        'Your conversation has been flagged in our **Unified Support Desk**.\n\n' +
        '• **Queue Status:** Next in line\n' +
        '• **Average Response Time:** ~2 minutes\n' +
        '• **Agent Notification:** Sent\n\n' +
        'Please describe your request below and an agent will join this thread.',
      quick_replies: ['Never mind, check order', 'Store Hours'],
      priority: 5,
      is_active: true
    },
    {
      id: 'rule-business-hours',
      name: 'Store Hours & Contact',
      intent: 'business_hours',
      trigger_type: 'keywords',
      triggers: ['store hours', 'business hours', 'opening hours', 'when are you open', 'hours', 'timing', 'phone number', 'contact info', 'email address', 'where are you located'],
      action_type: 'DIRECT_RESPONSE',
      response_template: '🕒 **Store Hours & Contact Info:**\n\n' +
        '• **Online Store:** Open 24/7/365\n' +
        '• **Support Desk:** Monday – Friday, 8:00 AM – 7:00 PM EST\n' +
        '• **Email:** support@yourstore.com\n' +
        '• **Fulfillment Hub:** Austin, Texas, USA\n\n' +
        'All orders ship Monday through Friday before 3:00 PM EST.',
      quick_replies: ['Track Order', 'Return Policy', 'Speak with Agent'],
      priority: 6,
      is_active: true
    }
  ],
  orders: [
    {
      order_id: '1042',
      customer_name: 'Jane Doe',
      customer_email: 'jane@example.com',
      source: 'Shopify',
      status: 'Out for Delivery',
      carrier: 'FedEx Home Delivery',
      tracking_code: 'FX-982194821',
      estimated_delivery: 'Today by 5:30 PM',
      total_price: 108.00,
      currency: 'USD',
      items: [
        { title: 'Minimalist Matte Black Desk Mat', qty: 1, price: 39.00 },
        { title: 'Stealth Black PBT Keycaps Set', qty: 1, price: 69.00 }
      ],
      created_at: '2026-11-23T10:15:00Z',
      shipping_address: '742 Evergreen Terrace, Springfield, OR'
    },
    {
      order_id: '1043',
      customer_name: 'Alex Smith',
      customer_email: 'alex.smith@gmail.com',
      source: 'WordPress / WooCommerce',
      status: 'Shipped',
      carrier: 'DHL Express',
      tracking_code: 'DHL-48821901',
      estimated_delivery: 'Tomorrow, 2:00 PM',
      total_price: 89.00,
      currency: 'USD',
      items: [
        { title: 'Ultra-slim OLED Monitor Light Bar', qty: 1, price: 89.00 }
      ],
      created_at: '2026-11-24T14:22:00Z',
      shipping_address: '100 Sunset Blvd, Los Angeles, CA'
    },
    {
      order_id: '1044',
      customer_name: 'Sarah Connor',
      customer_email: 'sarah.c@techcorp.io',
      source: 'Custom Website',
      status: 'Processing in Fulfillment Hub',
      carrier: 'UPS Ground',
      tracking_code: '1Z999AA10123456784',
      estimated_delivery: 'Dispatching within 24 hours',
      total_price: 58.00,
      currency: 'USD',
      items: [
        { title: 'Minimalist Matte Black Desk Mat', qty: 1, price: 39.00 },
        { title: 'Magnetic Matte Cable Sorter', qty: 1, price: 19.00 }
      ],
      created_at: '2026-11-25T08:45:00Z',
      shipping_address: '450 Silicon Ave, Austin, TX'
    },
    {
      order_id: '1045',
      customer_name: 'Michael Scott',
      customer_email: 'michael@dundermifflin.com',
      source: 'Shopify',
      status: 'Delivered',
      carrier: 'USPS Priority Mail',
      tracking_code: '9405511206214309871234',
      estimated_delivery: 'Delivered Yesterday at 11:32 AM',
      total_price: 19.00,
      currency: 'USD',
      items: [
        { title: 'Magnetic Matte Cable Sorter', qty: 1, price: 19.00 }
      ],
      created_at: '2026-11-20T16:00:00Z',
      shipping_address: '1725 Slough Ave, Scranton, PA'
    }
  ],
  products: [
    {
      sku: 'SKU-001',
      title: 'Minimalist Matte Black Desk Mat',
      category: 'Desk Accessories',
      price: 39.00,
      stock_qty: 42,
      in_stock: true,
      description: 'Waterproof, microfiber ultra-smooth surface with anti-slip rubber base. 900x400mm.'
    },
    {
      sku: 'SKU-002',
      title: 'Stealth Black PBT Keycaps Set',
      category: 'Keyboards',
      price: 69.00,
      stock_qty: 15,
      in_stock: true,
      description: 'Double-shot thick PBT cherry profile keycaps with dark-on-dark stealth legends.'
    },
    {
      sku: 'SKU-003',
      title: 'Ultra-slim OLED Monitor Light Bar',
      category: 'Lighting',
      price: 89.00,
      stock_qty: 0,
      in_stock: false,
      description: 'Asymmetric optical design prevents screen glare. Touch dimming with wireless dial.'
    },
    {
      sku: 'SKU-004',
      title: 'Magnetic Matte Cable Sorter',
      category: 'Organization',
      price: 19.00,
      stock_qty: 88,
      in_stock: true,
      description: 'Neodymium magnetic base keeps charging cables neatly anchored to your desk edge.'
    }
  ],
  customers: [
    {
      id: 'cust-1',
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '+1 (555) 234-5678',
      total_spent: 342.00,
      orders_count: 3,
      source: 'Shopify',
      tags: ['VIP Customer', 'Repeat Buyer'],
      notes: 'Prefers matte black accessories.'
    },
    {
      id: 'cust-2',
      name: 'Alex Smith',
      email: 'alex.smith@gmail.com',
      phone: '+1 (555) 987-6543',
      total_spent: 89.00,
      orders_count: 1,
      source: 'WordPress',
      tags: ['New Customer'],
      notes: 'Inquired about monitor lighting.'
    },
    {
      id: 'cust-3',
      name: 'Sarah Connor',
      email: 'sarah.c@techcorp.io',
      phone: '+1 (555) 443-1290',
      total_spent: 198.00,
      orders_count: 2,
      source: 'Custom Website',
      tags: ['Corporate Account'],
      notes: 'Bulk inquiries.'
    }
  ],
  promotions: [
    {
      code: 'WELCOME10',
      discount: '10% OFF',
      min_spend: 0,
      status: 'Active',
      description: '10% discount on your entire first order'
    },
    {
      code: 'BLACKFRIDAY',
      discount: '25% OFF',
      min_spend: 50,
      status: 'Active',
      description: '25% off all accessories with orders above $50'
    },
    {
      code: 'FREESHIP',
      discount: 'FREE SHIPPING',
      min_spend: 30,
      status: 'Active',
      description: 'Free expedited courier delivery on orders above $30'
    }
  ],
  bots: [
    {
      id: 'bot-default',
      name: 'Apex Minimalist Store Bot',
      store_type: 'Shopify Storefront',
      store_name: 'Apex Minimalist Gear',
      theme: 'black',
      status: 'active',
      purpose: 'Order Tracking & Inventory Support',
      fallback_message: "I'm sorry, I don't have an exact answer for that yet. Would you like me to look up an order or connect you to our support specialist?",
      integration_status: 'connected',
      created_at: '2026-11-20T12:00:00Z',
      rules_count: 6,
      active_rules: ['rule-order-track', 'rule-return-refund', 'rule-product-stock', 'rule-discounts', 'rule-human-escalate', 'rule-business-hours'],
      custom_qa: [
        {
          id: 'qa-1',
          question: 'Do you ship internationally?',
          answer: 'Yes! We ship worldwide with FedEx and DHL Express. Delivery takes 3-7 business days depending on location.'
        },
        {
          id: 'qa-2',
          question: 'What materials are used for the keycaps?',
          answer: 'Our keycaps are made from double-shot thick PBT plastic with dark-on-dark stealth legends resistant to shine and friction.'
        }
      ],
      unanswered_questions: [
        {
          id: 'unans-1',
          question: 'Can I pay using cryptocurrency or Bitcoin?',
          customer: 'david@tech.io',
          timestamp: '2026-11-25T14:10:00Z',
          status: 'unanswered'
        },
        {
          id: 'unans-2',
          question: 'Do you offer student discounts?',
          customer: 'student@university.edu',
          timestamp: '2026-11-26T09:30:00Z',
          status: 'unanswered'
        }
      ],
      restock_requests: [
        {
          id: 'restock-1',
          sku: 'SKU-003',
          product_title: 'Ultra-slim OLED Monitor Light Bar',
          customer_email: 'buyer@outlook.com',
          requested_at: '2026-11-25T18:45:00Z',
          count: 8
        },
        {
          id: 'restock-2',
          sku: 'SKU-002',
          product_title: 'Stealth Black PBT Keycaps Set',
          customer_email: 'kevin@gamers.net',
          requested_at: '2026-11-26T11:20:00Z',
          count: 3
        }
      ],
      db_config: {
        type: 'Managed Store Database',
        endpoint: 'https://mind-chat-323j.vercel.app/api/database',
        status: 'Connected'
      },
      stats: {
        total_chats: 128,
        db_queries: 247,
        accuracy_rate: '100%',
        human_handoffs: 3
      }
    }
  ],
  conversations: [
    {
      id: 'conv-jane-1042',
      source: 'Shopify Storefront',
      customer: {
        name: 'Jane Doe',
        email: 'jane@example.com',
        ip: '192.168.1.10'
      },
      context: {
        awaiting: null,
        human_takeover: false,
        active_order_id: '1042'
      },
      messages: [
        {
          id: 'msg-j1',
          sender: 'user',
          text: 'Where is my order #1042?',
          timestamp: new Date(Date.now() - 3600000).toISOString()
        },
        {
          id: 'msg-j2',
          sender: 'bot',
          text: '📦 **Order #1042 Found!**\n\n• **Customer:** Jane Doe\n• **Status:** Out for Delivery\n• **Carrier:** FedEx Home Delivery\n• **Tracking Number:** `FX-982194821`\n• **Estimated Delivery:** Today by 5:30 PM\n• **Total:** $108.00\n\n**Items Ordered:**\n  • 1x Minimalist Matte Black Desk Mat ($39.00)\n  • 1x Stealth Black PBT Keycaps Set ($69.00)\n\nNeed to change shipping address or report an issue?',
          matchedRule: {
            id: 'rule-order-track',
            name: 'Order Tracking & Status',
            action_type: 'CHECK_ORDER'
          },
          dbActionExecuted: true,
          dbQuery: "SELECT * FROM orders WHERE order_id = '1042' OR customer_email = 'jane@example.com'",
          quickReplies: ['Return Policy', 'Speak to Agent', 'Track Another Order'],
          timestamp: new Date(Date.now() - 3590000).toISOString()
        }
      ],
      status: 'active',
      created_at: new Date(Date.now() - 3600000).toISOString(),
      updated_at: new Date(Date.now() - 3590000).toISOString()
    },
    {
      id: 'conv-alex-stock',
      source: 'WordPress / WooCommerce',
      customer: {
        name: 'Alex Smith',
        email: 'alex.smith@gmail.com',
        ip: '192.168.1.11'
      },
      context: {
        awaiting: null,
        human_takeover: false
      },
      messages: [
        {
          id: 'msg-a1',
          sender: 'user',
          text: 'Do you have stealth black keycaps in stock?',
          timestamp: new Date(Date.now() - 7200000).toISOString()
        },
        {
          id: 'msg-a2',
          sender: 'bot',
          text: '🏷️ **Product In Database:**\n\n• **Product:** Stealth Black PBT Keycaps Set\n• **Price:** $69.00\n• **Availability:** 🟢 In Stock (Ready to Ship)\n• **Warehouse Qty:** 15 units remaining\n• **SKU:** `SKU-002`\n\nWould you like a checkout link or have questions about specs?',
          matchedRule: {
            id: 'rule-product-stock',
            name: 'Product Stock & Price Check',
            action_type: 'CHECK_PRODUCT'
          },
          dbActionExecuted: true,
          dbQuery: "SELECT * FROM products WHERE sku LIKE '%keycaps%' OR title LIKE '%keycaps%'",
          quickReplies: ['Check Another Product', 'Current Discounts', 'Track Order'],
          timestamp: new Date(Date.now() - 7190000).toISOString()
        }
      ],
      status: 'active',
      created_at: new Date(Date.now() - 7200000).toISOString(),
      updated_at: new Date(Date.now() - 7190000).toISOString()
    },
    {
      id: 'conv-sarah-human',
      source: 'Custom Website',
      customer: {
        name: 'Sarah Connor',
        email: 'sarah.c@techcorp.io',
        ip: '192.168.1.12'
      },
      context: {
        awaiting: null,
        human_takeover: true
      },
      messages: [
        {
          id: 'msg-s1',
          sender: 'user',
          text: 'I have a special bulk question and need to speak with a human agent.',
          timestamp: new Date(Date.now() - 10800000).toISOString()
        },
        {
          id: 'msg-s2',
          sender: 'bot',
          text: '👨‍💼 **Routing you to a Live Support Agent...**\n\nYour conversation has been flagged in our **Unified Support Desk**.\n\n• **Queue Status:** Next in line\n• **Average Response Time:** ~2 minutes\n• **Agent Notification:** Sent\n\nPlease describe your request below and an agent will join this thread.',
          matchedRule: {
            id: 'rule-human-escalate',
            name: 'Live Agent Escalation',
            action_type: 'ESCALATE_HUMAN'
          },
          dbActionExecuted: true,
          dbQuery: "UPDATE conversations SET human_takeover = true, status = 'queued'",
          quickReplies: ['Cancel human request', 'Track Order'],
          timestamp: new Date(Date.now() - 10790000).toISOString()
        },
        {
          id: 'msg-s3',
          sender: 'agent',
          agentName: 'Support Specialist',
          text: 'Hello Sarah! I am your account representative. We can provide tiered discounts for orders above 20 units. What hardware items are you interested in?',
          timestamp: new Date(Date.now() - 10750000).toISOString()
        }
      ],
      status: 'active',
      created_at: new Date(Date.now() - 10800000).toISOString(),
      updated_at: new Date(Date.now() - 10750000).toISOString()
    }
  ]
};

// Load or initialize DB with in-memory caching + mtime invalidation + multi-provider cloud persistence sync
let memoryCache = null;
let memoryCacheMtime = 0;
let isDirtyRemote = false;

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function getRemoteConfig() {
  // 1. Direct / standard Vercel KV or Upstash Redis REST env vars
  let kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  let kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

  // 2. Scan custom-prefixed Vercel Marketplace Redis / KV env vars (e.g. MINDCHAT_KV_REST_API_URL / *_REDIS_REST_URL)
  if (!kvUrl || !kvToken) {
    const keys = Object.keys(process.env);
    for (const k of keys) {
      if ((k.endsWith('_REDIS_REST_URL') || k.endsWith('_KV_REST_API_URL')) && process.env[k]) {
        const prefix = k.replace(/_URL$/, '');
        const tokenKey = `${prefix}_TOKEN`;
        if (process.env[tokenKey]) {
          kvUrl = process.env[k];
          kvToken = process.env[tokenKey];
          break;
        }
      }
    }
  }
  if (kvUrl && kvToken) {
    return { type: 'upstash-kv', url: kvUrl.replace(/\/$/, ''), token: kvToken };
  }

  // 3. Optional Supabase PostgREST fallback (table: mindchat_store, columns: id text primary key, data jsonb)
  const sbUrl = process.env.SUPABASE_URL || '';
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (sbUrl && sbKey) {
    return {
      type: 'supabase',
      url: sbUrl.replace(/\/$/, ''),
      token: sbKey,
      table: process.env.SUPABASE_STORE_TABLE || 'mindchat_store'
    };
  }

  return null;
}

function getStorageInfo() {
  const remote = getRemoteConfig();
  return {
    persistent: Boolean(remote),
    mode: remote ? remote.type : (isVercel ? 'ephemeral-tmp' : 'local-file')
  };
}

function normalizeProductRecord(p = {}) {
  const stockQty = Number.isFinite(Number(p.inventory_size))
    ? Number(p.inventory_size)
    : (Number.isFinite(Number(p.stock_qty)) ? Number(p.stock_qty) : 0);
  const cleanPrice = parseFloat(String(p.price ?? 0).replace(/[^0-9.]/g, '')) || 0;
  const variants = Array.isArray(p.variants) ? p.variants.filter(Boolean) : [];
  const totalVariantInv = variants.reduce((sum, v) => sum + (Number.isFinite(Number(v.inventory_size ?? v.stock_qty ?? v.inventory_quantity)) ? Number(v.inventory_size ?? v.stock_qty ?? v.inventory_quantity) : 0), 0);
  const effectiveStock = stockQty > 0 ? stockQty : (totalVariantInv > 0 ? totalVariantInv : (p.in_stock === false ? 0 : stockQty));
  return {
    sku: String(p.sku || `SKU-${Math.abs((p.title || 'item').split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0)).toString(36).toUpperCase().slice(0, 6)}`).trim(),
    title: String(p.title || 'Store Product').trim(),
    price: cleanPrice,
    stock_qty: effectiveStock,
    inventory_size: effectiveStock,
    in_stock: p.in_stock !== undefined ? Boolean(p.in_stock && effectiveStock !== 0) : effectiveStock > 0,
    category: String(p.category || 'Store Catalog').trim(),
    description: String(p.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
    variants,
    url: String(p.url || '').trim(),
    updated_at: p.updated_at || new Date().toISOString()
  };
}

function mergeBotsById(baseList = [], incomingList = []) {
  const map = new Map();
  const addBot = (b) => {
    if (!b || !b.id) return;
    const prev = map.get(b.id);
    if (!prev) {
      map.set(b.id, JSON.parse(JSON.stringify(b)));
      return;
    }
    const merged = {
      ...prev,
      ...b,
      owner_email: normalizeEmail(b.owner_email || prev.owner_email || ''),
      name: (b.name && b.name !== 'Apex Minimalist Assistant') ? b.name : (prev.name || b.name),
      store_type: (b.store_type && b.store_type !== 'WordPress / WooCommerce') ? b.store_type : (prev.store_type || b.store_type)
    };

    const qaMap = new Map();
    [...(prev.custom_qa || []), ...(b.custom_qa || [])].forEach(q => {
      if (q && q.question) qaMap.set(q.id || q.question.trim().toLowerCase(), q);
    });
    merged.custom_qa = Array.from(qaMap.values());

    const unansMap = new Map();
    [...(prev.unanswered_questions || []), ...(b.unanswered_questions || [])].forEach(q => {
      if (!q || !q.question) return;
      const k = q.question.trim().toLowerCase();
      const ex = unansMap.get(k);
      if (!ex) unansMap.set(k, { ...q });
      else {
        const newer = new Date(q.timestamp || 0) >= new Date(ex.timestamp || 0) ? q : ex;
        unansMap.set(k, { ...newer, status: (ex.status === 'resolved' || q.status === 'resolved') ? 'resolved' : 'unanswered' });
      }
    });
    merged.unanswered_questions = Array.from(unansMap.values()).sort((a, b2) => new Date(b2.timestamp || 0) - new Date(a.timestamp || 0));

    const restockMap = new Map();
    [...(prev.restock_requests || []), ...(b.restock_requests || [])].forEach(r => {
      if (!r) return;
      const k = r.sku || r.id;
      const ex = restockMap.get(k);
      restockMap.set(k, ex ? { ...r, count: Math.max(ex.count || 1, r.count || 1) } : { ...r });
    });
    merged.restock_requests = Array.from(restockMap.values());

    const prodMap = new Map();
    [...(prev.products || []), ...(b.products || [])].forEach(p => {
      if (!p || (!p.title && !p.sku)) return;
      const np = normalizeProductRecord(p);
      const k = (np.sku || np.title).toLowerCase();
      prodMap.set(k, np);
    });
    if (prodMap.size > 0) merged.products = Array.from(prodMap.values());
    merged.website_url = b.website_url || prev.website_url || '';
    merged.website_access = b.website_access || prev.website_access || null;
    merged.catalog_synced_at = b.catalog_synced_at || prev.catalog_synced_at || null;

    map.set(b.id, merged);
  };
  baseList.forEach(addBot);
  incomingList.forEach(addBot);
  return Array.from(map.values()).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

function mergeDBStates(remoteData, localData) {
  if (!remoteData || typeof remoteData !== 'object') return localData;
  if (!localData || typeof localData !== 'object') return remoteData;

  const usersMap = new Map();
  [...(remoteData.users || []), ...(localData.users || [])].forEach(u => {
    if (u && u.email) {
      const em = normalizeEmail(u.email);
      usersMap.set(em, { ...(usersMap.get(em) || {}), ...u, email: em });
    }
  });

  const convMap = new Map();
  [...(remoteData.conversations || []), ...(localData.conversations || [])].forEach(c => {
    if (!c || !c.id) return;
    const prev = convMap.get(c.id);
    if (!prev || new Date(c.updated_at || 0) >= new Date(prev.updated_at || 0)) {
      convMap.set(c.id, c);
    }
  });

  const deletedIds = new Set([...(remoteData.deleted_bot_ids || []), ...(localData.deleted_bot_ids || [])]);
  const mergedBots = mergeBotsById(remoteData.bots || [], localData.bots || [])
    .filter(b => !deletedIds.has(b.id));

  return {
    ...remoteData,
    ...localData,
    users: Array.from(usersMap.values()),
    bots: mergedBots,
    deleted_bot_ids: Array.from(deletedIds).slice(-200),
    conversations: Array.from(convMap.values()).sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
  };
}

async function readRemoteState(remote) {
  if (!remote) return null;
  if (remote.type === 'upstash-kv') {
    const res = await fetch(`${remote.url}/get/rulemind_store_db_v1`, {
      headers: { Authorization: `Bearer ${remote.token}` }
    });
    if (!res.ok) return null;
    const payload = await res.json();
    if (!payload || !payload.result) return null;
    return typeof payload.result === 'string' ? JSON.parse(payload.result) : payload.result;
  }
  if (remote.type === 'supabase') {
    const res = await fetch(`${remote.url}/rest/v1/${remote.table}?id=eq.rulemind_store_db_v1&select=data`, {
      headers: {
        apikey: remote.token,
        Authorization: `Bearer ${remote.token}`
      }
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] && rows[0].data ? rows[0].data : null;
  }
  return null;
}

async function writeRemoteState(remote, state) {
  if (!remote || !state) return;
  if (remote.type === 'upstash-kv') {
    await fetch(`${remote.url}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${remote.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', 'rulemind_store_db_v1', JSON.stringify(state)])
    });
  } else if (remote.type === 'supabase') {
    await fetch(`${remote.url}/rest/v1/${remote.table}`, {
      method: 'POST',
      headers: {
        apikey: remote.token,
        Authorization: `Bearer ${remote.token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates'
      },
      body: JSON.stringify([{ id: 'rulemind_store_db_v1', data: state, updated_at: new Date().toISOString() }])
    });
  }
}

async function ensureRemoteSynced() {
  const remote = getRemoteConfig();
  if (!remote) return;
  try {
    const parsed = await readRemoteState(remote);
    if (parsed && typeof parsed === 'object') {
      memoryCache = memoryCache ? mergeDBStates(parsed, memoryCache) : parsed;
      isDirtyRemote = false;
      try {
        fs.writeFileSync(DB_FILE, JSON.stringify(memoryCache, null, 2), 'utf-8');
        memoryCacheMtime = fs.statSync(DB_FILE).mtimeMs;
      } catch (e) {}
    }
  } catch (err) {
    console.error('Remote sync read error:', err.message);
  }
}

async function flushRemoteIfDirty() {
  if (!isDirtyRemote) return;
  const remote = getRemoteConfig();
  isDirtyRemote = false;
  if (!remote || !memoryCache) return;
  try {
    const latestRemote = await readRemoteState(remote);
    const toWrite = latestRemote ? mergeDBStates(latestRemote, memoryCache) : memoryCache;
    memoryCache = toWrite;
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(toWrite, null, 2), 'utf-8');
      memoryCacheMtime = fs.statSync(DB_FILE).mtimeMs;
    } catch (e) {}
    await writeRemoteState(remote, toWrite);
  } catch (err) {
    console.error('Remote sync write error:', err.message);
  }
}

function loadDB() {
  // 1. Check active DB_FILE (e.g. /tmp in Vercel or ./data locally)
  try {
    if (fs.existsSync(DB_FILE)) {
      const stat = fs.statSync(DB_FILE);
      if (memoryCache && stat.mtimeMs === memoryCacheMtime) {
        return memoryCache;
      }
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      memoryCache = JSON.parse(content);
      memoryCacheMtime = stat.mtimeMs;
      return memoryCache;
    }
  } catch (err) {
    console.error('Error reading DB_FILE:', err);
  }

  if (memoryCache) return memoryCache;

  // 2. Check bundled local store_db.json
  const bundledFile = path.join(__dirname, 'data', 'store_db.json');
  try {
    if (fs.existsSync(bundledFile)) {
      const content = fs.readFileSync(bundledFile, 'utf-8');
      memoryCache = JSON.parse(content);
      saveDB(memoryCache, { syncRemote: false });
      return memoryCache;
    }
  } catch (e) {}

  // 3. Fallback to INITIAL_DATA
  memoryCache = JSON.parse(JSON.stringify(INITIAL_DATA));
  saveDB(memoryCache, { syncRemote: false });
  return memoryCache;
}

function saveDB(data, { syncRemote = true } = {}) {
  memoryCache = data;
  if (syncRemote) isDirtyRemote = true;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    try {
      memoryCacheMtime = fs.statSync(DB_FILE).mtimeMs;
    } catch (e) {}
    return true;
  } catch (err) {
    // Graceful in read-only serverless: memoryCache maintains state during invocation
    return true;
  }
}

// Helpers
const db = {
  getRules: () => loadDB().rules || [],
  
  saveRule: (rule) => {
    const data = loadDB();
    const existingIndex = data.rules.findIndex(r => r.id === rule.id);
    if (existingIndex >= 0) {
      data.rules[existingIndex] = { ...data.rules[existingIndex], ...rule };
    } else {
      data.rules.push({
        id: rule.id || `rule-${Date.now()}`,
        priority: data.rules.length + 1,
        is_active: true,
        ...rule
      });
    }
    saveDB(data);
    return rule;
  },

  deleteRule: (id) => {
    const data = loadDB();
    data.rules = data.rules.filter(r => r.id !== id);
    saveDB(data);
    return true;
  },

  toggleRule: (id) => {
    const data = loadDB();
    const rule = data.rules.find(r => r.id === id);
    if (rule) {
      rule.is_active = !rule.is_active;
      saveDB(data);
      return rule;
    }
    return null;
  },

  getOrders: () => loadDB().orders || [],

  findOrder: (query) => {
    if (!query) return null;
    const data = loadDB();
    const cleanQuery = String(query).replace(/[#]/g, '').trim().toLowerCase();
    
    return data.orders.find(o => 
      o.order_id.toLowerCase() === cleanQuery ||
      o.customer_email.toLowerCase() === cleanQuery ||
      (o.tracking_code && o.tracking_code.toLowerCase() === cleanQuery)
    ) || null;
  },

  addOrder: (order) => {
    const data = loadDB();
    data.orders.unshift(order);
    saveDB(data);
    return order;
  },

  getProducts: (botId = null) => {
    const data = loadDB();
    if (botId) {
      const bot = (data.bots || []).find(b => b.id === botId);
      if (bot && Array.isArray(bot.products) && bot.products.length > 0) {
        return bot.products;
      }
    }
    return data.products || [];
  },

  findProduct: (query, botId = null) => {
    if (!query) return null;
    const data = loadDB();
    const q = query.toLowerCase().trim();
    const bot = botId ? (data.bots || []).find(b => b.id === botId) : null;
    const pool = (bot && Array.isArray(bot.products) && bot.products.length > 0)
      ? [...bot.products, ...(data.products || [])]
      : (data.products || []);

    // 1. Direct or substring match
    const direct = pool.find(p =>
      (p.sku && p.sku.toLowerCase() === q) ||
      (p.title && (p.title.toLowerCase().includes(q) || q.includes(p.title.toLowerCase()))) ||
      (p.category && p.category.toLowerCase().includes(q))
    );
    if (direct) return direct;

    // 2. Token / keyword match across title, sku, description & variant names
    const tokens = q.split(/[\s,?.'"]+/).filter(w => w.length > 2 && !['stock', 'have', 'item', 'product', 'products', 'with', 'your', 'size', 'sizes', 'inventory', 'price', 'details', 'detail', 'tell', 'about', 'what', 'much'].includes(w));
    if (tokens.length > 0) {
      return pool.find(p => {
        const hay = [
          p.title || '',
          p.sku || '',
          p.description || '',
          p.category || '',
          Array.isArray(p.variants) ? p.variants.map(v => `${v.title || ''} ${v.sku || ''}`).join(' ') : ''
        ].join(' ').toLowerCase();
        return tokens.some(t => hay.includes(t));
      }) || null;
    }
    return null;
  },

  upsertBotProducts: (botId, products = [], meta = {}) => {
    if (!botId) return null;
    const bot = db.getBotById(botId);
    if (!bot) return null;
    const data = loadDB();
    const target = (data.bots || []).find(b => b.id === botId);
    if (!target) return null;
    if (!Array.isArray(target.products)) target.products = [];

    const map = new Map();
    target.products.forEach(p => {
      if (p && (p.sku || p.title)) map.set((p.sku || p.title).toLowerCase(), normalizeProductRecord(p));
    });
    (Array.isArray(products) ? products : []).forEach(p => {
      if (p && (p.sku || p.title)) {
        const np = normalizeProductRecord(p);
        map.set((np.sku || np.title).toLowerCase(), np);
      }
    });

    target.products = Array.from(map.values());
    if (meta.website_url) target.website_url = meta.website_url;
    if (meta.website_access) target.website_access = { ...(target.website_access || {}), ...meta.website_access };
    target.catalog_synced_at = new Date().toISOString();
    saveDB(data);
    return target;
  },

  getPromotions: () => loadDB().promotions || [],

  getCustomers: () => loadDB().customers || [],

  findCustomer: (query) => {
    if (!query) return null;
    const data = loadDB();
    const q = query.toLowerCase();
    return data.customers.find(c => 
      c.email.toLowerCase() === q ||
      c.name.toLowerCase().includes(q)
    ) || null;
  },

  getConversations: () => {
    const data = loadDB();
    if (!data.conversations || data.conversations.length === 0) {
      data.conversations = INITIAL_DATA.conversations || [];
      saveDB(data);
    }
    return data.conversations;
  },

  getBots: (ownerEmail = '') => {
    const data = loadDB();
    if (!data.bots || data.bots.length === 0) {
      data.bots = JSON.parse(JSON.stringify(INITIAL_DATA.bots || []));
    }
    data.bots.forEach(b => {
      if (!b.custom_qa) {
        b.custom_qa = [
          { id: `qa-${b.id}-1`, question: 'Do you ship internationally?', answer: 'Yes, worldwide delivery via FedEx and DHL in 3-7 business days.' },
          { id: `qa-${b.id}-2`, question: 'What is your warranty policy?', answer: 'All products come with a 2-year full replacement warranty against defects.' }
        ];
      }
      if (!b.unanswered_questions) {
        b.unanswered_questions = [];
      }
      if (!b.restock_requests) {
        b.restock_requests = [];
      }
      if (!b.purpose) {
        b.purpose = 'Order Tracking, Stock Check & Customer Service';
      }
      if (!b.fallback_message) {
        b.fallback_message = "I'm sorry, I don't have an exact answer for that yet. Would you like me to look up an order or connect you to our support team?";
      }
      if (!b.integration_status) {
        b.integration_status = 'connected';
      }
      if (!b.db_config) {
        b.db_config = {
          db_type: b.store_type && b.store_type.includes('Shopify') ? 'Shopify Storefront API' : (b.store_type && b.store_type.includes('WordPress') ? 'WooCommerce REST API' : 'Custom PostgreSQL / MySQL'),
          endpoint: 'https://mind-chat-323j.vercel.app/api/database',
          api_key: `key_${b.id.substring(0, 8)}`,
          status: 'verified'
        };
      }
    });
    const normOwner = normalizeEmail(ownerEmail);
    if (!normOwner) return data.bots;
    return data.bots.filter(b => !b.owner_email || normalizeEmail(b.owner_email) === normOwner);
  },

  getUsers: () => loadDB().users || [],

  upsertUser: (user) => {
    const email = normalizeEmail(user && user.email);
    if (!email) return null;
    const data = loadDB();
    if (!data.users) data.users = [];
    const idx = data.users.findIndex(u => normalizeEmail(u.email) === email);
    const now = new Date().toISOString();
    const record = idx >= 0
      ? { ...data.users[idx], ...user, email, updated_at: now }
      : { id: `user-${Date.now()}`, ...user, email, created_at: now, updated_at: now };
    if (idx >= 0) data.users[idx] = record;
    else data.users.unshift(record);
    saveDB(data);
    return record;
  },

  getBotById: (id) => {
    if (!id) return null;
    const bots = db.getBots();
    let found = bots.find(b => b.id === id);
    if (!found) {
      found = {
        id: id,
        name: 'Apex Minimalist Assistant',
        store_type: 'WordPress / WooCommerce',
        store_name: 'Apex Store',
        theme: 'white',
        status: 'active',
        purpose: 'Order Tracking, Stock Check & Customer Service',
        fallback_message: "I'm sorry, I don't have an exact answer for that yet. Would you like me to look up an order in our store database or connect you to our support specialist?",
        integration_status: 'connected',
        created_at: new Date().toISOString(),
        rules_count: 6,
        active_rules: ['rule-order-track', 'rule-product-stock', 'rule-return-refund', 'rule-discounts', 'rule-human-escalate'],
        custom_qa: [
          {
            id: `qa-${id}-1`,
            question: 'What are your delivery and shipping times?',
            answer: 'Orders are processed within 24 hours. Express courier delivery takes 2 to 4 business days.'
          },
          {
            id: `qa-${id}-2`,
            question: 'Do you accept cash on delivery?',
            answer: 'Yes! We support Cash on Delivery (COD) along with all major credit cards and bank transfers.'
          }
        ],
        unanswered_questions: [],
        restock_requests: [],
        stats: { total_chats: 0, db_queries: 0, accuracy_rate: '100%', human_handoffs: 0 }
      };
      db.saveBot(found);
    }
    return found;
  },

  saveBot: (bot) => {
    const data = loadDB();
    if (!data.bots) data.bots = [];
    const cleanBot = { ...bot };
    if (cleanBot.owner_email) cleanBot.owner_email = normalizeEmail(cleanBot.owner_email);
    if (Array.isArray(data.deleted_bot_ids)) {
      data.deleted_bot_ids = data.deleted_bot_ids.filter(id => id !== cleanBot.id);
    }
    const idx = data.bots.findIndex(b => b.id === cleanBot.id);
    if (idx >= 0) {
      const existingOwner = data.bots[idx].owner_email;
      data.bots[idx] = { ...data.bots[idx], ...cleanBot, owner_email: cleanBot.owner_email || existingOwner || '' };
    } else {
      data.bots.unshift(cleanBot);
    }
    saveDB(data);
    return data.bots.find(b => b.id === cleanBot.id) || cleanBot;
  },

  deleteBot: (id) => {
    const data = loadDB();
    if (!data.bots) return false;
    data.bots = data.bots.filter(b => b.id !== id);
    if (!data.deleted_bot_ids) data.deleted_bot_ids = [];
    if (!data.deleted_bot_ids.includes(id)) data.deleted_bot_ids.push(id);
    saveDB(data);
    return true;
  },

  addBotQA: (botId, qa) => {
    const data = loadDB();
    const bot = (data.bots || []).find(b => b.id === botId);
    if (!bot) return null;
    if (!bot.custom_qa) bot.custom_qa = [];
    const newQA = {
      id: `qa-${Date.now()}`,
      question: qa.question,
      answer: qa.answer
    };
    bot.custom_qa.push(newQA);
    saveDB(data);
    return newQA;
  },

  deleteBotQA: (botId, qaId) => {
    const data = loadDB();
    const bot = (data.bots || []).find(b => b.id === botId);
    if (!bot || !bot.custom_qa) return false;
    bot.custom_qa = bot.custom_qa.filter(q => q.id !== qaId);
    saveDB(data);
    return true;
  },

  addUnansweredQuestion: (botId, qData) => {
    if (botId) db.getBotById(botId);
    const data = loadDB();
    const bot = (data.bots || []).find(b => b.id === botId) || (data.bots && data.bots[0]);
    if (!bot) return null;
    if (!bot.unanswered_questions) bot.unanswered_questions = [];

    const cleanQ = String(qData.question || '').trim();
    const existing = bot.unanswered_questions.find(
      q => q.status !== 'resolved' && String(q.question || '').trim().toLowerCase() === cleanQ.toLowerCase()
    );
    if (existing) {
      existing.timestamp = new Date().toISOString();
      if (qData.customer) existing.customer = qData.customer;
      saveDB(data);
      return existing;
    }

    const item = {
      id: `unans-${Date.now()}`,
      question: cleanQ,
      customer: qData.customer || 'Guest Shopper',
      timestamp: new Date().toISOString(),
      status: 'unanswered'
    };
    bot.unanswered_questions.unshift(item);
    saveDB(data);
    return item;
  },

  resolveUnansweredQuestion: (botId, qId, answerText) => {
    const data = loadDB();
    const bot = (data.bots || []).find(b => b.id === botId) || (data.bots && data.bots[0]);
    if (!bot || !bot.unanswered_questions) return null;
    const target = bot.unanswered_questions.find(q => q.id === qId);
    if (target) {
      target.status = 'resolved';
      if (!bot.custom_qa) bot.custom_qa = [];
      bot.custom_qa.push({
        id: `qa-${Date.now()}`,
        question: target.question,
        answer: answerText
      });
      saveDB(data);
      return target;
    }
    return null;
  },

  addRestockRequest: (botId, reqData) => {
    const data = loadDB();
    const bot = (data.bots || []).find(b => b.id === botId) || (data.bots && data.bots[0]);
    if (!bot) return null;
    if (!bot.restock_requests) bot.restock_requests = [];
    const existing = bot.restock_requests.find(r => r.sku === reqData.sku);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.requested_at = new Date().toISOString();
      saveDB(data);
      return existing;
    } else {
      const item = {
        id: `restock-${Date.now()}`,
        sku: reqData.sku || 'SKU-UNKNOWN',
        product_title: reqData.product_title || reqData.sku,
        customer_email: reqData.customer_email || 'shopper@store.com',
        requested_at: new Date().toISOString(),
        count: 1
      };
      bot.restock_requests.unshift(item);
      saveDB(data);
      return item;
    }
  },

  getConversationById: (id) => {
    const data = loadDB();
    return data.conversations.find(c => c.id === id) || null;
  },

  saveConversation: (conv) => {
    const data = loadDB();
    const idx = data.conversations.findIndex(c => c.id === conv.id);
    if (idx >= 0) {
      data.conversations[idx] = conv;
    } else {
      data.conversations.unshift(conv);
    }
    saveDB(data);
    return conv;
  },

  ensureRemoteSynced,
  flushRemoteIfDirty,
  getStorageInfo,
  normalizeEmail,
  normalizeProductRecord,

  resetDefaults: () => {
    saveDB(INITIAL_DATA);
    return INITIAL_DATA;
  }
};

module.exports = db;
