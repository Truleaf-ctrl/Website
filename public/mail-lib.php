<?php
// Shared mail + storage helpers for send-form.php, subscribe.php, unsubscribe.php and notify-subscribers.php.
// Zoho SMTP settings live in send-form.config.php (see send-form.config.example.php), never in git.

// Settings: one folder above the website files first (survives deploys, not reachable from the web), then next to this file.
function tl_config(): ?array {
    foreach ([dirname(__DIR__) . '/send-form.config.php', __DIR__ . '/send-form.config.php'] as $file) {
        if (is_file($file)) {
            $cfg = include $file;
            return is_array($cfg) ? $cfg : null;
        }
    }
    return null;
}

function tl_smtp_ready(?array $cfg): bool {
    return is_array($cfg) && !empty($cfg['host']) && !empty($cfg['user']) && !empty($cfg['pass']);
}

// Minimal SMTP client (no libraries needed): port 465 = SSL, port 587 = STARTTLS, anything else = plain (testing only).
function smtp_expect($fp, array $ok): string {
    $reply = '';
    while (($line = fgets($fp, 1024)) !== false) {
        $reply .= $line;
        if (strlen($line) < 4 || $line[3] === ' ') break;
    }
    if (!in_array((int) substr($reply, 0, 3), $ok, true)) throw new RuntimeException('SMTP: ' . trim($reply));
    return $reply;
}
function smtp_cmd($fp, string $cmd, array $ok): string {
    fwrite($fp, $cmd . "\r\n");
    return smtp_expect($fp, $ok);
}
function smtp_send(array $cfg, string $to, string $rawHeaders, string $rawBody): void {
    $host = $cfg['host']; $port = (int) ($cfg['port'] ?? 465);
    $fp = @stream_socket_client(($port === 465 ? 'ssl://' : 'tcp://') . $host . ':' . $port, $en, $es, 15);
    if (!$fp) throw new RuntimeException('SMTP connect failed: ' . $es);
    stream_set_timeout($fp, 20);
    try {
        smtp_expect($fp, [220]);
        smtp_cmd($fp, 'EHLO truleaf.in', [250]);
        if ($port === 587) {
            smtp_cmd($fp, 'STARTTLS', [220]);
            if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('SMTP: TLS failed');
            smtp_cmd($fp, 'EHLO truleaf.in', [250]);
        }
        smtp_cmd($fp, 'AUTH LOGIN', [334]);
        smtp_cmd($fp, base64_encode($cfg['user']), [334]);
        smtp_cmd($fp, base64_encode($cfg['pass']), [235]);
        smtp_cmd($fp, 'MAIL FROM:<' . ($cfg['from'] ?? $cfg['user']) . '>', [250]);
        smtp_cmd($fp, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtp_cmd($fp, 'DATA', [354]);
        $data = preg_replace('/\r?\n/', "\r\n", $rawHeaders . "\r\n\r\n" . $rawBody);
        $data = preg_replace('/^\./m', '..', $data);
        fwrite($fp, $data . "\r\n.\r\n");
        smtp_expect($fp, [250]);
        @smtp_cmd($fp, 'QUIT', [221]);
    } finally {
        fclose($fp);
    }
}

// Sends one message (text + optional HTML) through Zoho SMTP when configured, otherwise PHP mail().
function tl_mail(?array $cfg, string $to, string $subject, string $text, ?string $html = null, array $extraHeaders = []): bool {
    $from = tl_smtp_ready($cfg) ? ($cfg['from'] ?? $cfg['user']) : 'no-reply@truleaf.in';
    $headers = ['From: Truleaf <' . $from . '>', 'MIME-Version: 1.0'];
    foreach ($extraHeaders as $h) $headers[] = $h;
    $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    if ($html !== null) {
        $b = 'tl_' . bin2hex(random_bytes(10));
        $headers[] = 'Content-Type: multipart/alternative; boundary="' . $b . '"';
        $body  = '--' . $b . "\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($text));
        $body .= '--' . $b . "\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html));
        $body .= '--' . $b . '--';
    } else {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8';
        $headers[] = 'Content-Transfer-Encoding: 8bit';
        $body = $text;
    }
    if (tl_smtp_ready($cfg)) {
        $full  = 'Date: ' . date('r') . "\r\n";
        $full .= 'Message-ID: <' . bin2hex(random_bytes(8)) . '@truleaf.in>' . "\r\n";
        $full .= 'To: ' . $to . "\r\n";
        $full .= 'Subject: ' . $encodedSubject . "\r\n";
        $full .= implode("\r\n", $headers);
        try {
            smtp_send($cfg, $to, $full, $body);
            return true;
        } catch (Throwable $e) {
            error_log('mail error: ' . $e->getMessage());
            return false;
        }
    }
    return mail($to, $encodedSubject, $body, implode("\r\n", $headers), '-f' . $from);
}

function tl_site_url(?array $cfg): string {
    return rtrim($cfg['site_url'] ?? 'https://truleaf.in', '/');
}

// ---- subscriber list: one JSON file outside the web folder, locked while it is changed ----
function tl_data_dir(?array $cfg): string {
    $dir = $cfg['data_dir'] ?? (dirname(__DIR__) . '/truleaf-data');
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    return $dir;
}

// Reads a JSON file, lets $change edit it, writes it back, all under one lock. Returns what $change returned.
function tl_json_update(string $file, callable $change) {
    $fp = fopen($file, 'c+');
    if (!$fp) throw new RuntimeException('Cannot open ' . basename($file));
    flock($fp, LOCK_EX);
    $raw = stream_get_contents($fp);
    $data = $raw !== '' && $raw !== false ? json_decode($raw, true) : [];
    if (!is_array($data)) $data = [];
    $result = $change($data);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}

function tl_json_read(string $file): array {
    if (!is_file($file)) return [];
    $data = json_decode((string) file_get_contents($file), true);
    return is_array($data) ? $data : [];
}

function tl_page(string $title, string $message, string $linkText = 'Back to the blog', string $linkHref = '/blog'): void {
    header('Content-Type: text/html; charset=utf-8');
    $t = htmlspecialchars($title, ENT_QUOTES);
    $m = htmlspecialchars($message, ENT_QUOTES);
    $lt = htmlspecialchars($linkText, ENT_QUOTES);
    $lh = htmlspecialchars($linkHref, ENT_QUOTES);
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' . $t . ' | Truleaf</title></head>'
       . '<body style="margin:0;background:#f3f3f7;font-family:Helvetica,Arial,sans-serif;color:#1e1e1e"><div style="max-width:520px;margin:12vh auto;padding:40px;background:#fff;border-radius:24px;text-align:center">'
       . '<h1 style="font-size:26px;margin:0 0 12px">' . $t . '</h1><p style="font-size:16px;line-height:1.6;color:#45454c;margin:0 0 28px">' . $m . '</p>'
       . '<a href="' . $lh . '" style="display:inline-block;background:#272c7d;color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px;font-size:15px">' . $lt . '</a></div></body></html>';
}
