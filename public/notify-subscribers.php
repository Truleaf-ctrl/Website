<?php
// Emails confirmed subscribers about newly published blog posts.
// Run by a Hostinger cron job every ~15 minutes:  php /home/<user>/domains/truleaf.in/public_html/notify-subscribers.php
// Or by URL with the key from send-form.config.php:  /notify-subscribers.php?key=...
// The first run only records the existing posts (no emails), so old articles are never sent.
require __DIR__ . '/mail-lib.php';

$cli = PHP_SAPI === 'cli';
$cfg = tl_config();
if (!$cli) {
    header('Content-Type: text/plain; charset=utf-8');
    $key = (string) ($cfg['notify_key'] ?? '');
    if ($key === '' || !hash_equals($key, (string) ($_GET['key'] ?? ''))) { http_response_code(403); exit("Forbidden\n"); }
}
if (!tl_smtp_ready($cfg)) exit("SMTP not configured yet; nothing sent.\n");

$base = tl_site_url($cfg);
$q = '*[_type=="post" && !(_id in path("drafts.**")) && hidden != true && defined(slug.current)] | order(date desc)[0...30]{_id,title,"slug":slug.current,"excerpt":coalesce(excerpt,"")}';
$url = $cfg['posts_url'] ?? ('https://qir915mw.apicdn.sanity.io/v2024-01-01/data/query/production?query=' . rawurlencode($q));
$ctx = stream_context_create(['http' => ['timeout' => 20]]);
$raw = @file_get_contents($url, false, $ctx);
$posts = $raw ? (json_decode($raw, true)['result'] ?? null) : null;
if (!is_array($posts)) exit("Could not read posts from Sanity.\n");

$dir = tl_data_dir($cfg);
$stateFile = $dir . '/notified.json';
$state = tl_json_read($stateFile);
if (!isset($state['ids'])) { // first run: seed
    tl_json_update($stateFile, function (&$s) use ($posts) { $s['ids'] = array_column($posts, '_id'); });
    exit('Seeded ' . count($posts) . " existing posts. No emails sent.\n");
}
$new = array_values(array_filter($posts, fn($p) => !in_array($p['_id'], $state['ids'], true)));
if (!$new) exit("No new posts.\n");

$subs = array_values(array_filter(tl_json_read($dir . '/subscribers.json'), fn($s) => $s['status'] === 'confirmed'));
$e = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES);
$cap = 200; // per run, to stay inside host limits
$sentCount = 0;

foreach (array_reverse($new) as $p) { // oldest first
    $link = $base . '/blog-post?post=' . rawurlencode($p['slug']);
    $sentFile = $dir . '/sent-' . md5($p['_id']) . '.json';
    $done = tl_json_read($sentFile);
    $complete = true;
    foreach ($subs as $s) {
        if (isset($done[$s['email']])) continue;
        if ($sentCount >= $cap) { $complete = false; break; }
        $unsub = $base . '/unsubscribe.php?t=' . $s['token'];
        $excerpt = trim($p['excerpt']);
        $text = "New on the Truleaf blog:\n\n{$p['title']}\n" . ($excerpt ? "\n$excerpt\n" : '') . "\nRead it: $link\n\nUnsubscribe: $unsub\n";
        $html = '<div style="font-family:Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:32px;color:#1e1e1e">'
              . '<p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#272c7d;margin:0 0 12px">New on the Truleaf blog</p>'
              . '<h2 style="margin:0 0 12px;font-size:24px;line-height:1.3">' . $e($p['title']) . '</h2>'
              . ($excerpt ? '<p style="line-height:1.6;color:#45454c">' . $e($excerpt) . '</p>' : '')
              . '<p><a href="' . $e($link) . '" style="display:inline-block;background:#272c7d;color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px">Read the article</a></p>'
              . '<hr style="border:0;border-top:1px solid #e3e3ea;margin:32px 0 16px"><p style="font-size:12px;color:#777">You\'re getting this because you subscribed at truleaf.in. <a href="' . $e($unsub) . '" style="color:#777">Unsubscribe</a></p></div>';
        $ok = tl_mail($cfg, $s['email'], 'New on the Truleaf blog: ' . $p['title'], $text, $html, [
            'List-Unsubscribe: <' . $unsub . '>',
            'List-Unsubscribe-Post: List-Unsubscribe=One-Click',
        ]);
        if ($ok) { $done[$s['email']] = time(); $sentCount++; }
        else $complete = false;
    }
    tl_json_update($sentFile, function (&$d) use ($done) { $d = $done; });
    if ($complete) {
        tl_json_update($stateFile, function (&$st) use ($p) { $st['ids'][] = $p['_id']; });
    } else break; // retry the rest next run
}
echo "Sent $sentCount emails for " . count($new) . " new post(s).\n";
