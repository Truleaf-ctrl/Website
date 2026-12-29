<?php
// Blog subscription signup. POST JSON {email, website}. Sends a confirmation email (double opt-in).
require __DIR__ . '/mail-lib.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out(int $code, array $body): void { http_response_code($code); echo json_encode($body); exit; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(405, ['ok' => false, 'error' => 'POST only']);

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;
if (!empty($in['website'])) out(200, ['ok' => true]); // honeypot: pretend success

$email = strtolower(trim((string) ($in['email'] ?? '')));
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 200) {
    out(422, ['ok' => false, 'error' => 'Please enter a valid email address.']);
}

$cfg = tl_config();
$file = tl_data_dir($cfg) . '/subscribers.json';

// Simple rate limit: 20 signups per hour per IP.
$ip = $_SERVER['REMOTE_ADDR'] ?? 'x';
$rl = tl_data_dir($cfg) . '/ratelimit.json';
$limited = tl_json_update($rl, function (&$d) use ($ip) {
    $now = time();
    foreach ($d as $k => $v) if ($v['t'] < $now - 3600) unset($d[$k]);
    $key = hash('sha256', $ip);
    $d[$key] = ['t' => $d[$key]['t'] ?? $now, 'n' => ($d[$key]['n'] ?? 0) + 1];
    return $d[$key]['n'] > 20;
});
if ($limited) out(429, ['ok' => false, 'error' => 'Too many attempts. Please try again later.']);

// Returns the token to email, or null when nothing needs sending (already confirmed).
$result = tl_json_update($file, function (&$subs) use ($email) {
    foreach ($subs as &$s) {
        if ($s['email'] === $email) {
            if ($s['status'] === 'confirmed') return null;
            $s['status'] = 'pending';
            $s['requested'] = time();
            return $s['token'];
        }
    }
    $token = bin2hex(random_bytes(16));
    $subs[] = ['email' => $email, 'token' => $token, 'status' => 'pending', 'requested' => time()];
    return $token;
});

if ($result !== null) {
    $base = tl_site_url($cfg);
    $link = $base . '/subscribe-confirm.php?t=' . $result;
    $text = "Confirm your subscription to the Truleaf blog:\n\n$link\n\nIf you didn't ask for this, ignore this email and nothing will happen.\n\nTruleaf";
    $html = '<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#1e1e1e">'
          . '<h2 style="margin:0 0 12px">Confirm your subscription</h2>'
          . '<p style="line-height:1.6;color:#45454c">Tap the button to get an email whenever Truleaf publishes a new article.</p>'
          . '<p><a href="' . $link . '" style="display:inline-block;background:#272c7d;color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px">Confirm subscription</a></p>'
          . '<p style="font-size:13px;color:#777">If you didn\'t ask for this, ignore this email and nothing will happen.</p></div>';
    if (!tl_mail($cfg, $email, 'Confirm your Truleaf blog subscription', $text, $html)) {
        out(500, ['ok' => false, 'error' => 'Could not send right now.']);
    }
}
out(200, ['ok' => true]);
