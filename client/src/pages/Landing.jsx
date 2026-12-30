import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import './Landing.css';

// Static marketing markup. Workspace name/phone/email/address are filled in
// from the branding API via textContent after mount (see effect below);
// nothing API-fed is interpolated into this HTML.
const BODY_HTML = "\n<!-- SVG icon set -->\n<svg width=\"0\" height=\"0\" style=\"position:absolute\" aria-hidden=\"true\"><defs>\n<symbol id=\"i-dumbbell\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><path d=\"M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11\"/></symbol>\n<symbol id=\"i-cal\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M3 10h18M8 3v4M16 3v4\"/></symbol>\n<symbol id=\"i-user\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6\"/></symbol>\n<symbol id=\"i-phone\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z\"/></symbol>\n<symbol id=\"i-chat\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 12a9 9 0 1 0-16.6 4.4L3 21l4.7-1.3A9 9 0 0 0 21 12z\"/><path d=\"M8.5 10.5c.5 2.5 2.5 4.5 5 5l1.5-1.5 2.5 1c-.3 1.4-1.5 2-3 1.8-4-.6-7.4-4-8-8-.2-1.5.4-2.7 1.8-3l1 2.5z\" fill=\"currentColor\" stroke=\"none\"/></symbol>\n<symbol id=\"i-mail\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M3 7l9 6 9-6\"/></symbol>\n<symbol id=\"i-pin\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z\"/><circle cx=\"12\" cy=\"10\" r=\"2.6\"/></symbol>\n<symbol id=\"i-clock\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.5 2\"/></symbol>\n<symbol id=\"i-check\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 12.5l5 5L20 6.5\"/></symbol>\n<symbol id=\"i-arrow\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 12h15M13 6l6 6-6 6\"/></symbol>\n<symbol id=\"i-menu\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h16\"/></symbol>\n<symbol id=\"i-x\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><path d=\"M6 6l12 12M18 6L6 18\"/></symbol>\n<symbol id=\"i-flame\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linejoin=\"round\"><path d=\"M12 3c1 3-2 4.5-2 7a4 4 0 0 0 8 0c0-1.5-.5-2.5-1.2-3.8C18.6 8 20 10 20 13a8 8 0 1 1-16 0c0-5 4-7 8-10z\"/></symbol>\n<symbol id=\"i-qr\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><path d=\"M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z\"/></symbol>\n<symbol id=\"i-heart\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 20.5S4 15.5 4 9.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 5.7-8 10.7-8 10.7z\"/></symbol>\n<symbol id=\"i-salad\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 13h16a8 8 0 0 1-16 0z\"/><path d=\"M12 13c0-4 2-7 6-8-.5 4-2.5 7-6 8zM12 13c0-3.5-1.8-6-5-6.5.4 3.5 2 6 5 6.5z\"/></symbol>\n</defs></svg>\n\n<a class=\"skip-link\" href=\"#main\">Skip to content</a>\n<header>\n  <div class=\"wrap header-in\">\n    <a class=\"logo\" href=\"#home\" aria-label=\"Team Iron Champs home\">\n      <span class=\"logo-mark\"><svg><use href=\"#i-dumbbell\"/></svg></span>\n      <span><b data-ws=\"name\">Team Iron Champs</b><small>Gym · Fitness · Strength</small></span>\n    </a>\n    <nav class=\"main\" aria-label=\"Main\">\n      <a href=\"#home\" class=\"active\">Home</a><a href=\"#programs\">Programs</a>\n      <a href=\"#trainers\" data-default-only>Coach</a><a href=\"#gallery\">Gallery</a><a href=\"#contact\">Contact</a>\n    </nav>\n    <div class=\"header-cta\">\n      <a class=\"btn btn-ghost btn-sm member-login-link\" href=\"/member/login\"><svg><use href=\"#i-user\"/></svg>Member Login</a>\n      <a class=\"btn btn-primary btn-sm\" href=\"#book\">Book Free Trial</a>\n    </div>\n    <button class=\"burger\" id=\"burger\" type=\"button\" aria-label=\"Open menu\" aria-expanded=\"false\" aria-controls=\"mobileMenu\"><svg><use href=\"#i-menu\"/></svg></button>\n  </div>\n</header>\n<div class=\"mobile-menu\" id=\"mobileMenu\" aria-hidden=\"true\">\n  <a href=\"#home\">Home <span>›</span></a><a href=\"#programs\">Programs <span>›</span></a>\n  <a href=\"#trainers\" data-default-only>Coach <span>›</span></a><a href=\"#gallery\">Gallery <span>›</span></a><a href=\"#contact\">Contact <span>›</span></a>\n  <div class=\"row\" style=\"grid-template-columns:1fr\">\n    <a class=\"btn btn-primary\" href=\"#book\"><svg><use href=\"#i-cal\"/></svg>Book Free Trial</a>\n  </div>\n  <p class=\"mobile-menu-foot\" data-default-only>Mon–Sat · 5:30 AM – 10:00 PM · Sunday 7 AM – 12 PM</p>\n</div>\n\n<main id=\"main\" tabindex=\"-1\">\n<!-- HERO -->\n<section class=\"hero\" id=\"home\">\n  <div class=\"hero-bg\"><img src=\"https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80\" srcset=\"https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=800&q=80 800w, https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1200&q=80 1200w, https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80 1600w\" sizes=\"100vw\" fetchpriority=\"high\" decoding=\"async\" alt=\"Stock photo of a member lifting dumbbells beside a dumbbell rack in a dark gym\"></div>\n  <div class=\"wrap hero-grid\">\n    <div>\n      <span class=\"pill\" id=\"openPillWrap\"><i aria-hidden=\"true\"></i><span id=\"openPill\">Check timings · Mon–Sat 5:30 AM – 10:00 PM</span></span>\n      <h1>Forge your<br><span class=\"hl\">strongest</span><br>version.</h1>\n      <p class=\"sub\">Strength training, fat loss, personal coaching, QR check-in at the desk and a member app — everything you need to stay consistent, under one roof at <span data-ws=\"name\">Team Iron Champs</span>.</p>\n      <div class=\"hero-ctas\">\n        <a class=\"btn btn-primary\" href=\"#book\"><svg><use href=\"#i-cal\"/></svg>Book Free Trial</a>\n        <a class=\"btn btn-ghost\" href=\"#programs\"><svg><use href=\"#i-dumbbell\"/></svg>View Programs</a>\n      </div>\n      <div class=\"stats\" aria-label=\"Gym highlights\">\n        <div class=\"stat\" data-default-only><b class=\"long\">Amit Singh</b><span>Head coach</span></div>\n        <div class=\"stat\" data-default-only><b class=\"long\">Mon–Sat</b><span>5:30 AM – 10:00 PM</span></div>\n        <div class=\"stat\" data-default-only><b class=\"long\">Sunday</b><span>7:00 AM – 12:00 PM</span></div>\n        <div class=\"stat\"><b class=\"long\">QR check-in</b><span>At desk + member app</span></div>\n      </div>\n    </div>\n    <div class=\"hero-cards\">\n      <div class=\"glass\" data-default-only>\n        <h3><svg><use href=\"#i-clock\"/></svg>Today’s timings</h3>\n        <p class=\"big\" id=\"todayTimings\">Mon–Sat · 5:30 AM – 10:00 PM</p>\n        <p><span class=\"open-now\" id=\"openStatus\">● Check timings</span> · Morning &amp; evening batches</p>\n      </div>\n      <div class=\"glass\">\n        <h3><svg><use href=\"#i-flame\"/></svg>First workout free</h3>\n        <p>Try a full session with head coach Amit Singh, goal assessment and diet guidance — no card required.</p>\n        <p style=\"margin-top:10px\"><a href=\"#book\" style=\"color:var(--amber);font-weight:800\">Claim free trial →</a></p>\n      </div>\n      <div class=\"glass qr-row\">\n        <span class=\"qr-icon\" aria-hidden=\"true\"><svg><use href=\"#i-qr\"/></svg></span>\n        <div>\n          <h3>QR check-in at desk</h3>\n          <p>Members check in with QR at the desk — attendance, payments and diet guidance live in the member app.</p>\n        </div>\n      </div>\n    </div>\n  </div>\n</section>\n\n<!-- OFFER -->\n<div class=\"wrap offer reveal\">\n  <div class=\"offer-in\">\n    <div class=\"offer-copy\">\n      <span class=\"tag\">Free trial</span>\n      <h2>Start with a free trial session</h2>\n      <p>Train with head coach Amit Singh, get a fitness assessment and diet guidance — completely free, no card required.</p>\n      <a class=\"btn btn-dark\" href=\"#book\">Book Free Trial <svg><use href=\"#i-arrow\"/></svg></a>\n    </div>\n    <ul class=\"offer-points\">\n      <li><svg aria-hidden=\"true\"><use href=\"#i-check\"/></svg>Full workout session</li>\n      <li><svg aria-hidden=\"true\"><use href=\"#i-check\"/></svg>Goal assessment with Amit Singh</li>\n      <li><svg aria-hidden=\"true\"><use href=\"#i-check\"/></svg>Diet guidance for your goal</li>\n    </ul>\n  </div>\n</div>\n\n<!-- PROGRAMS -->\n<section id=\"programs\">\n  <div class=\"wrap\">\n    <div class=\"sec-head reveal\">\n      <div><span class=\"eyebrow\">Train with purpose</span><h2 class=\"sec\">Programs for<br>every goal</h2></div>\n      <p class=\"lede\">Pick a track and train with head coach Amit Singh, with coaching built around your body, schedule and target.</p>\n    </div>\n    <div class=\"grid3\" id=\"programGrid\"></div>\n  </div>\n</section>\n\n<!-- WHY -->\n<section class=\"why\">\n  <div class=\"wrap why-grid\">\n    <div class=\"why-photo reveal\">\n      <img src=\"https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1200&q=80\" srcset=\"https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=640&q=80 640w, https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1200&q=80 1200w\" sizes=\"(max-width:1024px) 100vw, 50vw\" loading=\"lazy\" decoding=\"async\" alt=\"Stock photo of a member selecting dumbbells from a rack in low gym light\">\n      <div class=\"glass float\">\n        <h3><svg><use href=\"#i-heart\"/></svg>Your progress, in your pocket</h3>\n        <p>Membership, attendance, payments and diet guidance — live in your member app.</p>\n      </div>\n    </div>\n    <div class=\"reveal\">\n      <span class=\"eyebrow\">Why choose us</span>\n      <h2 class=\"sec\">More than a gym.<br>A system that works.</h2>\n      <p class=\"lede\">Great equipment gets you started. Coaching, diet and habit tracking keep you going.</p>\n      <div class=\"feats\">\n        <div class=\"feat\"><span class=\"ic\"><svg><use href=\"#i-user\"/></svg></span><h3>Head coach Amit Singh</h3><p>One coach who knows your training — form correction, progression and safe pushing.</p></div>\n        <div class=\"feat\"><span class=\"ic\"><svg><use href=\"#i-salad\"/></svg></span><h3>Personal diet guidance</h3><p>Indian-meal-friendly nutrition matched to your goal and budget.</p></div>\n        <div class=\"feat\"><span class=\"ic\"><svg><use href=\"#i-qr\"/></svg></span><h3>QR check-in at desk</h3><p>Check in with QR at the desk. Attendance is recorded in your member app.</p></div>\n        <div class=\"feat\"><span class=\"ic\"><svg><use href=\"#i-phone\"/></svg></span><h3>Member app</h3><p>Receipts, streaks and bookings — no front-desk queues.</p></div>\n        <div class=\"feat\"><span class=\"ic\"><svg><use href=\"#i-dumbbell\"/></svg></span><h3>Modern equipment</h3><p>Plate-loaded strength zone, cardio deck and functional area.</p></div>\n        <div class=\"feat\" data-default-only><span class=\"ic\"><svg><use href=\"#i-clock\"/></svg></span><h3>Flexible timings</h3><p>Early morning to late evening Mon–Sat, plus Sunday morning.</p></div>\n      </div>\n    </div>\n  </div>\n</section>\n\n<!-- TRAINERS -->\n<section id=\"trainers\" data-default-only>\n  <div class=\"wrap\">\n    <div class=\"sec-head reveal\">\n      <div><span class=\"eyebrow\">Meet your coach</span><h2 class=\"sec\">Amit Singh<br>trains with you</h2></div>\n      <p class=\"lede\">On the floor during every batch — correcting form, guiding your diet and pushing you safely.</p>\n    </div>\n    <div class=\"trainers\" id=\"trainerGrid\"></div>\n  </div>\n</section>\n\n<!-- TESTIMONIALS -->\n<section class=\"testi\">\n  <div class=\"wrap testi-grid\">\n    <div class=\"testi-photo reveal\">\n      <img src=\"https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80\" srcset=\"https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=640&q=80 640w, https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1200&q=80 1200w\" sizes=\"(max-width:1024px) 100vw, 50vw\" loading=\"lazy\" decoding=\"async\" alt=\"Stock photo of a member performing a barbell squat in a strength zone\">\n      <div class=\"badge\"><b>Coming soon</b><span>Real member stories, shared with permission</span></div>\n    </div>\n    <div class=\"reveal\">\n      <span class=\"eyebrow\">Member stories</span>\n      <h2 class=\"sec\">Member stories<br>coming soon</h2>\n      <p class=\"lede\">We would rather show you real results than invented ones. Member stories will appear here once members share them with permission — meanwhile, come and try a free session with Amit Singh and judge for yourself.</p>\n      <p style=\"margin-top:22px\"><a class=\"btn btn-primary\" href=\"#book\"><svg aria-hidden=\"true\"><use href=\"#i-cal\"/></svg>Book Free Trial</a></p>\n    </div>\n  </div>\n</section>\n\n<!-- GALLERY -->\n<section id=\"gallery\">\n  <div class=\"wrap\">\n    <div class=\"sec-head reveal\">\n      <div><span class=\"eyebrow\">Inside the gym</span><h2 class=\"sec\">Take a look<br>around</h2></div>\n      <p class=\"lede\">Strength zone, cardio deck, functional area and group batches. Photos are illustrative stock images. Tap any photo to view it larger.</p>\n    </div>\n    <div class=\"gallery\" id=\"galleryGrid\"></div>\n  </div>\n</section>\n\n<!-- SCHEDULE -->\n<section style=\"padding-top:20px\" data-default-only>\n  <div class=\"wrap\">\n    <div class=\"sec-head reveal\">\n      <div><span class=\"eyebrow\">Batch timings</span><h2 class=\"sec\">Train when<br>it suits you</h2></div>\n      <p class=\"lede\">Open gym all day Mon–Sat, with batches coached by Amit Singh in the morning and evening. Sunday morning is open-gym only.</p>\n    </div>\n    <div class=\"schedule\">\n      <div class=\"slot reveal\"><h3>Morning batch</h3><span class=\"when\">5:30 AM – 10:00 AM</span>\n        <ul><li><span>Strength &amp; conditioning</span><b>5:30 AM</b></li><li><span>Weight-loss group</span><b>7:00 AM</b></li><li><span>Mobility &amp; stretching</span><b>8:30 AM</b></li></ul></div>\n      <div class=\"slot reveal\"><h3>Daytime</h3><span class=\"when\">10:00 AM – 4:00 PM</span>\n        <ul><li><span>Open gym</span><b>All day</b></li><li><span>Personal training</span><b>By slot</b></li><li><span>Diet consultation with Amit</span><b>12:00 PM</b></li></ul></div>\n      <div class=\"slot reveal\"><h3>Evening batch</h3><span class=\"when\">4:00 PM – 10:00 PM</span>\n        <ul><li><span>Functional training</span><b>5:30 PM</b></li><li><span>Strength &amp; conditioning</span><b>7:00 PM</b></li><li><span>Cardio &amp; core</span><b>8:30 PM</b></li></ul></div>\n    </div>\n  </div>\n</section>\n\n<!-- BOOK -->\n<section class=\"book\" id=\"book\">\n  <div class=\"wrap\">\n    <div class=\"book-in reveal\">\n      <div class=\"book-photo\">\n        <img src=\"https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=1200&q=80\" srcset=\"https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=640&q=80 640w, https://images.unsplash.com/photo-1594381898411-846e7d193883?auto=format&fit=crop&w=1200&q=80 1200w\" sizes=\"(max-width:1024px) 100vw, 50vw\" loading=\"lazy\" decoding=\"async\" alt=\"Stock photo of a coach guiding a member on a weight machine\">\n        <div class=\"cap\">\n          <span class=\"pill\"><i></i>Free trial · no card required</span>\n          <h3 style=\"margin-top:14px\">Your first workout<br>is on us.</h3>\n          <p>Book a visit, meet Amit Singh, try the floor and get clear next steps — before you pay anything.</p>\n        </div>\n      </div>\n      <form class=\"book-form\" id=\"bookForm\" novalidate>\n        <span class=\"eyebrow\">Start your fitness journey</span>\n        <h2>Book your free trial</h2>\n        <p id=\"bookIntro\">Fill this short enquiry form and tell us when you’d like to come. We’ll confirm on call or WhatsApp within working hours.</p>\n        <div class=\"fgrid\">\n          <div class=\"field\"><label for=\"fName\">Full name <span class=\"req\" aria-hidden=\"true\">*</span></label><input id=\"fName\" name=\"name\" autocomplete=\"name\" required aria-required=\"true\" placeholder=\"e.g. Rahul Sharma\" aria-describedby=\"err-fName\"><span class=\"err\" id=\"err-fName\">Please enter your name (at least two letters).</span></div>\n          <div class=\"field\"><label for=\"fMobile\">Mobile number <span class=\"req\" aria-hidden=\"true\">*</span></label><input id=\"fMobile\" name=\"mobile\" type=\"tel\" inputmode=\"tel\" autocomplete=\"tel\" required aria-required=\"true\" placeholder=\"10-digit mobile\" aria-describedby=\"err-fMobile\"><span class=\"err\" id=\"err-fMobile\">Enter a valid 10-digit mobile number.</span></div>\n          <div class=\"field\"><label for=\"fGoal\">Goal / program <span class=\"req\" aria-hidden=\"true\">*</span></label>\n            <select id=\"fGoal\" name=\"goal\" required aria-required=\"true\" aria-describedby=\"err-fGoal\"><option value=\"\">Select a program</option></select><span class=\"err\" id=\"err-fGoal\">Please choose a program.</span></div>\n          <div class=\"field\"><label for=\"fDate\">Preferred date <span class=\"req\" aria-hidden=\"true\">*</span></label><input id=\"fDate\" name=\"date\" type=\"date\" required aria-required=\"true\" aria-describedby=\"err-fDate\"><span class=\"err\" id=\"err-fDate\">Pick a date from today onwards.</span></div>\n          <div class=\"field full\"><label for=\"fTime\">Preferred time <span class=\"req\" aria-hidden=\"true\">*</span></label>\n            <select id=\"fTime\" name=\"time\" required aria-required=\"true\" aria-describedby=\"err-fTime\"><option value=\"\">Select a time</option><option>6:00 AM</option><option>7:00 AM</option><option>8:00 AM</option><option>12:00 PM</option><option>5:30 PM</option><option>7:00 PM</option><option>8:30 PM</option></select><span class=\"err\" id=\"err-fTime\">Please choose a time.</span></div>\n          <div class=\"field full\"><label for=\"fMsg\">Message (optional)</label><textarea id=\"fMsg\" name=\"message\" placeholder=\"Anything we should know? Injuries, target, questions…\"></textarea></div>\n        </div>\n        <button class=\"btn btn-primary\" id=\"bookSubmit\" type=\"submit\" style=\"width:100%;margin-top:22px;min-height:56px\"><svg aria-hidden=\"true\"><use href=\"#i-cal\"/></svg><span id=\"bookSubmitText\">Book Free Trial</span></button>\n        <div class=\"form-ok\" id=\"formOk\" role=\"status\" aria-live=\"polite\" tabindex=\"-1\"></div>\n      </form>\n    </div>\n  </div>\n</section>\n\n<!-- CONTACT -->\n<section id=\"contact\" style=\"padding-top:30px\">\n  <div class=\"wrap\">\n    <div class=\"sec-head reveal\">\n      <div><span class=\"eyebrow\">Contact us</span><h2 class=\"sec\">Visit, call or<br>message us</h2></div>\n      <p class=\"lede\" id=\"contactLede\">Walk-ins are welcome during opening hours. For the fastest reply, message us on WhatsApp.</p>\n    </div>\n    <div class=\"contact-grid\">\n      <div class=\"contact-cards reveal\">\n        <a class=\"c-card\" id=\"callCard\" href=\"#contact\" hidden><span class=\"ic\"><svg><use href=\"#i-phone\"/></svg></span><h3>Call us</h3><p data-ws=\"phone\"></p></a>\n        <a class=\"c-card green\" id=\"waCard\" href=\"#contact\" target=\"_blank\" rel=\"noopener\" hidden><span class=\"ic\"><svg><use href=\"#i-chat\"/></svg></span><h3>WhatsApp</h3><p>Chat with the front desk</p></a>\n        <a class=\"c-card\" id=\"mailCard\" href=\"#contact\" hidden><span class=\"ic\"><svg><use href=\"#i-mail\"/></svg></span><h3>Email</h3><p data-ws=\"email\"></p></a>\n        <div class=\"c-card\" data-default-only><span class=\"ic\"><svg><use href=\"#i-clock\"/></svg></span><h3>Opening hours</h3><p>Mon–Sat · 5:30 AM – 10 PM<br>Sunday · 7 AM – 12 PM</p></div>\n        <div class=\"c-card\" id=\"addressCard\" style=\"grid-column:1/-1\"><span class=\"ic\"><svg><use href=\"#i-pin\"/></svg></span><h3>Visit us</h3><p data-ws=\"address\">Visit us during opening hours — or send the enquiry form above and we will guide you.</p></div>\n      </div>\n      <div class=\"map reveal\" id=\"contactMap\" aria-label=\"Map illustration\">\n        <svg viewBox=\"0 0 600 460\" preserveAspectRatio=\"none\" aria-hidden=\"true\">\n          <rect width=\"600\" height=\"460\" fill=\"#0d1729\"/>\n          <g stroke=\"#1d2c47\" stroke-width=\"14\"><path d=\"M0 110 H600M0 250 H600M0 380 H600M120 0 V460M300 0 V460M470 0 V460\"/></g>\n          <g stroke=\"#27395c\" stroke-width=\"5\"><path d=\"M0 180 H600M0 320 H600M210 0 V460M390 0 V460M60 0 L600 330\"/></g>\n          <g fill=\"#14223c\"><rect x=\"140\" y=\"130\" width=\"140\" height=\"95\" rx=\"10\"/><rect x=\"330\" y=\"20\" width=\"115\" height=\"70\" rx=\"10\"/><rect x=\"20\" y=\"270\" width=\"80\" height=\"90\" rx=\"10\"/><rect x=\"490\" y=\"270\" width=\"90\" height=\"90\" rx=\"10\"/></g>\n          <path d=\"M60 420 C180 340 240 300 300 235\" fill=\"none\" stroke=\"#f59e0b\" stroke-width=\"5\" stroke-dasharray=\"10 9\" stroke-linecap=\"round\"/>\n          <circle cx=\"300\" cy=\"228\" r=\"34\" fill=\"rgba(245,158,11,.22)\"/>\n          <path d=\"M300 196c-17 0-28 11-28 26 0 19 28 42 28 42s28-23 28-42c0-15-11-26-28-26z\" fill=\"#f59e0b\"/>\n          <circle cx=\"300\" cy=\"222\" r=\"10\" fill=\"#1a1002\"/>\n        </svg>\n        <div class=\"pin-card\">\n          <div><b data-ws=\"name\">Team Iron Champs</b><span data-ws=\"address\">Visit us during opening hours</span></div>\n          <a class=\"btn btn-primary btn-sm\" id=\"dirBtn\" href=\"#contact\" target=\"_blank\" rel=\"noopener\" hidden>Get directions</a>\n        </div>\n      </div>\n    </div>\n  </div>\n</section>\n\n</main>\n\n<footer>\n  <div class=\"wrap\">\n    <div class=\"foot-cta\">\n      <span class=\"foot-cta-ic\"><svg><use href=\"#i-flame\"/></svg></span>\n      <div class=\"foot-cta-copy\">\n        <h3>Your first workout is free</h3>\n        <p>Train with Amit Singh, get a fitness assessment — no card required.</p>\n      </div>\n      <div class=\"foot-cta-btns\">\n        <a class=\"btn btn-primary btn-sm\" href=\"#book\"><svg><use href=\"#i-cal\"/></svg>Book Free Trial</a>\n        <a class=\"btn btn-ghost btn-sm\" id=\"footWa\" href=\"#contact\" target=\"_blank\" rel=\"noopener\" hidden><svg><use href=\"#i-chat\"/></svg>WhatsApp</a>\n      </div>\n    </div>\n    <div class=\"foot-grid\">\n      <div class=\"foot-brand\">\n        <a class=\"logo\" href=\"#home\"><span class=\"logo-mark\"><svg><use href=\"#i-dumbbell\"/></svg></span><span><b data-ws=\"name\">Team Iron Champs</b><small>Gym · Fitness · Strength</small></span></a>\n        <p class=\"about\">Strength, conditioning and coaching for every level — with QR check-in at the desk and a member app.</p>\n      </div>\n      <nav class=\"foot-links\" aria-label=\"Explore\"><h4>Explore</h4><ul>\n        <li><a href=\"#programs\">Programs</a></li>\n        <li data-default-only><a href=\"#trainers\">Coach</a></li>\n        <li><a href=\"#gallery\">Gallery</a></li>\n      </ul></nav>\n      <nav class=\"foot-links\" aria-label=\"Quick links\"><h4>Quick links</h4><ul>\n        <li><a href=\"#book\">Book Free Trial</a></li>\n        <li><a class=\"member-login-link\" href=\"/member/login\">Member Login</a></li>\n        <li><a href=\"#contact\">Contact &amp; directions</a></li>\n      </ul></nav>\n      <div class=\"foot-contact\"><h4>Reach us</h4>\n        <a class=\"foot-row\" id=\"footPhone\" href=\"#contact\" hidden><svg><use href=\"#i-phone\"/></svg><span data-ws=\"phone\"></span></a>\n        <a class=\"foot-row\" id=\"footMail\" href=\"#contact\" hidden><svg><use href=\"#i-mail\"/></svg><span data-ws=\"email\"></span></a>\n        <a class=\"foot-row\" id=\"footAddress\" href=\"#contact\"><svg><use href=\"#i-pin\"/></svg><span data-ws=\"address\">Visit us during opening hours</span></a>\n        <span class=\"foot-row\" data-default-only><svg><use href=\"#i-clock\"/></svg><span>Mon–Sat · 5:30 AM – 10 PM<br>Sunday · 7 AM – 12 PM</span></span>\n      </div>\n    </div>\n    <div class=\"foot-bottom\">\n      <span>© <span id=\"year\"></span> <span data-ws=\"name\">Team Iron Champs</span>. All rights reserved.</span>\n      <span class=\"powered\">Train strong. Stay consistent.</span>\n      <a class=\"foot-top\" href=\"#home\">Back to top <span aria-hidden=\"true\">↑</span></a>\n    </div>\n  </div>\n</footer>\n\n<!-- Chatbot quick-actions ball -->\n<div class=\"chat-panel\" id=\"chatPanel\" role=\"dialog\" aria-label=\"Quick actions\">\n  <div class=\"chat-head\">\n    <span class=\"chat-avatar\"><svg><use href=\"#i-chat\"/></svg></span>\n    <div><h3>Quick actions</h3><p>Tap an option — we usually reply within working hours.</p></div>\n    <button class=\"x\" id=\"chatClose\" type=\"button\" aria-label=\"Close quick actions\"><svg><use href=\"#i-x\"/></svg></button>\n  </div>\n  <div class=\"chat-actions\">\n    <a class=\"chat-action primary\" href=\"#book\" data-chat-close><span class=\"ic\"><svg><use href=\"#i-cal\"/></svg></span><b>Book Free Trial</b><span>Reserve your visit</span></a>\n    <a class=\"chat-action\" href=\"#book\" id=\"chatEnquiry\" data-chat-close><span class=\"ic\"><svg><use href=\"#i-mail\"/></svg></span><b>Fill Enquiry Form</b><span>Tell us your goal</span></a>\n    <a class=\"chat-action green\" id=\"chatWa\" href=\"#contact\" target=\"_blank\" rel=\"noopener\" data-chat-close hidden><span class=\"ic\"><svg><use href=\"#i-chat\"/></svg></span><b>WhatsApp Us</b><span>Fastest reply</span></a>\n    <a class=\"chat-action\" id=\"chatCall\" href=\"#contact\" data-chat-close hidden><span class=\"ic\"><svg><use href=\"#i-phone\"/></svg></span><b>Call Us</b><span>Talk to front desk</span></a>\n    <a class=\"chat-action\" href=\"#programs\" data-chat-close><span class=\"ic\"><svg><use href=\"#i-dumbbell\"/></svg></span><b>View Programs</b><span>Explore training</span></a>\n    <a class=\"chat-action green member-login-link\" href=\"/member/login\" data-chat-close><span class=\"ic\"><svg><use href=\"#i-user\"/></svg></span><b>Member Login</b><span>App &amp; attendance</span></a>\n  </div>\n</div>\n<button class=\"chat-fab\" id=\"chatFab\" type=\"button\" aria-label=\"Open quick actions\" aria-expanded=\"false\" aria-controls=\"chatPanel\">\n  <span class=\"fab-label\">Need help?</span><svg><use href=\"#i-chat\"/></svg>\n</button>\n\n<div class=\"lightbox\" id=\"lightbox\" role=\"dialog\" aria-modal=\"true\" aria-label=\"Photo viewer\"><div class=\"lb-spinner\" aria-hidden=\"true\"><i></i></div><button class=\"lb-nav lb-prev\" id=\"lbPrev\" type=\"button\" aria-label=\"Previous photo\"><svg aria-hidden=\"true\" style=\"transform:scaleX(-1)\"><use href=\"#i-arrow\"/></svg></button><button class=\"lb-nav lb-next\" id=\"lbNext\" type=\"button\" aria-label=\"Next photo\"><svg aria-hidden=\"true\"><use href=\"#i-arrow\"/></svg></button>\n  <button class=\"x\" id=\"lbClose\" type=\"button\" aria-label=\"Close photo\"><svg><use href=\"#i-x\"/></svg></button>\n  <figure><img id=\"lbImg\" alt=\"\"><figcaption id=\"lbCap\"></figcaption></figure>\n</div>\n<div class=\"toast\" id=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n\n";

