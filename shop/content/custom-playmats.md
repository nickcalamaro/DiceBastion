---
title: "Custom playmats by Caleb"
description: "Commission a custom playmat designed by Caleb. About two weeks turnaround with two rounds of feedback."
---

<link rel="stylesheet" href="/css/forms.css?v=playmat-mobile-1">
<link rel="stylesheet" href="/lib/splide/splide.min.css">
<section id="custom-playmats" class="playmat-section playmat-section--page" aria-labelledby="playmat-heading">
<div class="playmat-intro">
<h1 id="playmat-heading" class="playmat-page-title playmat-page-title--banner">
<img src="/img/playmats/banner.png" alt="Custom playmats by Caleb" width="1600" height="520" class="playmat-banner" decoding="async" fetchpriority="high">
</h1>
<p class="playmat-intro-lead">Our very own Caleb designs and puts together custom playmats for all kinds of card games. These mats are perfect for showing off your favourite characters when playing your favourite game, or even for use as a deskmat or decoration. Share what you have in mind and they will work with you from the to design your perfect playmat that you can collect right from the club!</p>
</div>
<div class="playmat-process">
<h2>How a commission works</h2>
<p class="playmat-process-lead">We'll work with you to design your playmat and settle on a design you like before anything goes off to print.</p>
<div class="playmat-phases">
<div class="playmat-phase">
<span class="playmat-phase-label">Step 1</span>
<h3>Brief</h3>
<p>Send your ideas, references, and any text or motifs you want on the mat. We will confirm details and timeline by email and send a payment link for 50% of the cost.</p>
</div>
<div class="playmat-phase">
<span class="playmat-phase-label">Step 2</span>
<h3>First look</h3>
<p>We'll send you an initial design for you to review. Let us know what you think so we can keep what works, make changes, or go in a different direction.</p>
</div>
<div class="playmat-phase">
<span class="playmat-phase-label">Step 3</span>
<h3>Revisions</h3>
<p>We'll update the design based on your feedback. You get a second round of feedback to lock in the final version. If more changes are required after that we'll give you a quote to finish it off.</p>
</div>
<div class="playmat-phase">
<span class="playmat-phase-label">Step 4</span>
<h3>Print</h3>
<p>Once you sign off, the mat goes to print! Local collection (we'll arrange a time with you, usually within 24 hours) or arrange for local delivery.</p>
</div>
</div>
</div>
<div class="playmat-portfolio">
<h2>Recent work</h2>
<p class="playmat-portfolio-lead">A selection of finished mats. More examples will appear here as new commissions are completed.</p>
{{< playmat-carousel >}}
</div>
<div class="playmat-form-wrap">
<div id="playmat-form-state" class="card">
<h2 class="card-header">Request a commission</h2>
<p class="playmat-form-lead">Tell us about your project. We will get back to you by email to confirm the brief, talk through pricing, and agree a start date.</p>
<div class="playmat-timeline-note">Please allow about two weeks from a confirmed brief. Each commission includes two rounds of feedback before the final design is sent to print.</div>
<form id="playmat-form" novalidate>

<div class="playmat-form-block">
<h3 class="playmat-form-block-title">Your details</h3>
<div class="form-row">
<div class="form-group">
<label class="form-label" for="playmat-name">Your name</label>
<input type="text" id="playmat-name" class="form-input" required autocomplete="name" placeholder="Your full name">
</div>
<div class="form-group">
<label class="form-label" for="playmat-email">Email address</label>
<input type="email" id="playmat-email" class="form-input" required autocomplete="email" placeholder="you@example.com">
</div>
</div>
</div>

<div class="playmat-form-block">
<h3 class="playmat-form-block-title">The game</h3>
<div class="form-group">
<label class="form-label" for="playmat-game">What is the playmat for?</label>
<input type="text" id="playmat-game" class="form-input" required placeholder="e.g. Magic: The Gathering, Cardfight!! Vanguard, desk mat">
<p class="form-hint">Name the game or how you plan to use the mat.</p>
</div>
</div>

<div class="playmat-form-block">
<h3 class="playmat-form-block-title">Design</h3>
<div class="form-group">
<label class="form-label" for="playmat-design">Characters, scenes, and overall look</label>
<textarea id="playmat-design" class="form-textarea" rows="5" required placeholder="Describe the characters, artwork, colours, or mood you want."></textarea>
</div>
<div class="form-group">
<label class="form-label" for="playmat-layout">Layout and extras</label>
<textarea id="playmat-layout" class="form-textarea" rows="4" placeholder="Zones for your game, text or logos to include, borders, or anything else about how the mat should be arranged."></textarea>
<p class="form-hint">Optional, but helpful if you already have preferences.</p>
</div>
</div>

<div class="playmat-form-block">
<h3 class="playmat-form-block-title">Reference files</h3>
<div class="form-group">
<label class="form-label" for="playmat-files">Attachments</label>
<input type="file" id="playmat-files" class="form-input form-file" accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf" multiple>
<p class="form-hint">PNG, JPG, or PDF. Up to 5 files, 5&nbsp;MB each, 15&nbsp;MB in total.</p>
<ul id="playmat-file-list" class="playmat-file-list" hidden></ul>
</div>
</div>

<div class="playmat-form-block">
<div class="form-group checkbox-group">
<input type="checkbox" id="playmat-timeline" class="checkbox-input" required>
<label class="checkbox-label" for="playmat-timeline">I agree to pay half the amount before starting the design and the other half on delivery.</label>
</div>
<input type="text" id="playmat-hp" name="website" autocomplete="off" tabindex="-1" style="position:absolute;left:-9999px;opacity:0;" aria-hidden="true">
<div class="form-group">
<div class="form-label">Security check</div>
<div id="playmat-ts" data-sitekey="0x4AAAAAACAB4xlOnW3S8K0k" data-size="flexible"></div>
</div>
<div id="playmat-error" class="alert alert-error" style="display:none; margin-bottom: 1rem;"></div>
<button type="submit" id="playmat-submit" class="btn btn-primary btn-full">Send commission request</button>
</div>

</form>
</div>
<div id="playmat-success-state" class="card" style="display:none;">
<div class="alert alert-success" style="margin-bottom: 1.25rem;">Thanks. Your request has been sent. We will get back to you at the email address you provided.</div>
<p style="color: rgb(var(--color-neutral-600)); margin: 0;">If you do not hear from us within a few days, email <a href="mailto:caleb@dicebastion.com" class="link" style="color: rgb(var(--color-primary-600));">caleb@dicebastion.com</a> with a short note and we will follow up.</p>
</div>
</div>
</section>
<script src="/lib/splide/splide.min.js"></script>
<script src="/js/custom-playmats.js?v=mobile-1"></script>
