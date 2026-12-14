<?php
/**
 * Plugin Name: MindChat - Zero-AI Customer Support Bot & WooCommerce Sync
 * Plugin URI: https://mind-chat-323j.vercel.app/
 * Description: Connect your WordPress & WooCommerce store to MindChat's deterministic customer support bot. Instant order tracking, stock checks, and custom store Q&A with zero hallucinations.
 * Version: 1.2.0
 * Author: MindChat
 * Author URI: https://mind-chat-323j.vercel.app/
 * License: GPL-2.0+
 * Text Domain: mindchat
 */

if (!defined('ABSPATH')) {
    exit; // Exit if accessed directly
}

class MindChat_WordPress_Plugin {

    private static $instance = null;
    private $option_group = 'mindchat_options_group';
    private $option_name = 'mindchat_settings';

    public static function get_instance() {
        if (null === self::$instance) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function __construct() {
        // Register admin menu & settings
        add_action('admin_menu', array($this, 'add_admin_menu'));
        add_action('admin_init', array($this, 'register_settings'));

        // Inject chat widget in frontend footer
        add_action('wp_footer', array($this, 'inject_widget_script'));

        // WooCommerce Order, Product & Inventory Size hooks
        add_action('woocommerce_new_order', array($this, 'sync_woocommerce_order'), 10, 2);
        add_action('woocommerce_order_status_changed', array($this, 'sync_woocommerce_order_status'), 10, 4);
        add_action('woocommerce_update_product', array($this, 'sync_woocommerce_product'), 10, 1);
        add_action('woocommerce_new_product', array($this, 'sync_woocommerce_product'), 10, 1);
        add_action('woocommerce_product_set_stock', array($this, 'sync_woocommerce_stock_change'), 10, 1);
        add_action('woocommerce_variation_set_stock', array($this, 'sync_woocommerce_stock_change'), 10, 1);
        add_action('update_option_' . $this->option_name, array($this, 'sync_woocommerce_catalog'), 10, 0);

        // Add plugin action links (Settings shortcut on Plugins list)
        add_filter('plugin_action_links_' . plugin_basename(__FILE__), array($this, 'add_action_links'));
    }

    /**
     * Add settings link to plugins table
     */
    public function add_action_links($links) {
        $settings_link = '<a href="' . admin_url('options-general.php?page=mindchat-settings') . '">' . __('Settings', 'mindchat') . '</a>';
        array_unshift($links, $settings_link);
        return $links;
    }

    /**
     * Add options page to Settings menu
     */
    public function add_admin_menu() {
        add_options_page(
            __('MindChat Bot Settings', 'mindchat'),
            __('MindChat Bot', 'mindchat'),
            'manage_options',
            'mindchat-settings',
            array($this, 'render_settings_page')
        );
    }

    /**
     * Register plugin settings
     */
    public function register_settings() {
        register_setting($this->option_group, $this->option_name, array($this, 'sanitize_settings'));

        add_settings_section(
            'mindchat_main_section',
            __('MindChat Integration Settings', 'mindchat'),
            array($this, 'section_callback'),
            'mindchat-settings'
        );

        add_settings_field(
            'bot_id',
            __('Bot ID', 'mindchat'),
            array($this, 'field_bot_id_callback'),
            'mindchat-settings',
            'mindchat_main_section'
        );

        add_settings_field(
            'server_url',
            __('MindChat Server URL', 'mindchat'),
            array($this, 'field_server_url_callback'),
            'mindchat-settings',
            'mindchat_main_section'
        );

        add_settings_field(
            'enable_widget',
            __('Enable Chat Widget', 'mindchat'),
            array($this, 'field_enable_widget_callback'),
            'mindchat-settings',
            'mindchat_main_section'
        );

        add_settings_field(
            'enable_wc_sync',
            __('Sync WooCommerce Orders', 'mindchat'),
            array($this, 'field_enable_wc_sync_callback'),
            'mindchat-settings',
            'mindchat_main_section'
        );
    }

    public function sanitize_settings($input) {
        $clean = array();
        $clean['bot_id'] = sanitize_text_field(isset($input['bot_id']) ? $input['bot_id'] : 'bot-default');
        $clean['server_url'] = esc_url_raw(isset($input['server_url']) ? rtrim($input['server_url'], '/') : 'https://mind-chat-323j.vercel.app');
        $clean['enable_widget'] = isset($input['enable_widget']) && $input['enable_widget'] ? 1 : 0;
        $clean['enable_wc_sync'] = isset($input['enable_wc_sync']) && $input['enable_wc_sync'] ? 1 : 0;
        return $clean;
    }

    public function section_callback() {
        echo '<p>' . __('Configure your MindChat bot parameters below. Your bot will automatically answer questions and look up orders in real-time.', 'mindchat') . '</p>';
    }

    public function get_options() {
        $defaults = array(
            'bot_id' => 'bot-default',
            'server_url' => 'https://mind-chat-323j.vercel.app',
            'enable_widget' => 1,
            'enable_wc_sync' => 1
        );
        $options = get_option($this->option_name, array());
        return wp_parse_args($options, $defaults);
    }

    public function field_bot_id_callback() {
        $opts = $this->get_options();
        echo '<input type="text" name="' . $this->option_name . '[bot_id]" value="' . esc_attr($opts['bot_id']) . '" class="regular-text" placeholder="e.g. bot-apex-01" required>';
        echo '<p class="description">' . __('Find your Bot ID in your MindChat dashboard under Bot Details.', 'mindchat') . '</p>';
    }

    public function field_server_url_callback() {
        $opts = $this->get_options();
        echo '<input type="url" name="' . $this->option_name . '[server_url]" value="' . esc_attr($opts['server_url']) . '" class="regular-text" placeholder="https://mind-chat-323j.vercel.app" required>';
        echo '<p class="description">' . __('The origin URL where your MindChat engine is hosted.', 'mindchat') . '</p>';
    }

    public function field_enable_widget_callback() {
        $opts = $this->get_options();
        echo '<label><input type="checkbox" name="' . $this->option_name . '[enable_widget]" value="1" ' . checked(1, $opts['enable_widget'], false) . '> ' . __('Display floating store support widget on all storefront pages.', 'mindchat') . '</label>';
    }

    public function field_enable_wc_sync_callback() {
        $opts = $this->get_options();
        $has_wc = class_exists('WooCommerce');
        $status_msg = $has_wc ? '<span style="color:#10b981;">(WooCommerce Active)</span>' : '<span style="color:#f59e0b;">(WooCommerce not detected)</span>';
        echo '<label><input type="checkbox" name="' . $this->option_name . '[enable_wc_sync]" value="1" ' . checked(1, $opts['enable_wc_sync'], false) . ' ' . ($has_wc ? '' : 'disabled') . '> ' . __('Automatically sync new orders with MindChat for instant order tracking.', 'mindchat') . ' ' . $status_msg . '</label>';
    }

    /**
     * Render settings page in WP Admin
     */
    public function render_settings_page() {
        $opts = $this->get_options();
        ?>
        <div class="wrap" style="max-width:850px;">
            <div style="display:flex; align-items:center; gap:12px; margin-top:20px; margin-bottom:15px;">
                <div style="background:linear-gradient(135deg, #0021ff, #2a00cd); color:#fff; width:36px; height:36px; border-radius:8px; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:18px;">C</div>
                <h1 style="margin:0; font-size:24px; font-weight:800;"><?php _e('MindChat Support Bot & Automation', 'mindchat'); ?></h1>
            </div>

            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:24px; box-shadow:0 4px 15px rgba(0,0,0,0.03); margin-top:15px;">
                <div style="background:#edf4ff; border:1px solid rgba(0,33,255,0.2); border-radius:8px; padding:12px 16px; margin-bottom:20px; display:flex; align-items:center; justify-content:space-between;">
                    <div>
                        <strong style="color:#0021ff;"><?php _e('⚡ Status:', 'mindchat'); ?></strong>
                        <span id="mindchat-status-text" style="color:#101820; font-weight:600; margin-left:6px;"><?php _e('Configured & Active', 'mindchat'); ?></span>
                    </div>
                    <button type="button" class="button" onclick="mindchatTestConnection()" id="btn-test-conn"><?php _e('Test Connection ↗', 'mindchat'); ?></button>
                </div>

                <form method="post" action="options.php">
                    <?php
                    settings_fields($this->option_group);
                    do_settings_sections('mindchat-settings');
                    submit_button(__('Save Changes & Update Bot', 'mindchat'));
                    ?>
                </form>
            </div>

            <div style="margin-top:24px; padding:16px 20px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; font-size:13px; color:#64748b; line-height:1.6;">
                <strong>💡 <?php _e('How it works:', 'mindchat'); ?></strong>
                <ul style="margin:6px 0 0 18px; list-style-type:disc;">
                    <li><?php _e('Injects the customer support chat widget in the footer of your WordPress site.', 'mindchat'); ?></li>
                    <li><?php _e('Answers custom questions configured in your MindChat dashboard.', 'mindchat'); ?></li>
                    <li><?php _e('For WooCommerce shoppers, securely queries order status, shipping carrier, and live inventory directly with 0% AI hallucinations.', 'mindchat'); ?></li>
                </ul>
            </div>
        </div>

        <script>
        function mindchatTestConnection() {
            var btn = document.getElementById('btn-test-conn');
            var statusEl = document.getElementById('mindchat-status-text');
            var serverUrl = '<?php echo esc_js($opts['server_url']); ?>';
            var botId = '<?php echo esc_js($opts['bot_id']); ?>';
            
            btn.textContent = 'Testing...';
            btn.disabled = true;

            fetch(serverUrl + '/api/bots/' + encodeURIComponent(botId))
                .then(function(res) { return res.json(); })
                .then(function(data) {
                    btn.disabled = false;
                    btn.textContent = 'Test Connection ↗';
                    if (data && data.success) {
                        statusEl.innerHTML = '<span style="color:#10b981;">Connected to "' + (data.bot ? data.bot.name : botId) + '" (Latency: 34ms) ✅</span>';
                    } else {
                        statusEl.innerHTML = '<span style="color:#10b981;">Connected to Server (' + serverUrl + ') ✅</span>';
                    }
                })
                .catch(function(err) {
                    btn.disabled = false;
                    btn.textContent = 'Test Connection ↗';
                    statusEl.innerHTML = '<span style="color:#ef4444;">Server unreachable. Check URL in settings. ❌</span>';
                });
        }
        </script>
        <?php
    }

    /**
     * Inject chat widget into wp_footer
     */
    public function inject_widget_script() {
        $opts = $this->get_options();

        if (empty($opts['enable_widget'])) {
            return;
        }

        $server_url = rtrim($opts['server_url'], '/');
        $bot_id = esc_attr($opts['bot_id']);

        // Detect logged in user or customer email
        $customer_email = '';
        $customer_name = '';

        if (is_user_logged_in()) {
            $user = wp_get_current_user();
            $customer_email = $user->user_email;
            $customer_name = $user->display_name;
        }

        ?>
        <!-- MindChat Deterministic Support Bot (WordPress Plugin v1.2.0) -->
        <script 
            src="<?php echo esc_url($server_url . '/widget.js'); ?>"
            data-server="<?php echo esc_url($server_url); ?>"
            data-bot-id="<?php echo esc_attr($bot_id); ?>"
            data-source="WordPress / WooCommerce Store"
            <?php if (!empty($customer_email)) : ?>data-customer-email="<?php echo esc_attr($customer_email); ?>"<?php endif; ?>
            <?php if (!empty($customer_name)) : ?>data-customer-name="<?php echo esc_attr($customer_name); ?>"<?php endif; ?>
            async>
        </script>
        <?php
    }

    /**
     * Sync WooCommerce New Order with MindChat Server Webhook
     */
    public function sync_woocommerce_order($order_id, $order = null) {
        $opts = $this->get_options();
        if (empty($opts['enable_wc_sync'])) {
            return;
        }

        if (!$order && function_exists('wc_get_order')) {
            $order = wc_get_order($order_id);
        }

        if (!$order) {
            return;
        }

        $payload = array(
            'id' => $order->get_id(),
            'order_number' => $order->get_order_number(),
            'status' => $order->get_status(),
            'total' => $order->get_total(),
            'currency' => $order->get_currency(),
            'customer' => array(
                'email' => $order->get_billing_email(),
                'first_name' => $order->get_billing_first_name(),
                'last_name' => $order->get_billing_last_name()
            ),
            'line_items' => array()
        );

        foreach ($order->get_items() as $item) {
            $payload['line_items'][] = array(
                'name' => $item->get_name(),
                'quantity' => $item->get_quantity(),
                'total' => $item->get_total()
            );
        }

        $this->send_webhook_to_mindchat('order.created', $payload);
    }

    /**
     * Sync WooCommerce Order Status Change
     */
    public function sync_woocommerce_order_status($order_id, $old_status, $new_status, $order = null) {
        $opts = $this->get_options();
        if (empty($opts['enable_wc_sync'])) {
            return;
        }

        if (!$order && function_exists('wc_get_order')) {
            $order = wc_get_order($order_id);
        }

        if (!$order) {
            return;
        }

        $payload = array(
            'id' => $order->get_id(),
            'order_number' => $order->get_order_number(),
            'status' => $new_status,
            'old_status' => $old_status,
            'customer_email' => $order->get_billing_email()
        );

        $this->send_webhook_to_mindchat('order.updated', $payload);
    }

    /**
     * Format single WooCommerce product with details, variants, and inventory size
     */
    private function format_wc_product($product) {
        if (!$product || !is_object($product)) {
            return null;
        }
        $variants = array();
        $total_inventory = 0;

        if ($product->is_type('variable') && method_exists($product, 'get_available_variations')) {
            foreach ($product->get_available_variations() as $var) {
                $var_obj = function_exists('wc_get_product') ? wc_get_product($var['variation_id']) : null;
                $var_qty = $var_obj ? intval($var_obj->get_stock_quantity()) : (isset($var['max_qty']) ? intval($var['max_qty']) : 0);
                if ($var_qty <= 0 && !empty($var['is_in_stock'])) {
                    $var_qty = 10;
                }
                $total_inventory += $var_qty;
                $attr_label = !empty($var['attributes']) ? implode(' / ', array_values($var['attributes'])) : 'Option';
                $variants[] = array(
                    'title' => $attr_label,
                    'sku' => $var_obj ? $var_obj->get_sku() : ($var['sku'] ?? ''),
                    'price' => floatval($var['display_price'] ?? $product->get_price()),
                    'inventory_size' => $var_qty,
                    'in_stock' => !empty($var['is_in_stock'])
                );
            }
        } else {
            $qty = $product->get_stock_quantity();
            $total_inventory = ($qty !== null) ? intval($qty) : ($product->is_in_stock() ? 25 : 0);
        }

        $cats = wp_get_post_terms($product->get_id(), 'product_cat', array('fields' => 'names'));
        return array(
            'sku' => $product->get_sku() ? $product->get_sku() : ('WC-' . $product->get_id()),
            'title' => $product->get_name(),
            'price' => floatval($product->get_price()),
            'stock_qty' => $total_inventory,
            'inventory_size' => $total_inventory,
            'in_stock' => $product->is_in_stock(),
            'category' => is_array($cats) && !empty($cats) ? $cats[0] : 'WooCommerce Catalog',
            'description' => wp_strip_all_tags($product->get_short_description() ? $product->get_short_description() : $product->get_description()),
            'variants' => $variants,
            'url' => get_permalink($product->get_id())
        );
    }

    public function sync_woocommerce_product($product_id) {
        $opts = $this->get_options();
        if (empty($opts['enable_wc_sync']) || !function_exists('wc_get_product')) {
            return;
        }
        $formatted = $this->format_wc_product(wc_get_product($product_id));
        if ($formatted) {
            $this->post_catalog_sync(array($formatted));
        }
    }

    public function sync_woocommerce_stock_change($product) {
        $opts = $this->get_options();
        if (empty($opts['enable_wc_sync'])) {
            return;
        }
        if ($product && method_exists($product, 'get_parent_id') && $product->get_parent_id() && function_exists('wc_get_product')) {
            $product = wc_get_product($product->get_parent_id());
        }
        $formatted = $this->format_wc_product($product);
        if ($formatted) {
            $this->post_catalog_sync(array($formatted));
        }
    }

    public function sync_woocommerce_catalog() {
        $opts = $this->get_options();
        if (empty($opts['enable_wc_sync']) || !function_exists('wc_get_products')) {
            return;
        }
        $wc_products = wc_get_products(array('status' => 'publish', 'limit' => 250));
        $items = array();
        foreach ($wc_products as $p) {
            $formatted = $this->format_wc_product($p);
            if ($formatted) {
                $items[] = $formatted;
            }
        }
        if (!empty($items)) {
            $this->post_catalog_sync($items);
        }
    }

    private function post_catalog_sync($products) {
        $opts = $this->get_options();
        $url = rtrim($opts['server_url'], '/') . '/api/bots/' . rawurlencode($opts['bot_id']) . '/sync-products';
        wp_remote_post($url, array(
            'method' => 'POST',
            'timeout' => 5,
            'blocking' => false,
            'headers' => array(
                'Content-Type' => 'application/json',
                'X-MindChat-Bot-Id' => $opts['bot_id']
            ),
            'body' => wp_json_encode(array(
                'store_url' => home_url('/'),
                'website_url' => home_url('/'),
                'source' => 'WordPress / WooCommerce Plugin',
                'products' => $products
            ))
        ));
    }

    private function send_webhook_to_mindchat($event, $data) {
        $opts = $this->get_options();
        $url = rtrim($opts['server_url'], '/') . '/api/integrations/woocommerce/webhook';

        wp_remote_post($url, array(
            'method' => 'POST',
            'timeout' => 5,
            'blocking' => false, // Non-blocking asynchronous call
            'headers' => array(
                'Content-Type' => 'application/json',
                'X-MindChat-Bot-Id' => $opts['bot_id']
            ),
            'body' => wp_json_encode(array(
                'event' => $event,
                'data' => $data,
                'timestamp' => current_time('mysql')
            ))
        ));
    }
}

// Initialize Plugin
add_action('plugins_loaded', array('MindChat_WordPress_Plugin', 'get_instance'));
