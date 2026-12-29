<?php
require __DIR__ . '/mail-lib.php';
$t = preg_replace('/[^a-f0-9]/', '', (string) ($_GET['t'] ?? ''));
$cfg = tl_config();
$file = tl_data_dir($cfg) . '/subscribers.json';
$ok = $t !== '' && tl_json_update($file, function (&$subs) use ($t) {
    foreach ($subs as &$s) {
        if (hash_equals($s['token'], $t)) { $s['status'] = 'confirmed'; $s['confirmed'] = time(); return true; }
    }
    return false;
});
header('X-Robots-Tag: noindex');
if ($ok) tl_page('You\'re subscribed', 'Thanks. We\'ll email you when a new article goes up.');
else { http_response_code(404); tl_page('Link not valid', 'This confirmation link is invalid or has expired. Please subscribe again from the blog.'); }