const IMG = (id, w = 1200) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;
const IMGSET = (id) => [640, 960, 1280].map((w) => `${IMG(id, w)} ${w}w`).join(', ');
const PROGRAMS = [
  { name: 'Strength Training', chip: 'Most popular', img: 'photo-1517836357463-d25dfeac3438', alt: 'Stock photo of a member performing a heavy barbell deadlift', text: 'Barbell-first coaching for muscle, power and bone strength — progressive coaching for every level.' },
  { name: 'Weight Loss', chip: 'Fat loss', img: 'photo-1538805060514-97d9cc17730c', alt: 'Stock photo of a member running on a treadmill in a cardio zone', text: 'Training plus diet that fits Indian meals, weekly check-ins and habit tracking that sticks.' },
  { name: 'Cardio & Conditioning', chip: 'Endurance', img: 'photo-1518611012118-696072aa579a', alt: 'Stock photo of a group fitness class doing medicine-ball lunges together', text: 'Treadmills, cycles and conditioning circuits to build stamina and a stronger heart.' },
  { name: 'Personal Training', chip: '1-on-1', img: 'photo-1594381898411-846e7d193883', alt: 'Stock photo of a coach guiding a member one-on-one', text: 'Personal coaching with Amit Singh, custom programming and nutrition — the fastest route to your target.' },
  { name: 'Functional Training', chip: 'High intensity', img: 'photo-1571019613454-1cb2f99b2d8b', alt: 'Stock photo of athletes training in a functional training area', text: 'Rigs, ropes, boxes and sleds. Varied workouts that build all-round athleticism.' },
  { name: 'Mobility & Stretching', chip: 'Recovery', img: 'photo-1544367567-0f2fcb009e0b', alt: 'Stock photo of a member stretching on a mat during a mobility session', text: 'Flexibility, posture and joint health — the perfect counterbalance to heavy lifting.' },
];
const TRAINERS = [
  { n: 'Amit Singh', r: 'Head Coach', exp: 'Strength · Weight Loss · Personal Training', c: 'linear-gradient(135deg,#f97316,#b45309)', t: 'Your head coach — strength training, fat loss and personal coaching, with form correction and diet guidance in every batch.' },
];
const GALLERY = [
  { img: 'photo-1534438327276-14e5300c3a48', cap: 'Dumbbell zone', cls: 'wide', alt: 'Stock photo of a dumbbell rack in a strength zone' },
  { img: 'photo-1571902943202-507ec2618e8f', cap: 'Functional area', cls: '', alt: 'Stock photo of a functional training area with rigs' },
  { img: 'photo-1538805060514-97d9cc17730c', cap: 'Cardio deck', cls: '', alt: 'Stock photo of treadmills on a cardio deck' },
  { img: 'photo-1518611012118-696072aa579a', cap: 'Group batches', cls: '', alt: 'Stock photo of a group class training together' },
  { img: 'photo-1544367567-0f2fcb009e0b', cap: 'Mobility & stretching', cls: '', alt: 'Stock photo of a mobility and stretching session' },
  { img: 'photo-1517836357463-d25dfeac3438', cap: 'Deadlift platform', cls: 'wide', alt: 'Stock photo of a heavy deadlift on a platform' },
];

