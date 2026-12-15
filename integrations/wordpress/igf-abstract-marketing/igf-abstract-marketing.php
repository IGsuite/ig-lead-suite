<?php
/**
 * Plugin Name: IGF Abstract Marketing Applications
 * Description: Read-only application progress for Abstract Marketing, with private submission notifications.
 * Version: 1.0.0
 */
if (!defined('ABSPATH')) { exit; }
final class IGF_Abstract_Marketing {
    const PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAyTMJoitowPMRVHN+WLOT
t2JrudLapBYtbatglMonvRoDRCjojpVohcnNxOq6xdtxPydSkkpTJZaoB06kRZ9b
iYRTz/31hpXYJ4q/4ct/t8ZtarA0QQ0yxubRLOyZrWfiSorFqoYSdEy9DllbSqei
tMfLUqLkEawrgg4h0UwTsYl6oXwgk/d0vNEJYUqcn8eSTjOeji4RdQ9kclo0zQ0l
YefZni/ZcbWAj0iYsbkx8nj+ZLD0L8/2YvEfmf3jFTkZimoHal7Umq2X16038OMu
UObNgaz8uM7IGOrLbPEKJMhs+6ly4JutxVILenh1OGv0F5uleh/8HUoG7vzeN+kU
UqexuGPEGnPYLZvvtTuPvvBkAqX6e6uTx1jl9WjjM7FIs+2fIuFWUsX4Unkwl1ZU
jCPmLq5w2ve2Jl6XtWaGiScw/tStHp9vq/hy1H482GVkmiy5pk7+BY+1kowjKFBb
JLp3JISSFP7pgVD16SZgyc0RdeTBCQ2kKKndRGgICqQdAgMBAAE=
-----END PUBLIC KEY-----
';
    const ROUTE = '/igf-marketing/v1/applications';
    public static function boot() {
        add_action('rest_api_init', array(__CLASS__, 'routes'));
        add_action('added_post_meta', array(__CLASS__, 'submitted'), 10, 4);
        add_action('updated_post_meta', array(__CLASS__, 'submitted'), 10, 4);
        add_action('igf_abstract_submission_notice', array(__CLASS__, 'notify'), 10, 1);
        add_action('admin_menu', array(__CLASS__, 'menu'));
        add_action('admin_post_igf_abstract_test_notice', array(__CLASS__, 'test_notice'));
    }
    public static function routes() {
        register_rest_route('igf-marketing/v1', '/applications', array(
            'methods' => 'GET', 'callback' => array(__CLASS__, 'applications'),
            'permission_callback' => array(__CLASS__, 'permission'),
        ));
    }
    public static function permission($request) {
        if (!function_exists('openssl_verify')) { return new WP_Error('unavailable', 'Connection unavailable.', array('status'=>503)); }
        $time = (string) $request->get_header('x-igf-time');
        $signature = base64_decode((string) $request->get_header('x-igf-signature'), true);
        $page = (string) ($request->get_param('page') ?: '1');
        if (!preg_match('/^[0-9]{10}$/', $time) || abs(time() - (int)$time) > 60 || !preg_match('/^[1-9][0-9]{0,4}$/', $page) || (int)$page > 10000 || !$signature || strlen($signature) > 1024) {
            return new WP_Error('forbidden', 'Signed Marketing access required.', array('status'=>403));
        }
        $message = "GET\n" . self::ROUTE . "\nabstract\n" . $time . "\n" . $page;
        if (openssl_verify($message, $signature, self::PUBLIC_KEY, OPENSSL_ALGO_SHA256) !== 1) {
            return new WP_Error('forbidden', 'Signed Marketing access required.', array('status'=>403));
        }
        return true;
    }
    private static function iso($value) {
        if (!$value) { return null; }
        $time = is_numeric($value) ? (int)$value : strtotime((string)$value . (preg_match('/(?:Z|[+-][0-9]{2}:[0-9]{2})$/', (string)$value) ? '' : ' UTC'));
        return $time ? gmdate('c', $time) : null;
    }
    public static function applications($request) {
        $page = max(1, (int)$request->get_param('page'));
        $query = new WP_Query(array('post_type'=>'acg_client_deal','post_status'=>'private', 'posts_per_page'=>50, 'paged'=>$page,
            'orderby'=>'ID','order'=>'DESC','meta_query'=>array(array('key'=>'_suite_application_submitted','value'=>'','compare'=>'!='))));
        $rows = array();
        $statuses = array('draft','received','documents','submitted','review','underwriting','approved','options','funded','completed','closed');
        foreach ($query->posts as $post) {
            $id = (int)$post->ID;
            $status = (string)get_post_meta($id,'_suite_status',true);
            $notice = (string)get_post_meta($id,'_igf_marketing_notification',true);
            $rows[] = array('id'=>$id, 'reference'=>'ACG-'.$id, 'program'=>wp_html_excerpt(sanitize_text_field(get_post_meta($id,'_suite_program',true)),150,''),
                'status'=>in_array($status,$statuses,true)?$status:'received', 'test'=>(bool)get_post_meta($id,'_suite_test',true),
                'submittedAt'=>self::iso(get_post_meta($id,'_suite_submitted_at',true)), 'updatedAt'=>self::iso(get_post_meta($id,'_igf_marketing_updated_at',true) ?: $post->post_modified_gmt),
                'notification'=>in_array($notice,array('queued','failed','uncertain'),true)?$notice:'not_sent');
        }
        $response = new WP_REST_Response(array('applications'=>$rows,'page'=>$page,'hasMore'=>$page<(int)$query->max_num_pages));
        $response->header('Cache-Control','private, no-store, max-age=0');
        return $response;
    }
    public static function submitted($meta_id, $id, $key, $value) {
        if ($key === '_suite_status' && get_post_type($id) === 'acg_client_deal') { update_post_meta($id,'_igf_marketing_updated_at',gmdate('c')); }
        if ($key !== '_suite_application_submitted' || !$value || get_post_type($id) !== 'acg_client_deal' || get_post_meta($id,'_suite_test',true)) { return; }
        if (!wp_next_scheduled('igf_abstract_submission_notice',array((int)$id))) {
            wp_schedule_single_event(time()+10, 'igf_abstract_submission_notice', array((int)$id));
        }
    }
    public static function notify($id) {
        $id = absint($id);
        if (get_post_type($id) !== 'acg_client_deal' || !get_post_meta($id,'_suite_application_submitted',true)) { return; }
        // A permanent per-application lock avoids duplicate mail on repeated hooks or uncertain sends.
        // A failed/uncertain message is reviewed manually; never blindly resend.
        if (!add_option('igf_abstract_notice_'.$id, gmdate('c'), '', false)) { return; }
        update_post_meta($id,'_igf_marketing_notification','uncertain');
        $test = (bool)get_post_meta($id,'_suite_test',true);
        $subject = ($test?'[TEST ONLY] ':'').'Abstract application ACG-'.$id.' submitted';
        $message = ($test?"PRIVATE SYNTHETIC TEST — no real applicant or financing request.\n\n":'');
        $message .= 'Application ACG-'.$id." has been submitted for advisor review.\n\n";
        $message .= "Open Command Center, then Marketing > Abstract > Applications:\nhttps://command.igfventures.com\n\n";
        $message .= "Documents and applicant details remain in the private Client Suite. Sign-in and assigned access are required.\n";
        $accepted = wp_mail('info@abstractcapitalgroup.com',$subject,$message,array('Content-Type: text/plain; charset=UTF-8'));
        update_post_meta($id,'_igf_marketing_notification',$accepted?'queued':'failed');
        update_post_meta($id,'_igf_marketing_notification_at',gmdate('c'));
    }
    public static function menu() { add_submenu_page('acg-client-suite','Marketing connection','Marketing connection','manage_options','igf-abstract-marketing',array(__CLASS__,'screen')); }
    public static function screen() {
        if (!current_user_can('manage_options')) { return; }
        echo '<div class="wrap"><h1>Abstract Marketing connection</h1><p>Read-only application references, program and progress are available to signed Abstract Marketing requests. Applicant details and documents remain private here.</p><p>Public Client Suite invitations and campaign sending are unchanged.</p><h2>Private HELOC test · ACG-10211</h2>';
        $state = get_post_meta(10211,'_igf_marketing_notification',true) ?: 'not_sent';
        echo '<p>Notification: <strong>'.esc_html($state).'</strong>. Queued means the mail service accepted it; inbox delivery must be verified separately.</p>';
        echo '<form method="post" action="'.esc_url(admin_url('admin-post.php')).'">';
        wp_nonce_field('igf_abstract_test_notice');
        echo '<input type="hidden" name="action" value="igf_abstract_test_notice"><p>Send one test notification to info@abstractcapitalgroup.com, containing only the test reference and a Command Center link.</p>';
        submit_button('Send private test notification','primary','submit',true, get_option('igf_abstract_notice_10211') ? array('disabled'=>'disabled') : array());
        echo '</form></div>';
    }
    public static function test_notice() {
        if (!current_user_can('manage_options')) { wp_die('Administrator access required.',403); }
        check_admin_referer('igf_abstract_test_notice');
        if (get_post_type(10211) !== 'acg_client_deal' || !get_post_meta(10211,'_suite_test',true)) { wp_die('Private test application required.',400); }
        self::notify(10211);
        wp_safe_redirect(admin_url('admin.php?page=igf-abstract-marketing')); exit;
    }
}
IGF_Abstract_Marketing::boot();
