=== MindChat - Zero-AI Customer Support Bot & WooCommerce Sync ===
Contributors: mindchat
Tags: chat, woocommerce, customer support, bot, live chat, order tracking, inventory
Requires at least: 5.4
Tested up to: 6.7
Requires PHP: 7.2
Stable tag: 1.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Deterministic, zero-hallucination customer support bot for WordPress and WooCommerce stores.

== Description ==

MindChat is an e-commerce customer support platform built specifically for high-velocity stores. Unlike generative AI chatbots that hallucinate return policies and fabricate tracking numbers, MindChat runs on a 100% deterministic rule and database engine.

= Features =
* **Instant Customer Support:** Answers custom Q&A and FAQ rules configured in your MindChat dashboard.
* **WooCommerce Order Lookups:** Shoppers can track order statuses, carriers, and delivery ETAs directly in chat.
* **Live Inventory Checks:** Checks warehouse stock availability before shoppers complete checkout.
* **Zero AI Hallucinations:** Direct deterministic queries to your store records with sub-50ms latency.
* **1-Click WordPress Setup:** No code changes needed. Just install, activate, and enter your Bot ID!

== Installation ==

1. Upload the `mindchat-wordpress` folder to `/wp-content/plugins/`, or upload the `.zip` file via **Plugins -> Add New -> Upload Plugin**.
2. Activate the plugin through the **Plugins** menu in WordPress.
3. Go to **Settings -> MindChat Bot** in your WordPress admin dashboard.
4. Enter your **Bot ID** and **MindChat Server URL**, then click **Save Changes**.
5. Your store bot is now active on all pages!

== Frequently Asked Questions ==

= Does this plugin require WooCommerce? =
No. It works on any WordPress site (blogs, agencies, services). If WooCommerce is installed, it also unlocks real-time order tracking and inventory sync.

= Will it slow down my website? =
No! MindChat loads asynchronously via lightweight script tags with zero impact on page load speed or Core Web Vitals.
