<?php
// Receives the contact (buyer / manufacturer), careers and retail-brief forms and emails them to charles.r@truleaf.in.
// Upload this file next to the .html files on Hostinger (public_html).
//
// Mail goes out through Zoho SMTP when send-form.config.php sits next to this file or one folder above it (see send-form.config.example.php;
// that file holds the password, lives on the server only and is never committed). Without it, falls back to PHP mail().

const TO_ADDRESS   = 'charles.r@truleaf.in';
const FROM_ADDRESS = 'no-reply@truleaf.in'; // used by the mail() fallback; with Zoho SMTP the sender is the configured mailbox
const MAX_UPLOAD   = 5 * 1024 * 1024;

header('Content-Type: application/json; charset=utf-8');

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

function respond(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'POST only']);
}

// hidden "website" field: humans leave it empty, bots fill it in. Pretend success so they do not retry.
if (!empty($_POST['website'])) {
    respond(200, ['ok' => true]);
}

// header values must never carry line breaks (prevents header injection)
function clean_line(string $v): string {
    return trim(preg_replace('/[\r\n]+/', ' ', $v));
}

function field(string $key, int $max = 2000): string {
    $v = isset($_POST[$key]) ? (string)$_POST[$key] : '';
    $v = trim(str_replace("\0", '', $v));
    return mb_substr($v, 0, $max);
}

$type  = field('form', 20);
$name  = clean_line(field('name', 120));
$email = clean_line(field('email', 160));

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(422, ['ok' => false, 'error' => 'Name and a valid email are required.']);
}

$labels = [
    'contact' => 'Contact enquiry',
    'buyer'   => 'Buyer enquiry',
    'manufacturer' => 'Manufacturer enquiry',
    'careers' => 'Careers application',
    'brief'   => 'Retail brief',
];
if (!isset($labels[$type])) {
    respond(422, ['ok' => false, 'error' => 'Unknown form.']);
}

$rows = ['Name' => $name, 'Email' => $email];
if ($type === 'careers') {
    $rows += [
        'Phone'     => field('phone', 40),
        'Link'      => field('link', 300),
        'Role'      => field('role', 120),
        'Note'      => field('note'),
    ];
} elseif ($type === 'manufacturer') {
    $phone = trim(field('phoneCode', 12) . ' ' . field('phone', 40));
    $rows += [
        'Phone'          => $phone,
        'Country'        => field('country', 80),
        'Company'        => field('company', 160),
        'Makes'          => field('product', 200),
        'Certifications' => field('certifications', 200),
        'Message'        => field('message'),
    ];
} else {
    $phone = trim(field('phoneCode', 12) . ' ' . field('phone', 40));
    $rows += [
        'Phone'   => $phone,
        'Country' => field('country', 80),
        'Product' => field('product', 160),
        'Message' => field('message'),
    ];
}

$body = '';
foreach ($rows as $label => $value) {
    if ($value !== '') $body .= $label . ': ' . $value . "\n";
}
$body .= "\nSent from " . ($_SERVER['HTTP_HOST'] ?? 'truleaf.in') . ' (' . $labels[$type] . ')';

$subject = '[Truleaf] ' . $labels[$type] . ' from ' . $name;
$encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';

$headers  = 'From: Truleaf Website <' . FROM_ADDRESS . ">\r\n";
$headers .= 'Reply-To: ' . $name . ' <' . $email . ">\r\n";
$headers .= "MIME-Version: 1.0\r\n";

$message = '';
$attachment = null;

if ($type === 'careers') {
    $f = $_FILES['resume'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK || $f['size'] > MAX_UPLOAD || !preg_match('/\.(pdf|docx?)$/i', $f['name'])) {
        respond(422, ['ok' => false, 'error' => 'Please attach a PDF, DOC or DOCX under 5 MB.']);
    }
    $attachment = $f;
}

if ($attachment) {
    $boundary = 'tl_' . bin2hex(random_bytes(12));
    $headers .= 'Content-Type: multipart/mixed; boundary="' . $boundary . "\"\r\n";
    $filename = preg_replace('/[^\w.\- ]+/', '_', basename($attachment['name']));
    $message  = '--' . $boundary . "\r\n";
    $message .= "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n";
    $message .= $body . "\r\n";
    $message .= '--' . $boundary . "\r\n";
    $message .= 'Content-Type: application/octet-stream; name="' . $filename . "\"\r\n";
    $message .= "Content-Transfer-Encoding: base64\r\n";
    $message .= 'Content-Disposition: attachment; filename="' . $filename . "\"\r\n\r\n";
    $message .= chunk_split(base64_encode(file_get_contents($attachment['tmp_name']))) . "\r\n";
    $message .= '--' . $boundary . '--';
} else {
    $headers .= "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n";
    $message = $body;
}

// look one folder above the website files first (survives deploys, not reachable from the web), then next to this file
$cfg = null;
foreach ([dirname(__DIR__) . '/send-form.config.php', __DIR__ . '/send-form.config.php'] as $configFile) {
    if (is_file($configFile)) {
        $cfg = include $configFile;
        break;
    }
}

if (is_array($cfg) && !empty($cfg['host']) && !empty($cfg['user']) && !empty($cfg['pass'])) {
    $from = $cfg['from'] ?? $cfg['user'];
    $headers = str_replace('<' . FROM_ADDRESS . '>', '<' . $from . '>', $headers);
    $full  = 'Date: ' . date('r') . "\r\n";
    $full .= 'Message-ID: <' . bin2hex(random_bytes(8)) . '@truleaf.in>' . "\r\n";
    $full .= 'To: ' . TO_ADDRESS . "\r\n";
    $full .= 'Subject: ' . $encodedSubject . "\r\n";
    $full .= rtrim($headers, "\r\n");
    try {
        smtp_send($cfg, TO_ADDRESS, $full, $message);
        $sent = true;
    } catch (Throwable $e) {
        error_log('send-form SMTP error: ' . $e->getMessage());
        $sent = false;
    }
} else {
    $sent = mail(TO_ADDRESS, $encodedSubject, $message, $headers, '-f' . FROM_ADDRESS);
}

if (!$sent) {
    respond(500, ['ok' => false, 'error' => 'Could not send right now.']);
}
respond(200, ['ok' => true]);
