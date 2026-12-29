<?php
// Copy this file to send-form.config.php ON THE SERVER and fill it in. Best place: one folder ABOVE the website
// files (outside public_html), so deploys never overwrite it and it cannot be opened from the web.
// It also works next to send-form.php.
// Do not commit the real file: it holds a password. It is listed in .gitignore.
//
// Zoho: create an app-specific password (Zoho Accounts > Security > App Passwords) for the sending mailbox.
// India data centre: smtp.zoho.in, other regions: smtp.zoho.com (check which one your mail account uses).
return [
    'host' => 'smtp.zoho.in',
    'port' => 465,                       // 465 = SSL, 587 = STARTTLS
    'user' => 'no-reply@truleaf.in',     // the Zoho mailbox that sends the form emails
    'pass' => 'APP-SPECIFIC-PASSWORD',
    'from' => 'no-reply@truleaf.in',     // must be the same mailbox (or an alias of it)
    // Blog subscriptions (optional):
    // 'site_url'   => 'https://truleaf.in',
    // 'notify_key' => 'long-random-string',  // only needed to run notify-subscribers.php by URL instead of cron
];
