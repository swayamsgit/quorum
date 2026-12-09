<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Quorum — an autonomous research desk</title>
<meta name="description" content="Quorum is a multi-agent research desk for the promptwaves Time Machine Market. It reads filings, debates, cites every claim, rejects manipulation and builds a risk-managed paper portfolio." />
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="assets/styles.css" />
</head>
<body>
<div id="boot" class="boot">
  <div class="boot-inner">
    <div class="boot-mark">Q</div>
    <div class="boot-title">QUORUM</div>
    <div class="boot-sub">autonomous research desk</div>
    <ol class="boot-steps" id="bootSteps">
      <li data-s="0">verifying the feed</li>
      <li data-s="1">parsing filings and calls</li>
      <li data-s="2">fitting the forecast model</li>
      <li data-s="3">convening the desk</li>
      <li data-s="4">sizing the paper book</li>
    </ol>
  </div>
</div>

<header class="top">
  <div class="brand">
    <span class="mark">Q</span>
    <span class="word">QUORUM</span>
  </div>
  <div class="top-meta" id="topMeta"></div>
  <div class="top-right">
    <span class="pill paper">PAPER · EDUCATION ONLY</span>
  </div>
</header>

<nav class="tabs" id="tabs">
  <button data-tab="desk" class="on">Desk</button>
  <button data-tab="book">Paper book</button>
  <button data-tab="cal">Calibration</button>
  <button data-tab="feed">Feed</button>
  <button data-tab="method">Method</button>
</nav>

<main id="main">
  <section class="view on" id="view-desk">
    <aside class="rail">
      <div class="rail-head">
        <input id="q" placeholder="filter by code or sector" autocomplete="off" />
        <div class="rail-sort" id="railSort">
          <button class="on" data-sort="prob">conviction</button>
          <button data-sort="mom">momentum</button>
          <button data-sort="code">code</button>
        </div>
      </div>
      <div class="rail-list" id="railList"></div>
      <div class="rail-foot" id="railFoot"></div>
    </aside>
    <div class="dossier" id="dossier"></div>
  </section>

  <section class="view" id="view-book"></section>
  <section class="view" id="view-cal"></section>
  <section class="view" id="view-feed"></section>
  <section class="view" id="view-method"></section>
</main>

<div class="cite-panel" id="citePanel" hidden>
  <div class="cite-card" id="citeCard"></div>
</div>

<footer class="foot">
  <span>Quorum · jsmyn.labs promptwaves · research and education only, not investment advice · every position is paper</span>
  <span id="footStats"></span>
</footer>

<script type="module" src="assets/app.js"></script>
</body>
</html>
