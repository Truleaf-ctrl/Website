<?php
// GET shows a confirm button (so mail scanners that prefetch links don't unsubscribe people); POST (also RFC 8058 one-click) removes.
require __DIR__ . '/mail-lib.php';
$t = preg_replace('/[^a-f0-9]/', '', (string) ($_GET['t'] ?? ''));
header('X-Robots-Tag: noindex');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $cfg = tl_config();
    $file = tl_data_dir($cfg) . '/subscribers.json';
    $done = $t !== '' && tl_json_update($file, function (&$subs) use ($t) {
        foreach ($subs as $i => $s) {
            if (hash_equals($s['token'], $t)) { array_splice($subs, $i, 1); return true; }
        }
        return false;
    });
    if (isset($_POST['List-Unsubscribe'])) { echo 'ok'; exit; }
    tl_page('You\'ve unsubscribed', $done ? 'We\'ve removed you from the Truleaf blog list. You won\'t get any more emails.' : 'You\'re already unsubscribed.');
    exit;
}
header('Content-Type: text/html; charset=utf-8');
echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe | Truleaf</title></head>'
   . '<body style="margin:0;background:#f3f3f7;font-family:Helvetica,Arial,sans-serif;color:#1e1e1e"><div style="max-width:520px;margin:12vh auto;padding:40px;background:#fff;border-radius:24px;text-align:center">'
   . '<h1 style="font-size:26px;margin:0 0 12px">Unsubscribe?</h1><p style="font-size:16px;line-height:1.6;color:#45454c;margin:0 0 28px">You will stop getting new-article emails from Truleaf.</p>'
   . '<form method="post" action="/unsubscribe.php?t=' . htmlspecialchars($t, ENT_QUOTES) . '"><button style="background:#272c7d;color:#fff;border:0;padding:14px 26px;border-radius:999px;font-size:15px;cursor:pointer">Yes, unsubscribe</button></form></div></body></html>';