const DEFAULT_SLUG = 'team-iron-champs';
// Only used if the branding API itself is unreachable for the default
// workspace, so visitors can still reach the real gym. Branding API
// (tenant contactPhone) is the single source whenever it responds.
const FALLBACK_WORKSPACE = {
  name: 'Team Iron Champs',
  slug: DEFAULT_SLUG,
  branding: { contactPhone: '+91 92507 95411', address: '', logoUrl: '', primaryColor: '' },
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function titleFromSlug(slug) {
  if (!slug) return 'Team Iron Champs';
  return slug.split('-').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'Team Iron Champs';
}

// Accepts a bare 10-digit mobile, or the same with a 0 / 91 / +91 prefix.
// Returns { ten, e164, display } or null.
function normalizeIndianMobile(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return { ten: digits, e164: `91${digits}`, display: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` };
}

// Current date/time in Asia/Kolkata, regardless of the visitor's timezone.
function istNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return {
    weekday,
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
    year: get('year'),
  };
}

function slotMinutes(label) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(label || '').trim());
  if (!match) return null;
  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;
  return hour * 60 + Number(match[2]);
}

export default function Landing() {
  const { slug: routeSlugRaw } = useParams();
  const routeSlug = routeSlugRaw ? String(routeSlugRaw).trim().toLowerCase() : '';
  const slug = routeSlug || DEFAULT_SLUG;
  const ref = useRef(null);
  const [state, setState] = useState({ status: 'loading', workspace: null });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setState({ status: 'loading', workspace: null });
    fetch(`/api/attendance/public/info/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 404) return { status: 'notfound', workspace: null };
        if (!res.ok) throw new Error(`info ${res.status}`);
        const workspace = await res.json();
        return { status: 'ok', workspace };
      })
      .then((next) => { if (!cancelled) setState(next); })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        // API unreachable: for the default gym, still show the page with the
        // real contact number rather than a dead end. Any other workspace
        // gets an honest error instead of another gym's details.
        if (slug === DEFAULT_SLUG) setState({ status: 'ok', workspace: FALLBACK_WORKSPACE });
        else setState({ status: 'error', workspace: null });
      });
    return () => { cancelled = true; controller.abort(); };
  }, [slug]);

  const { status, workspace } = state;

  useEffect(() => {
    if (status !== 'ok' || !workspace) return undefined;
    const root = ref.current;
    if (!root) return undefined;
    const $ = (s) => root.querySelector(s);
    const $$ = (s) => Array.from(root.querySelectorAll(s));
    const cleanups = [];
    const on = (el, ev, fn, opts) => {
      if (el) { el.addEventListener(ev, fn, opts); cleanups.push(() => el.removeEventListener(ev, fn, opts)); }
    };

    const branding = workspace.branding || {};
    const gymName = String(workspace.name || '').trim() || titleFromSlug(slug);
    const phone = normalizeIndianMobile(branding.contactPhone);
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(branding.contactEmail || '').trim())
      ? String(branding.contactEmail).trim() : '';
    const address = String(branding.address || '').trim();

    const previousTitle = document.title;
    document.title = `${gymName} — Gym & Fitness`;
    cleanups.push(() => { document.title = previousTitle; });

    // API-fed strings go in via textContent / validated properties only.
    $$('[data-ws="name"]').forEach((el) => { el.textContent = gymName; });
    $$('.logo').forEach((el) => el.setAttribute('aria-label', `${gymName} home`));
    if (/^#[0-9a-f]{6}$/i.test(String(branding.primaryColor || ''))) {
      root.style.setProperty('--amber', branding.primaryColor);
    }
    const logoUrl = String(branding.logoUrl || '').trim();
    if (/^(https?:\/\/|\/)/.test(logoUrl)) {
      $$('.logo-mark').forEach((mark) => {
        const img = document.createElement('img');
        img.src = logoUrl;
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;object-fit:contain;padding:4px;box-sizing:border-box;border-radius:inherit;background:#fff';
        mark.replaceChildren(img);
      });
    }
    const year = $('#year'); if (year) year.textContent = istNow().year;

    const memberLoginHref = routeSlug ? `/w/${encodeURIComponent(routeSlug)}/member/login` : '/member/login';
    $$('.member-login-link').forEach((el) => el.setAttribute('href', memberLoginHref));

    const showLink = (el, href) => { if (el) { el.hidden = false; el.setAttribute('href', href); } };
    const hideLink = (el) => { if (el) { el.hidden = true; el.setAttribute('href', '#contact'); } };
    if (phone) {
      $$('[data-ws="phone"]').forEach((el) => { el.textContent = phone.display; });
      showLink($('#callCard'), `tel:+${phone.e164}`);
      showLink($('#footPhone'), `tel:+${phone.e164}`);
      showLink($('#chatCall'), `tel:+${phone.e164}`);
      const waHref = `https://wa.me/${phone.e164}`;
      showLink($('#waCard'), waHref);
      showLink($('#footWa'), waHref);
      showLink($('#chatWa'), waHref);
    } else {
      ['#callCard', '#footPhone', '#chatCall', '#waCard', '#footWa', '#chatWa']
        .forEach((s) => hideLink($(s)));
      const lede = $('#contactLede');
      if (lede) lede.textContent = 'Walk-ins are welcome during opening hours — or send the enquiry form above and we will get back to you.';
      const intro = $('#bookIntro');
      if (intro) intro.textContent = 'Fill this short enquiry form and tell us when you’d like to come. We’ll confirm on your mobile within working hours.';
    }
    if (email) {
      $$('[data-ws="email"]').forEach((el) => { el.textContent = email; });
      showLink($('#mailCard'), `mailto:${email}`);
      showLink($('#footMail'), `mailto:${email}`);
    } else {
      hideLink($('#mailCard')); hideLink($('#footMail'));
    }
    if (address) {
      $$('[data-ws="address"]').forEach((el) => { el.textContent = address; });
      showLink($('#dirBtn'),
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${gymName} ${address}`)}`);
    } else {
      hideLink($('#dirBtn'));
      // M4: no address in branding -> hide the illustrative map entirely
      // rather than showing a fake pin that looks like a real location.
      const mapEl = $('#contactMap');
      if (mapEl) mapEl.hidden = true;
      $('.contact-grid')?.classList.add('no-map');
    }

    // Template leak: coach name, batch timings and opening hours in the
    // static markup belong to the default gym only. Branding has no
    // coach/timings fields, so other workspaces get generic copy and the
    // default-only blocks (data-default-only) are hidden via CSS.
    const isDefaultWorkspace = slug === DEFAULT_SLUG;
    const coachPhrases = [
      ['head coach Amit Singh', 'your head coach'],
      ['coach Amit Singh', 'your coach'],
      ['Amit Singh', 'your coach'],
      ['with Amit', 'with your coach'],
      ['Amit', 'your coach'],
    ];
    const genericize = (text) => (isDefaultWorkspace ? text
      : coachPhrases.reduce((value, [from, to]) => value.split(from).join(to), String(text)));
    if (!isDefaultWorkspace) {
      root.classList.add('lp-generic');
      const phrases = coachPhrases;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);
      textNodes.forEach((node) => {
        let value = node.nodeValue;
        phrases.forEach(([from, to]) => { value = value.split(from).join(to); });
        if (value !== node.nodeValue) node.nodeValue = value;
      });
      const pill = $('#openPill');
      if (pill) pill.textContent = `Welcome to ${gymName}`;
      $('#openPillWrap')?.classList.remove('is-closed');
    }

    let toastTimer;
    const toast = (msg) => {
      const t = $('#toast'); if (!t) return;
      t.textContent = msg; t.classList.add('show');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
    };
    cleanups.push(() => clearTimeout(toastTimer));

    // ---- Mobile menu ----
    const burger = $('#burger'); const mobileMenu = $('#mobileMenu');
    const setMenu = (open, returnFocus = false) => {
      mobileMenu?.classList.toggle('open', open);
      mobileMenu?.setAttribute('aria-hidden', open ? 'false' : 'true');
      burger?.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      const use = burger?.querySelector('use');
      if (use) use.setAttribute('href', open ? '#i-x' : '#i-menu');
      document.documentElement.classList.toggle('lp-menu-open', open);
      document.body.style.overflow = open ? 'hidden' : '';
      if (open) mobileMenu?.querySelector('a[href]')?.focus();
      else if (returnFocus) burger?.focus();
    };
    const menuOpen = () => Boolean(mobileMenu?.classList.contains('open'));
    cleanups.push(() => {
      document.documentElement.classList.remove('lp-menu-open');
      document.body.style.overflow = '';
    });
    on(burger, 'click', () => setMenu(!menuOpen()));
    $$('#mobileMenu a').forEach((a) => on(a, 'click', () => setMenu(false)));
    const desktopQuery = window.matchMedia('(min-width: 1025px)');
    const onBreakpoint = (e) => { if (e.matches && menuOpen()) setMenu(false); };
    if (desktopQuery.addEventListener) {
      desktopQuery.addEventListener('change', onBreakpoint);
      cleanups.push(() => desktopQuery.removeEventListener('change', onBreakpoint));
    }
    on(window, 'resize', () => { if (window.innerWidth >= 1025 && menuOpen()) setMenu(false); });

    // ---- Open / closed (IST, re-checked every minute) ----
    const updateOpenStatus = () => {
      const now = istNow();
      const sunday = now.weekday === 0;
      const saturday = now.weekday === 6;
      const openAt = sunday ? 7 * 60 : 5 * 60 + 30;
      const closeAt = sunday ? 12 * 60 : 22 * 60;
      const openLabel = sunday ? '7:00 AM' : '5:30 AM';
      const closeLabel = sunday ? '12:00 PM' : '10:00 PM';
      const isOpen = now.minutes >= openAt && now.minutes < closeAt;
      let text;
      if (isOpen) text = `Open now · closes ${closeLabel}`;
      else if (now.minutes < openAt) text = `Closed now · opens today ${openLabel}`;
      else if (saturday) text = 'Closed now · opens tomorrow (Sunday) 7:00 AM';
      else if (sunday) text = 'Closed now · opens Monday 5:30 AM';
      else text = 'Closed now · opens tomorrow 5:30 AM';
      const pill = $('#openPill'); if (pill) pill.textContent = text;
      $('#openPillWrap')?.classList.toggle('is-closed', !isOpen);
      const statusEl = $('#openStatus');
      if (statusEl) {
        statusEl.textContent = isOpen ? `● Open now · closes ${closeLabel}` : `● ${text.replace('Closed now · ', 'Closed · ')}`;
        statusEl.classList.toggle('is-closed', !isOpen);
      }
      const timings = $('#todayTimings');
      if (timings) {
        timings.textContent = sunday
          ? 'Today (Sunday) · 7:00 AM – 12:00 PM'
          : 'Today · 5:30 AM – 10:00 PM';
      }
    };
    if (isDefaultWorkspace) {
      updateOpenStatus();
      const statusTimer = setInterval(updateOpenStatus, 60 * 1000);
      cleanups.push(() => clearInterval(statusTimer));
    }

    // ---- Programs + goal dropdown ----
    const pg = $('#programGrid');
    if (pg) {
      pg.innerHTML = PROGRAMS.map((p) => `<article class="prog reveal"><img src="${IMG(p.img)}" srcset="${IMGSET(p.img)}" sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 33vw" alt="${escapeHtml(p.alt)}" loading="lazy" decoding="async"><div class="prog-body"><span class="chip">${escapeHtml(p.chip)}</span><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(genericize(p.text))}</p><button type="button" data-program="${escapeHtml(p.name)}">Book Free Trial →</button></div></article>`).join('');
    }
    const goalSel = $('#fGoal');
    if (goalSel && goalSel.options.length <= 1) {
      PROGRAMS.forEach((p) => {
        const o = document.createElement('option');
        o.value = p.name; o.textContent = p.name; goalSel.appendChild(o);
      });
      const extra = document.createElement('option');
      extra.value = 'General fitness / not sure';
      extra.textContent = 'General fitness / not sure';
      goalSel.appendChild(extra);
    }
    on(root, 'click', (e) => {
      const b = e.target.closest?.('[data-program]');
      if (!b || !goalSel) return;
      const program = b.getAttribute('data-program');
      goalSel.value = program;
      if (goalSel.value === program) {
        goalSel.closest('.field')?.classList.remove('invalid');
        goalSel.removeAttribute('aria-invalid');
        $('#book')?.scrollIntoView({ behavior: 'smooth' });
        toast(`${program} selected — pick your slot below.`);
      } else {
        toast('Could not select that program — please choose one in the form.');
        $('#book')?.scrollIntoView({ behavior: 'smooth' });
      }
    });

    const tg = $('#trainerGrid');
    if (tg) {
      tg.innerHTML = TRAINERS.map((t) => `<article class="trainer reveal"><div class="avatar" style="background:${escapeHtml(t.c)}" aria-hidden="true">${escapeHtml(t.n.split(' ').map((w) => w[0]).join(''))}</div><h3>${escapeHtml(t.n)}</h3><div class="role">${escapeHtml(t.r)}</div><p>${escapeHtml(t.t)}</p><span class="exp">${escapeHtml(t.exp)}</span></article>`).join('');
    }

    // ---- Gallery + lightbox (Esc, focus return) ----
    const gg = $('#galleryGrid');
    if (gg) {
      gg.innerHTML = GALLERY.map((g, i) => `<button type="button" class="g-item reveal ${escapeHtml(g.cls)}" data-g="${i}" aria-label="View photo: ${escapeHtml(g.cap)}"><img src="${IMG(g.img)}" srcset="${IMGSET(g.img)}" sizes="(max-width:640px) 50vw, 25vw" alt="${escapeHtml(g.alt)}" loading="lazy" decoding="async"><span>${escapeHtml(g.cap)}</span></button>`).join('');
    }
    const lightbox = $('#lightbox');
    let lightboxTrigger = null;
    let lightboxIndex = 0;
    const showLightboxPhoto = (index) => {
      lightboxIndex = ((index % GALLERY.length) + GALLERY.length) % GALLERY.length;
      const g = GALLERY[lightboxIndex];
      const img = $('#lbImg');
      if (img) {
        lightbox.classList.add('loading');
        img.onload = () => lightbox.classList.remove('loading');
        img.onerror = () => lightbox.classList.remove('loading');
        img.src = IMG(g.img, 1600); img.alt = g.alt;
        if (img.complete && img.naturalWidth) lightbox.classList.remove('loading');
      }
      const cap = $('#lbCap');
      if (cap) cap.textContent = `${g.cap} (stock photo) · ${lightboxIndex + 1} of ${GALLERY.length}`;
    };
    const closeLightbox = (returnFocus = true) => {
      if (!lightbox?.classList.contains('open')) return;
      lightbox.classList.remove('open', 'loading');
      document.body.style.overflow = '';
      if (returnFocus) lightboxTrigger?.focus();
      lightboxTrigger = null;
    };
    cleanups.push(() => { document.body.style.overflow = ''; });
    on(root, 'click', (e) => {
      const b = e.target.closest?.('[data-g]');
      if (!b || !lightbox) return;
      const index = Number(b.getAttribute('data-g'));
      if (!GALLERY[index]) return;
      lightboxTrigger = b;
      lightbox.classList.add('open');
      document.body.style.overflow = 'hidden';
      showLightboxPhoto(index);
      $('#lbClose')?.focus();
    });
    on($('#lbClose'), 'click', () => closeLightbox(true));
    on($('#lbPrev'), 'click', () => showLightboxPhoto(lightboxIndex - 1));
    on($('#lbNext'), 'click', () => showLightboxPhoto(lightboxIndex + 1));
    on(lightbox, 'click', (e) => { if (e.target === lightbox) closeLightbox(true); });

    // ---- Chat quick-actions ball ----
    const chatFab = $('#chatFab'); const chatPanel = $('#chatPanel');
    const chatOpen = () => Boolean(chatPanel?.classList.contains('open'));
    const setChat = (open, returnFocus = false) => {
      chatPanel?.classList.toggle('open', open);
      chatFab?.setAttribute('aria-expanded', open ? 'true' : 'false');
      chatFab?.setAttribute('aria-label', open ? 'Close quick actions' : 'Open quick actions');
      if (open) $('#chatClose')?.focus();
      else if (returnFocus) chatFab?.focus();
    };
    on(chatFab, 'click', (e) => { e.stopPropagation(); setChat(!chatOpen(), chatOpen()); });
    on($('#chatClose'), 'click', () => setChat(false, true));
    $$('.chat-action').forEach((a) => on(a, 'click', () => setChat(false)));
    on($('#chatEnquiry'), 'click', () => {
      setTimeout(() => $('#fName')?.focus({ preventScroll: true }), 650);
    });
    on(document, 'click', (e) => {
      if (chatOpen() && !chatPanel.contains(e.target) && !chatFab.contains(e.target)) setChat(false);
    });

    // Esc closes the topmost layer; Tab stays inside an open dialog/menu.
    on(document, 'keydown', (e) => {
      if (lightbox?.classList.contains('open') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        showLightboxPhoto(lightboxIndex + (e.key === 'ArrowRight' ? 1 : -1));
        return;
      }
      if (e.key === 'Escape') {
        if (lightbox?.classList.contains('open')) closeLightbox(true);
        else if (chatOpen()) setChat(false, true);
        else if (menuOpen()) setMenu(false, true);
        return;
      }
      if (e.key !== 'Tab') return;
      const container = lightbox?.classList.contains('open') ? lightbox
        : chatOpen() ? chatPanel
          : menuOpen() ? mobileMenu : null;
      if (!container) return;
      let focusables = Array.from(container.querySelectorAll(
        'a[href]:not([hidden]), button:not([disabled])',
      )).filter((el) => el.offsetParent !== null || el === document.activeElement);
      // The burger toggles the menu, so it belongs in the menu's tab cycle.
      if (container === mobileMenu && burger) focusables = [burger, ...focusables];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    // ---- Nav active state on scroll + click ----
    const navLinks = $$('nav.main a[href^="#"]');
    const setActiveNav = (id) => navLinks.forEach((a) => {
      const active = a.getAttribute('href') === `#${id}`;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    navLinks.forEach((a) => on(a, 'click', () => setActiveNav(a.getAttribute('href').slice(1))));
    let navObserver = null;
    if ('IntersectionObserver' in window) {
      navObserver = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) setActiveNav(en.target.id); });
      }, { rootMargin: '-35% 0px -55% 0px' });
      ['home', 'programs', 'trainers', 'gallery', 'contact'].forEach((id) => {
        const section = document.getElementById(id);
        if (section && root.contains(section)) navObserver.observe(section);
      });
      cleanups.push(() => navObserver.disconnect());
    }

    // ---- Enquiry form ----
    const form = $('#bookForm');
    const dateInput = $('#fDate');
    const timeSel = $('#fTime');
    const refreshDateMin = () => { if (dateInput) dateInput.min = istNow().date; };
    refreshDateMin();
    const dateWeekday = (value) => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
      if (!match) return null;
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
    };
    const refreshTimeSlots = () => {
      if (!timeSel) return;
      const sunday = isDefaultWorkspace && dateWeekday(dateInput?.value) === 0;
      Array.from(timeSel.options).forEach((option) => {
        if (!option.value) return;
        const minutes = slotMinutes(option.value);
        option.disabled = Boolean(sunday && minutes !== null && minutes >= 12 * 60);
      });
      if (timeSel.selectedOptions[0]?.disabled) timeSel.value = '';
    };
    refreshTimeSlots();
    on(dateInput, 'change', refreshTimeSlots);
    ['#fName', '#fMobile', '#fGoal', '#fDate', '#fTime'].forEach((s) => {
      const input = $(s);
      on(input, 'input', () => {
        input.closest('.field')?.classList.remove('invalid');
        input.removeAttribute('aria-invalid');
      });
      on(input, 'change', () => {
        input.closest('.field')?.classList.remove('invalid');
        input.removeAttribute('aria-invalid');
      });
    });

    let submitting = false;
    on(form, 'submit', async (e) => {
      e.preventDefault();
      if (submitting) return;
      refreshDateMin();
      refreshTimeSlots();
      const name = $('#fName'); const mobile = $('#fMobile');
      const goal = $('#fGoal'); const date = $('#fDate'); const time = $('#fTime');
      const message = $('#fMsg');
      const now = istNow();
      const mobileNorm = normalizeIndianMobile(mobile.value);
      const nameValue = name.value.trim();
      const letterCount = (nameValue.match(/[A-Za-zÀ-ÖØ-öø-ÿऀ-ॿ]/g) || []).length;

      const checks = [];
      const mark = (input, ok, errorText) => {
        input.closest('.field')?.classList.toggle('invalid', !ok);
        if (ok) input.removeAttribute('aria-invalid');
        else {
          input.setAttribute('aria-invalid', 'true');
          const err = document.getElementById(`err-${input.id}`);
          if (err && errorText) err.textContent = errorText;
        }
        checks.push({ input, ok });
        return ok;
      };
      mark(name, nameValue.length >= 2 && letterCount >= 2,
        'Please enter your name (at least two letters).');
      mark(mobile, Boolean(mobileNorm), 'Enter a valid 10-digit mobile number.');
      mark(goal, Boolean(goal.value), 'Please choose a program.');
      mark(date, Boolean(date.value) && date.value >= now.date,
        'Pick a date from today onwards.');
      let timeOk = Boolean(time.value);
      let timeError = 'Please choose a time.';
      if (timeOk && isDefaultWorkspace && dateWeekday(date.value) === 0 && slotMinutes(time.value) >= 12 * 60) {
        timeOk = false;
        timeError = 'Sunday trials are morning only (before 12:00 PM).';
      } else if (timeOk && date.value === now.date && slotMinutes(time.value) <= now.minutes) {
        timeOk = false;
        timeError = 'That time has already passed today — pick a later slot.';
      }
      mark(time, timeOk, timeError);

      const firstInvalid = checks.find((check) => !check.ok);
      if (firstInvalid) {
        // Inline field errors only — no duplicate toast.
        firstInvalid.input.focus();
        firstInvalid.input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      const submitBtn = $('#bookSubmit');
      const submitText = $('#bookSubmitText');
      const okBox = $('#formOk');
      const niceDate = new Date(`${date.value}T00:00:00Z`).toLocaleDateString('en-IN', {
        timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
      });
      const payload = {
        name: nameValue,
        mobile: mobileNorm.ten,
        goal: goal.value,
        date: date.value,
        time: time.value,
        message: message?.value.trim() || '',
      };

      submitting = true;
      if (okBox) { okBox.classList.remove('show', 'is-error'); okBox.replaceChildren(); }
      if (submitBtn) submitBtn.disabled = true;
      if (submitText) submitText.textContent = 'Sending…';
      try {
        const res = await fetch(`/api/public/enquiry/${encodeURIComponent(slug)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`enquiry ${res.status}`);

        if (okBox) {
          okBox.classList.remove('is-error');
          okBox.replaceChildren();
          const heading = document.createElement('b');
          heading.textContent = `✓ Enquiry received, ${nameValue.split(' ')[0]}!`;
          const body = document.createElement('p');
          okBox.append(heading, body);
          if (phone) {
            const lines = [
              `Hi ${gymName}, I want to book a free trial.`,
              `Name: ${payload.name}`,
              `Mobile: ${payload.mobile}`,
              `Goal: ${payload.goal}`,
              `Preferred: ${niceDate} at ${payload.time}`,
            ];
            if (payload.message) lines.push(`Message: ${payload.message}`);
            const waUrl = `https://wa.me/${phone.e164}?text=${encodeURIComponent(lines.join('\n'))}`;
            const popup = window.open(waUrl, '_blank', 'noopener');
            if (popup && !popup.closed) {
              body.textContent = `Your ${payload.goal} trial request for ${niceDate} at ${payload.time} is saved. We also opened WhatsApp — just press send there, and we will confirm on +91 ${payload.mobile}.`;
            } else {
              body.textContent = `Your ${payload.goal} trial request for ${niceDate} at ${payload.time} is saved and we will confirm on +91 ${payload.mobile}. Your browser blocked the WhatsApp window — you can also message us directly: `;
              const link = document.createElement('a');
              link.href = waUrl;
              link.target = '_blank';
              link.rel = 'noopener';
              link.textContent = 'Open WhatsApp';
              link.className = 'form-ok-link';
              body.appendChild(link);
            }
          } else {
            body.textContent = `Your ${payload.goal} trial request for ${niceDate} at ${payload.time} is saved. We will confirm on +91 ${payload.mobile} within working hours.`;
          }
          okBox.classList.add('show');
          okBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          okBox.focus({ preventScroll: true });
        }
        form.reset();
        refreshDateMin();
        refreshTimeSlots();
      } catch (err) {
        if (okBox) {
          okBox.classList.add('is-error', 'show');
          okBox.replaceChildren();
          const heading = document.createElement('b');
          heading.textContent = 'We could not save your enquiry.';
          const body = document.createElement('p');
          body.textContent = 'Please check your connection and try again — your details are still filled in above.';
          if (phone) {
            body.append(' Or message us directly: ');
            const link = document.createElement('a');
            link.href = `https://wa.me/${phone.e164}`;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = `WhatsApp ${phone.display}`;
            link.className = 'form-ok-link';
            body.appendChild(link);
          }
          okBox.append(heading, body);
          okBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          okBox.focus({ preventScroll: true });
        }
      } finally {
        submitting = false;
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = 'Book Free Trial';
      }
    });

    // ---- Reveal on scroll ----
    const revealEls = $$('.reveal');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !('IntersectionObserver' in window)) {
      revealEls.forEach((el) => el.classList.add('in'));
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
        });
      }, { threshold: 0.01, rootMargin: '0px 0px 10% 0px' });
      revealEls.forEach((el) => io.observe(el));
      cleanups.push(() => io.disconnect());
      // Fallback: anything already in/near the viewport must never stay
      // invisible if the observer misses it (tall sections, restored scroll).
      const revealFallback = () => revealEls.forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight * 1.1) el.classList.add('in');
      });
      const fallbackTimer = setTimeout(revealFallback, 1500);
      on(window, 'scroll', revealFallback, { passive: true });
      cleanups.push(() => clearTimeout(fallbackTimer));
    }

    return () => cleanups.forEach((fn) => fn());
  }, [status, workspace, slug, routeSlug]);

  if (status === 'loading') {
    return (
      <div className="lp lp-state" role="status">
        <p>Loading…</p>
      </div>
    );
  }
  if (status === 'notfound') {
    return (
      <div className="lp lp-state">
        <h1>Workspace not found</h1>
        <p>This gym page does not exist. Please check the link you were given.</p>
        <p><a className="btn btn-primary" href="/">Go to homepage</a></p>
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="lp lp-state">
        <h1>Something went wrong</h1>
        <p>We could not load this gym page right now. Please try again in a moment.</p>
        <p>
          <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>
            Try again
          </button>
        </p>
      </div>
    );
  }
  return <div className="lp" ref={ref} dangerouslySetInnerHTML={{ __html: BODY_HTML }} />;
}
