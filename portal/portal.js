/* AMP Three-Legged Stool Portal Frontend */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const BETA_STATIC = true; // GitHub Pages beta sandbox: no API, no email, no SMS
  const BASE = new URL(".", (document.currentScript && document.currentScript.src) || location.href).href;
  const PAGE_ROLE = /\/candidate\/?$|\/candidate\/index\.html$/.test(location.pathname) ? "candidate"
    : /\/client\/?$|\/client\/index\.html$/.test(location.pathname) ? "client" : "";
  const DEMO_ACCOUNTS = {
    "demo.candidate@adaptivemedicalpartners.com": "candidate",
    "demo.client@adaptivemedicalpartners.com": "client",
  };
  const DEMO_CODE = "246810";
  const SESSION_KEY = "amp_portal_beta_demo_role";

  const state = {
    channel: "email",
    destination: "",
    demoMode: false,
    data: null,
    activeSearchIdx: 0,
    deferredPrompt: null,
  };

  // Register installable PWA service worker
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => { if (new URL(r.scope).pathname.indexOf("/portal/") === 0) r.unregister(); })).catch(() => {});
  }
  if (false) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredPrompt = e;
    const btn = $("btn-install-pwa");
    if (btn) btn.classList.remove("hidden");
  });
  const installBtn = $("btn-install-pwa");
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      installBtn.classList.add("hidden");
    });
  }

  // Only show local preview bar on localhost or ?demo=1
  const isLocalPreview = ["localhost", "127.0.0.1"].includes(location.hostname) ||
    new URLSearchParams(location.search).get("demo") === "1";
  if (!isLocalPreview && $("demo-bar")) {
    $("demo-bar").classList.add("hidden");
  }

  function showStatus(msg, kind) {
    const el = $("auth-status");
    if (!el) return;
    el.textContent = msg;
    el.className = "status-msg " + (kind === "err" ? "err" : "ok");
  }

  function showView(name) {
    ["view-auth", "view-client", "view-candidate", "view-recruiter"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.toggle("hidden", id !== "view-" + name);
    });
    const badge = $("role-badge");
    const logoutBtn = $("btn-logout");
    if (name === "auth") {
      badge.classList.add("hidden");
      logoutBtn.classList.add("hidden");
      $("header-sub").textContent = "Client · Candidate · Recruiter Hub";
    } else {
      badge.classList.remove("hidden");
      logoutBtn.classList.remove("hidden");
      badge.textContent = name === "client" ? "Client Portal" : name === "candidate" ? "Candidate Portal" : "Recruiter Hub";
    }
  }

  function renderMilestones(ms) {
    if (!ms || !Array.isArray(ms.steps)) return "";
    return '<div class="milestones" aria-label="Shared Recruiting Milestone Track">' +
      ms.steps.map((s) =>
        '<div class="ms-step ' + esc(s.state) + '">' +
          '<span class="ms-num">' + esc(s.step) + '</span>' +
          '<div>' + esc(s.label) + '</div>' +
        '</div>'
      ).join("") +
    '</div>';
  }

  // ---------------- CLIENT PORTAL (Hendrick Health visual layout) ----------------
  function renderClient(data) {
    state.data = data;
    showView("client");
    $("header-sub").textContent = (data.user.company_name || "Client") + " · Guided by " + (data.user.owner_name || data.user.owner_email || "AMP Recruiter");

    const live = data.live_portal || {};
    const searches = Array.isArray(live.searches) ? live.searches : [];
    const totals = live.totals || {};
    const cur = searches[state.activeSearchIdx] || searches[0] || null;
    const pool = cur ? (cur.pool || 0) : (totals.pool || 0);
    const reached = cur ? (cur.reached || 0) : (totals.reached || 0);
    const responded = cur ? (cur.responded || 0) : (totals.responded || 0);
    const softPres = cur ? (cur.soft_presentations || 0) : (totals.soft_presentations || 0);
    const presented = (data.linked_candidates || []).filter((c) => !cur || !cur.id || c.job_id === cur.id).length;

    const pct = (n) => pool > 0 ? Math.min(100, Math.round((n / pool) * 100)) : 0;
    const hurdles = (cur && Array.isArray(cur.hurdles) ? cur.hurdles : []);
    const linked = (data.linked_candidates || []).filter((c) => !cur || !cur.id || c.job_id === cur.id);
    const msgs = (data.messages || []).filter((m) => !cur || !cur.id || m.job_id === cur.id);

    const tabsHtml = searches.length > 1
      ? '<div class="tabs">' + searches.map((s, i) =>
          '<button type="button" class="' + (i === state.activeSearchIdx ? "on" : "") + '" data-search-idx="' + i + '">' +
            esc(s.search_no || s.specialty || ("Search " + (i + 1))) + " — " + esc(s.title || "") +
          '</button>'
        ).join("") + '</div>'
      : "";

    $("view-client").innerHTML =
      tabsHtml +
      '<div class="kpis">' +
        '<div class="kpi"><b>' + esc(pool.toLocaleString()) + '</b><span>Target Pool</span></div>' +
        '<div class="kpi"><b>' + esc(reached.toLocaleString()) + '</b><span>Reached (Anonymized)</span></div>' +
        '<div class="kpi"><b>' + esc(responded.toLocaleString()) + '</b><span>Responded</span></div>' +
        '<div class="kpi"><b>' + esc(softPres.toLocaleString()) + '</b><span>Soft Presentations</span></div>' +
        '<div class="kpi"><b>' + esc(presented.toLocaleString()) + '</b><span>Formally Presented</span></div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>Anonymized Search Proof Funnel (Zero Pre-Presentation Candidate PII)</h2>' +
        '<div class="funnel">' +
          '<div class="st" style="--k:var(--c1)"><div class="t">Target Market Pool</div><div class="n">' + esc(pool) + '</div><div class="bar"><i style="width:100%"></i></div></div>' +
          '<div class="st" style="--k:var(--c2)"><div class="t">Multi-Channel Outreach</div><div class="n">' + esc(reached) + '</div><div class="bar"><i style="width:' + pct(reached) + '%"></i></div></div>' +
          '<div class="st" style="--k:var(--c3)"><div class="t">Engaged Responders</div><div class="n">' + esc(responded) + '</div><div class="bar"><i style="width:' + pct(responded) + '%"></i></div></div>' +
          '<div class="st" style="--k:var(--c4)"><div class="t">Soft Presentations Sent</div><div class="n">' + esc(softPres) + '</div><div class="bar"><i style="width:' + pct(softPres) + '%"></i></div></div>' +
          '<div class="st" style="--k:var(--ok)"><div class="t">Formally Presented</div><div class="n">' + esc(presented) + '</div><div class="bar"><i style="width:' + pct(presented) + '%"></i></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>Linked Candidate Milestone Track (Post-Presentation)</h2>' +
        (linked.length === 0
          ? '<p class="sub">No candidates formally presented on this search yet. Pre-presentation outreach stays anonymized until your AMP recruiter formally presents a vetted candidate.</p>'
          : linked.map((c) =>
              '<div style="border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:12px;background:#081322">' +
                '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
                  '<strong>' + esc(c.candidate_display_name) + '</strong>' +
                  '<span class="pill teal">' + esc(c.stage) + '</span>' +
                  '<span class="sub">' + esc(c.specialty || "") + (c.board_cert ? " · " + esc(c.board_cert) : "") + '</span>' +
                '</div>' +
                renderMilestones(c.milestones) +
                '<div class="grid-2" style="margin-top:8px">' +
                  '<div class="sub"><strong>Client Pre-IV Packet:</strong> ' + esc(c.client_pre_iv_packet ? (c.client_pre_iv_packet.summary || "Ready for review") : "Prepared by your AMP recruiter prior to interview") + '</div>' +
                  '<div class="sub"><strong>Shared Schedule:</strong> ' + esc(c.interview_at ? new Date(c.interview_at).toLocaleString() : "Coordinating with recruiter") + '</div>' +
                '</div>' +
              '</div>'
            ).join("")
        ) +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card">' +
          '<h2>Market Hurdles &amp; Feedback</h2>' +
          (hurdles.length === 0
            ? '<p class="sub">Live anonymized market feedback and recruiting hurdles will appear here as candidates respond.</p>'
            : '<ul>' + hurdles.map((h) => '<li>' + esc(typeof h === "string" ? h : (h.label + " (" + h.count + ")")) + '</li>').join("") + '</ul>'
          ) +
        '</div>' +
        '<div class="card">' +
          '<h2>Message Your AMP Recruiter (Client Thread)</h2>' +
          '<p class="sub" style="margin-top:0">All communication flows through your AMP recruiter at the hub. Candidates cannot see this thread.</p>' +
          '<div class="msg-list">' +
            (msgs.length === 0 ? '<div class="sub">No messages yet.</div>' : msgs.map((m) =>
              '<div class="msg ' + (m.sender_role === "client" ? "mine" : "") + '">' +
                '<div class="msg-meta"><strong>' + esc(m.sender_name || m.sender_role) + '</strong><span>' + esc(m.created_at ? new Date(m.created_at).toLocaleString() : "") + '</span></div>' +
                '<div>' + esc(m.body) + '</div>' +
              '</div>'
            ).join("")) +
          '</div>' +
          '<form id="form-client-msg" data-job-id="' + esc(cur ? cur.id : "") + '">' +
            '<textarea class="field" id="client-msg-body" rows="2" placeholder="Send feedback or interview availability to your AMP recruiter..." required></textarea>' +
            '<button type="submit" class="btn primary sm">Send to Recruiter</button>' +
          '</form>' +
        '</div>' +
      '</div>';

    $("view-client").querySelectorAll("[data-search-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeSearchIdx = Number(btn.getAttribute("data-search-idx")) || 0;
        renderClient(data);
      });
    });

    const msgForm = $("form-client-msg");
    if (msgForm) {
      msgForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const body = $("client-msg-body").value.trim();
        const jobId = msgForm.getAttribute("data-job-id");
        if (!body) return;
        if (state.demoMode) {
          data.messages.push({ id: "local-" + Date.now(), job_id: jobId, sender_role: "client", sender_name: data.user.display_name, body, created_at: new Date().toISOString() });
          renderClient(data);
          return;
        }
        await postJson("/api/portal/messages", { thread_side: "client", job_id: jobId, body });
        await loadMe();
      });
    }
  }

  // ---------------- CANDIDATE PORTAL ----------------
  function renderCandidate(data) {
    state.data = data;
    showView("candidate");
    const cand = data.candidate || {};
    $("header-sub").textContent = (cand.display_name || "Physician") + " · Your Recruiter: " + (cand.recruiter_name || cand.recruiter_email || "AMP") + (cand.recruiter_name ? " (supported by an AI assistant)" : "");

    const journeys = Array.isArray(data.linked_journeys) ? data.linked_journeys : [];
    const highlights = Array.isArray(data.matched_highlights) ? data.matched_highlights : [];
    const msgs = Array.isArray(data.messages) ? data.messages : [];
    const primaryJobId = (journeys[0] && journeys[0].job_id) || (highlights[0] && highlights[0].job_id) || "";

    $("view-candidate").innerHTML =
      '<div class="card">' +
        '<h2>Active Linked Opportunities (Synced Live with Client Milestones)</h2>' +
        (journeys.length === 0
          ? '<p class="sub">Once your AMP recruiter formally presents you to a hospital, your live shared milestone track, Pre-Interview packet, and onsite itinerary will appear here.</p>'
          : journeys.map((j) =>
              '<div style="border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:12px;background:#081322">' +
                '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
                  '<strong>' + esc(j.organization_name) + ' — ' + esc(j.title) + '</strong>' +
                  '<span class="pill teal">' + esc(j.stage) + '</span>' +
                  '<span class="sub">' + esc([j.city, j.state].filter(Boolean).join(", ")) + '</span>' +
                '</div>' +
                renderMilestones(j.milestones) +
                '<div class="grid-2" style="margin-top:8px">' +
                  '<div class="card" style="margin:0;padding:12px">' +
                    '<h2>AMP Pre-Interview Packet</h2>' +
                    '<div class="sub">' + esc(j.amp_pre_iv_packet ? (j.amp_pre_iv_packet.summary || "Pre-Interview prep guide ready") : "Your recruiter will post your Pre-Interview prep guide before your call.") + '</div>' +
                  '</div>' +
                  '<div class="card" style="margin:0;padding:12px">' +
                    '<h2>Onsite Travel Itinerary</h2>' +
                    '<div class="sub">' + esc(j.itinerary ? (j.itinerary.summary || "Flight, hotel, and interview schedule attached") : "Will populate automatically once your onsite visit is scheduled.") + '</div>' +
                  '</div>' +
                '</div>' +
              '</div>'
            ).join("")
        ) +
      '</div>' +
      (state.demoMode ? candidateExtrasHtml() : "") +
      '<div class="grid-2">' +
        '<div class="card">' +
          '<h2>Matched Search Highlights</h2>' +
          (highlights.length === 0
            ? '<p class="sub">No search highlight packets sent yet.</p>'
            : highlights.map((h) =>
                '<div style="border-bottom:1px solid var(--line);padding:10px 0">' +
                  '<strong>' + esc(h.title) + '</strong> <span class="sub">(' + esc([h.city, h.state].filter(Boolean).join(", ")) + ')</span>' +
                  '<div class="sub">' + esc(h.comp_text || "") + (h.call_schedule ? " · Call: " + esc(h.call_schedule) : "") + '</div>' +
                  (h.highlights_summary ? '<div style="margin-top:4px">' + esc(h.highlights_summary) + '</div>' : "") +
                '</div>'
              ).join("")
          ) +
          '<h2 style="margin-top:16px">Your Preferences</h2>' +
          '<div class="sub">States: ' + esc((cand.desired_states || []).join(", ") || cand.desired_locations || "Not set") + ' · Availability: ' + esc(cand.availability_text || "Discuss with recruiter") + '</div>' +
        '</div>' +
        '<div class="card">' +
          '<h2>Message Your AMP Recruiter</h2>' +
          '<p class="sub" style="margin-top:0">Private candidate-to-recruiter thread. Hospitals cannot see this conversation.</p>' +
          '<div class="msg-list">' +
            (msgs.length === 0 ? '<div class="sub">No messages yet.</div>' : msgs.map((m) =>
              '<div class="msg ' + (m.sender_role === "candidate" ? "mine" : "") + '">' +
                '<div class="msg-meta"><strong>' + esc(m.sender_name || m.sender_role) + '</strong><span>' + esc(m.created_at ? new Date(m.created_at).toLocaleString() : "") + '</span></div>' +
                '<div>' + esc(m.body) + '</div>' +
              '</div>'
            ).join("")) +
          '</div>' +
          '<form id="form-cand-msg" data-job-id="' + esc(primaryJobId) + '">' +
            '<textarea class="field" id="cand-msg-body" rows="2" placeholder="Ask your recruiter about call schedule, travel, or next steps..." required></textarea>' +
            '<button type="submit" class="btn primary sm">Send to Recruiter</button>' +
          '</form>' +
        '</div>' +
      '</div>';

    const form = $("form-cand-msg");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const body = $("cand-msg-body").value.trim();
        const jobId = form.getAttribute("data-job-id");
        if (!body) return;
        if (state.demoMode) {
          data.messages.push({ id: "local-" + Date.now(), job_id: jobId, sender_role: "candidate", sender_name: cand.display_name, body, created_at: new Date().toISOString() });
          renderCandidate(data);
          return;
        }
        await postJson("/api/portal/messages", { thread_side: "candidate", job_id: jobId, body });
        await loadMe();
      });
    }
  }

  function candidateExtrasHtml() {
    return '<div class="grid-2" id="candidate-family-cards">' +
      '<div class="card">' +
        '<h2>Spouse &amp; Family Concierge</h2>' +
        '<p class="sub" style="margin-top:0">A short, mobile-friendly look at the area written for spouses and families: schools and family life, spouse careers and remote work, housing, airport access, and weekend getaways. Share it so your family can be part of the decision early.</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<a class="btn primary sm" href="' + BASE + 'spouse/?view=spouse" target="_blank" rel="noopener">Open Spouse &amp; Family Concierge</a>' +
          '<a class="btn sm" href="' + BASE + 'spouse/why-the-spouse-visit-matters.html" target="_blank" rel="noopener">Why bringing your spouse on the visit matters</a>' +
        '</div>' +
        '<div class="sub" style="margin-top:8px">Sample page (Bakersfield, CA area guide).</div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>20-Second Area Teaser</h2>' +
        '<a href="' + BASE + 'spouse/?view=spouse#teaser" target="_blank" rel="noopener" style="display:block;position:relative;border-radius:12px;overflow:hidden;border:1px solid var(--line)">' +
          '<img src="' + BASE + 'spouse/photos/sequoia-family.jpg" alt="A family walking among giant sequoia trees" style="display:block;width:100%;height:170px;object-fit:cover" />' +
          '<span class="pill teal" style="position:absolute;left:10px;top:10px">20-sec area teaser</span>' +
        '</a>' +
        '<div class="sub" style="margin-top:8px">Standout nearby attractions within a 2–3 hour drive, ending with a 1-tap Text/Call option to your recruiter at (972) 532-0355.</div>' +
      '</div>' +
    '</div>';
  }

  // ---------------- RECRUITER HUB (Three-Legged Stool Control Center) ----------------
  function renderRecruiter(data) {
    state.data = data;
    showView("recruiter");
    const bot = data.recruiter_bot || { bot_name: "AMP AI assistant" };
    $("header-sub").textContent = (data.owner_email || "Recruiter") + " · AI Assistant: " + (bot.bot_name || "AMP AI");

    const searches = data.searches || [];
    const journeys = data.linked_journeys || [];
    const msgs = data.messages || [];
    const clientMsgs = msgs.filter((m) => m.thread_side === "client");
    const candMsgs = msgs.filter((m) => m.thread_side === "candidate");
    const flags = data.audit_flags || [];

    $("view-recruiter").innerHTML =
      '<div class="kpis">' +
        '<div class="kpi"><b>' + esc(searches.length) + '</b><span>Open Searches</span></div>' +
        '<div class="kpi"><b>' + esc(searches.filter((s) => s.client_portal_users > 0).length) + '</b><span>Client Portal Active</span></div>' +
        '<div class="kpi"><b>' + esc(journeys.length) + '</b><span>Linked Journeys</span></div>' +
        '<div class="kpi"><b>' + esc(msgs.filter((m) => m.unread).length) + '</b><span>Unread Messages</span></div>' +
        '<div class="kpi"><b>' + esc(flags.length) + '</b><span>AI Audit Flags</span></div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>Three-Legged Stool: Search &amp; Portal Access Control</h2>' +
        '<table class="tbl"><thead><tr><th>Search</th><th>Client</th><th>Client Portal</th><th>Presented</th><th>Action</th></tr></thead><tbody>' +
        searches.map((s) =>
          '<tr>' +
            '<td><strong>' + esc(s.search_no || "") + '</strong> ' + esc(s.title || "") + '</td>' +
            '<td>' + esc(s.company_name || "") + '</td>' +
            '<td>' + (s.client_portal_users > 0 ? '<span class="pill teal">' + esc(s.client_portal_users) + ' Active</span>' : '<span class="pill warn">Not Invited</span>') + '</td>' +
            '<td>' + esc(s.active_presentations || 0) + '</td>' +
            '<td><button type="button" class="btn sm" data-mirror-job="' + esc(s.job_id) + '" data-mirror-title="' + esc(s.company_name || s.title) + '">Client Portal View</button> <button type="button" class="btn sm" data-grant-job="' + esc(s.job_id) + '">Manage Access</button></td>' +
          '</tr>'
        ).join("") +
        '</tbody></table>' +
      '</div>' +
      '<div id="recruiter-client-mirror-slot" class="hidden"></div>' +
      '<div class="grid-2">' +
        '<div class="card">' +
          '<h2>Client-Side Threads (Mediated)</h2>' +
          '<div class="msg-list">' +
            (clientMsgs.length === 0 ? '<div class="sub">No client messages yet.</div>' : clientMsgs.map((m) =>
              '<div class="msg"><div class="msg-meta"><strong>' + esc(m.sender_name || m.sender_role) + '</strong><span>' + (m.unread ? "UNREAD" : "") + '</span></div><div>' + esc(m.body) + '</div></div>'
            ).join("")) +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<h2>Candidate-Side Threads (Mediated)</h2>' +
          '<div class="msg-list">' +
            (candMsgs.length === 0 ? '<div class="sub">No candidate messages yet.</div>' : candMsgs.map((m) =>
              '<div class="msg"><div class="msg-meta"><strong>' + esc(m.sender_name || m.sender_role) + '</strong><span>' + (m.unread ? "UNREAD" : "") + '</span></div><div>' + esc(m.body) + '</div></div>'
            ).join("")) +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>AMP AI Assistant Audit Flags</h2>' +
        (flags.length === 0
          ? '<p class="sub">All searches, milestones, Pre-IV packets, and itineraries look clean.</p>'
          : '<table class="tbl"><thead><tr><th>Bot</th><th>Severity</th><th>Category</th><th>Summary</th></tr></thead><tbody>' +
            flags.map((f) =>
              '<tr><td>' + esc(f.bot_name) + '</td><td><span class="pill ' + (f.severity === "critical" ? "crit" : "warn") + '">' + esc(f.severity) + '</span></td><td>' + esc(f.category) + '</td><td>' + esc(f.summary) + '</td></tr>'
            ).join("") +
            '</tbody></table>'
        ) +
      '</div>';

    $("view-recruiter").querySelectorAll("[data-mirror-job]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-mirror-job");
        const slot = $("recruiter-client-mirror-slot");
        if (!slot) return;
        slot.classList.remove("hidden");
        if (state.demoMode) {
          const demo = structuredClone(DEMO_DATA.client);
          slot.innerHTML = '<div class="card" style="border-color:var(--acc2)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
              '<h2>Live Client Portal Mirror — Exact View Seen by ' + esc(btn.getAttribute("data-mirror-title") || "Client") + '</h2>' +
              '<button type="button" class="btn sm" id="btn-close-mirror">Close Mirror</button>' +
            '</div>' +
            '<div class="kpis">' +
              '<div class="kpi"><b>' + esc(demo.live_portal.searches[0].pool) + '</b><span>Target Pool</span></div>' +
              '<div class="kpi"><b>' + esc(demo.live_portal.searches[0].reached) + '</b><span>Reached</span></div>' +
              '<div class="kpi"><b>' + esc(demo.live_portal.searches[0].responded) + '</b><span>Responded</span></div>' +
              '<div class="kpi"><b>' + esc(demo.live_portal.searches[0].soft_presentations) + '</b><span>Soft Pres</span></div>' +
              '<div class="kpi"><b>' + esc(demo.linked_candidates.length) + '</b><span>Presented</span></div>' +
            '</div>' +
            renderMilestones(demo.linked_candidates[0].milestones) +
            '<div class="sub">Mirror matches Client Portal 1:1 (zero pre-presentation candidate PII).</div>' +
          '</div>';
          $("btn-close-mirror").addEventListener("click", () => slot.classList.add("hidden"));
          return;
        }
        slot.innerHTML = '<div class="card"><div class="sub">Loading live Client Portal mirror...</div></div>';
        try {
          const res = await fetch("/api/portal/client-mirror?job_id=" + encodeURIComponent(jobId), { credentials: "same-origin" });
          const mData = await res.json();
          if (!res.ok) throw new Error(mData.error || "Mirror failed");
          const s0 = (mData.live_portal && mData.live_portal.searches && mData.live_portal.searches[0]) || {};
          slot.innerHTML = '<div class="card" style="border-color:var(--acc2)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
              '<h2>Live Client Portal Mirror — ' + esc((mData.user && mData.user.company_name) || "Client") + '</h2>' +
              '<button type="button" class="btn sm" id="btn-close-mirror">Close Mirror</button>' +
            '</div>' +
            '<div class="kpis">' +
              '<div class="kpi"><b>' + esc(s0.pool || 0) + '</b><span>Target Pool</span></div>' +
              '<div class="kpi"><b>' + esc(s0.reached || 0) + '</b><span>Reached</span></div>' +
              '<div class="kpi"><b>' + esc(s0.responded || 0) + '</b><span>Responded</span></div>' +
              '<div class="kpi"><b>' + esc(s0.soft_presentations || 0) + '</b><span>Soft Pres</span></div>' +
              '<div class="kpi"><b>' + esc((mData.linked_candidates || []).length) + '</b><span>Presented</span></div>' +
            '</div>' +
            '<div class="sub">1:1 live Client Portal mirror (zero pre-presentation candidate PII).</div>' +
          '</div>';
          $("btn-close-mirror").addEventListener("click", () => slot.classList.add("hidden"));
        } catch (err) {
          slot.innerHTML = '<div class="card"><div class="status-msg err">' + esc(err.message) + '</div></div>';
        }
      });
    });
  }

  async function postJson() {
    // Beta Sandbox is fully local; demo threads never leave the browser.
    throw new Error("Beta Sandbox: messages stay in this browser only.");
  }

  // ---------------- Beta Sandbox Demo Auth (static; never calls an API, never sends email/SMS) ----------------
  function getSessionRole() {
    try { return localStorage.getItem(SESSION_KEY) || ""; } catch { return ""; }
  }
  function setSessionRole(role) {
    try { if (role) localStorage.setItem(SESSION_KEY, role); else localStorage.removeItem(SESSION_KEY); } catch {}
  }
  function enterDemo(role) {
    state.demoMode = true;
    state.demoRole = role;
    setSessionRole(role);
    if (role === "client") renderClient(structuredClone(DEMO_DATA.client));
    else renderCandidate(structuredClone(DEMO_DATA.candidate));
    const badge = $("role-badge");
    if (badge) badge.textContent = (role === "client" ? "Demo Client" : "Demo Candidate") + " · Beta Sandbox";
  }
  function showAuthFor(msg, kind) {
    showView("auth");
    if (msg) showStatus(msg, kind || "ok");
  }
  async function loadMe() {
    const role = getSessionRole();
    if (role === "candidate" || role === "client") {
      if (PAGE_ROLE && PAGE_ROLE !== role) {
        showAuthFor("You are signed in as " + (role === "client" ? "Demo Client" : "Demo Candidate") + ". Sign in with the " + (PAGE_ROLE === "client" ? "Demo Client" : "Demo Candidate") + " login to view this side, or sign out first.", "ok");
        return;
      }
      enterDemo(role);
      return;
    }
    showView("auth");
    if (PAGE_ROLE) {
      const input = $("auth-dest");
      if (input && !input.value) input.placeholder = PAGE_ROLE === "client" ? "demo.client@adaptivemedicalpartners.com" : "demo.candidate@adaptivemedicalpartners.com";
    }
  }

  // Channel toggle
  $("ch-email").addEventListener("click", () => {
    state.channel = "email";
    $("ch-email").classList.add("on");
    $("ch-sms").classList.remove("on");
    $("auth-dest-label").textContent = "Email Address";
    $("auth-dest").type = "email";
  });
  $("ch-sms").addEventListener("click", () => {
    state.channel = "sms";
    $("ch-sms").classList.add("on");
    $("ch-email").classList.remove("on");
    $("auth-dest-label").textContent = "Mobile Phone Number (US)";
    $("auth-dest").type = "tel";
  });

  $("form-request-code").addEventListener("submit", (e) => {
    e.preventDefault();
    const dest = $("auth-dest").value.trim().toLowerCase();
    if (!dest) return;
    state.destination = dest;
    const role = state.channel === "email" ? DEMO_ACCOUNTS[dest] : null;
    if (!role) {
      showStatus("Beta Sandbox: only the demo logins are active right now, so no code was sent. Use a Demo Candidate or Demo Client button below, or enter a demo email.", "err");
      $("form-verify-code").classList.add("hidden");
      return;
    }
    if (PAGE_ROLE && PAGE_ROLE !== role) {
      showStatus("That demo login is for the " + (role === "client" ? "Client" : "Candidate") + " Portal. Open the " + (role === "client" ? "Client" : "Candidate") + " Portal link, or use the demo buttons below.", "err");
      return;
    }
    state.pendingRole = role;
    showStatus("Beta Sandbox: no email or text is sent. Enter the demo code " + DEMO_CODE + " to continue.", "ok");
    $("form-verify-code").classList.remove("hidden");
    $("auth-code").focus();
  });

  $("form-verify-code").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("auth-code").value.trim();
    if (!state.pendingRole || code !== DEMO_CODE) {
      showStatus("That code doesn't match the demo code. Please try again.", "err");
      return;
    }
    showStatus("Signed in to the Beta Sandbox.", "ok");
    enterDemo(state.pendingRole);
  });

  document.querySelectorAll("[data-demo-login]").forEach((btn) => {
    btn.addEventListener("click", () => enterDemo(btn.getAttribute("data-demo-login")));
  });

  $("btn-back-auth").addEventListener("click", () => {
    $("form-verify-code").classList.add("hidden");
    $("auth-code").value = "";
  });

  $("btn-logout").addEventListener("click", () => {
    state.demoMode = false;
    state.pendingRole = null;
    setSessionRole("");
    $("auth-code").value = "";
    $("form-verify-code").classList.add("hidden");
    showAuthFor("Signed out of the Beta Sandbox.", "ok");
  });

  // ---------------- Local Staged Demo Payloads ----------------
  const DEMO_MILESTONES = {
    current_step: 4,
    current_key: "onsite",
    steps: [
      { step: 1, key: "presented", label: "Presented", state: "done" },
      { step: 2, key: "client_review", label: "Client Review", state: "done" },
      { step: 3, key: "interview", label: "Phone / Video Interview", state: "done" },
      { step: 4, key: "onsite", label: "Onsite Visit & Itinerary", state: "active" },
      { step: 5, key: "offer", label: "Offer / LOI", state: "upcoming" },
      { step: 6, key: "signed", label: "Signed", state: "upcoming" },
      { step: 7, key: "onboarding", label: "Credentialing / Onboarding", state: "upcoming" },
      { step: 8, key: "start_date", label: "Start Date", state: "upcoming" },
    ],
  };

  const DEMO_DATA = {
    client: {
      role: "client",
      user: { display_name: "Hendrick Health Leadership", company_name: "Hendrick Health", owner_email: "mfreeman@adaptivemedicalpartners.com", owner_name: "Mike Freeman" },
      live_portal: {
        searches: [
          {
            id: "demo-job-1",
            search_no: "FP-8436",
            title: "Family Medicine — Abilene, TX",
            specialty: "Family Medicine",
            pool: 1420,
            reached: 618,
            responded: 49,
            soft_presentations: 14,
            hurdles: [
              { label: "Prefers metro / larger airport access", count: 12 },
              { label: "Looking for 4-day outpatient clinic week", count: 8 },
            ],
          },
        ],
      },
      linked_candidates: [
        {
          submission_id: "demo-sub-1",
          job_id: "demo-job-1",
          candidate_display_name: "Dr. Jordan Ellis, MD",
          specialty: "Family Medicine",
          board_cert: "ABFM Certified",
          stage: "Client Interview",
          interview_at: "2027-01-08T15:00:00Z",
          milestones: DEMO_MILESTONES,
          client_pre_iv_packet: { summary: "Client Pre-Interview Dossier & Discussion Guide ready (Outfitter)" },
        },
      ],
      messages: [
        { id: "m1", job_id: "demo-job-1", sender_role: "recruiter", sender_name: "Mike Freeman (AMP)", body: "Dr. Ellis's onsite visit is confirmed for Jan 8. Client Pre-IV packet is attached above.", created_at: "2026-12-24T18:00:00Z" },
      ],
    },
    candidate: {
      role: "candidate",
      candidate: {
        display_name: "Dr. Jordan Ellis, MD",
        credential: "MD",
        specialty: "Family Medicine",
        desired_states: ["TX", "OK"],
        availability_text: "Summer 2027",
        recruiter_email: "mfreeman@adaptivemedicalpartners.com",
        recruiter_name: "Mike Freeman",
      },
      matched_highlights: [
        {
          job_id: "demo-job-1",
          search_no: "FP-8436",
          title: "Outpatient Family Medicine — Abilene, TX",
          city: "Abilene",
          state: "TX",
          comp_text: "$315K base + wRVU + $40K sign-on",
          call_schedule: "Phone-only 1:8",
          highlights_summary: "4.5-day clinic, established patient panel, full benefits & loan repayment.",
        },
      ],
      linked_journeys: [
        {
          submission_id: "demo-sub-1",
          job_id: "demo-job-1",
          organization_name: "Hendrick Health",
          title: "Family Medicine — Abilene, TX",
          city: "Abilene",
          state: "TX",
          stage: "Client Interview",
          milestones: DEMO_MILESTONES,
          amp_pre_iv_packet: { summary: "AMP Candidate Pre-Interview Prep & Community Overview ready" },
          itinerary: { summary: "AA Flight #1422 DFW -> ABI · Hotel: Courtyard Abilene · Dinner 6:30 PM" },
        },
      ],
      messages: [
        { id: "cm1", job_id: "demo-job-1", sender_role: "recruiter", sender_name: "Mike Freeman (supported by an AI assistant)", body: "Your flight and hotel confirmation for Jan 8 are loaded in the itinerary card!", created_at: "2026-12-24T18:15:00Z" },
      ],
    },
    recruiter: {
      role: "recruiter",
      owner_email: "mfreeman@adaptivemedicalpartners.com",
      recruiter_bot: { bot_name: "AMP AI assistant", enabled: true },
      searches: [
        { job_id: "demo-job-1", search_no: "FP-8436", title: "Family Medicine — Abilene, TX", company_name: "Hendrick Health", client_portal_users: 2, active_presentations: 1 },
        { job_id: "demo-job-2", search_no: "GS-9102", title: "General Surgery — Lufkin, TX", company_name: "Woodland Heights Medical Center", client_portal_users: 0, active_presentations: 2 },
      ],
      linked_journeys: [
        { submission_id: "demo-sub-1", search_no: "FP-8436", candidate_name: "Dr. Jordan Ellis, MD", stage: "Client Interview", milestones: DEMO_MILESTONES },
      ],
      messages: [
        { id: "m1", thread_side: "client", sender_role: "client", sender_name: "Hendrick Health CMO", body: "We loved the video screen — excited for Jan 8 onsite.", unread: true },
        { id: "cm1", thread_side: "candidate", sender_role: "candidate", sender_name: "Dr. Jordan Ellis, MD", body: "Can my spouse join the community tour on Jan 8?", unread: true },
      ],
      audit_flags: [
        { bot_name: "Mike Freeman · AI assistant", severity: "warn", category: "missing_client_access", summary: "Search GS-9102 (General Surgery) has no active Client Portal user" },
        { bot_name: "Stephanie Youngblood · AI assistant", severity: "warn", category: "stale_milestone", summary: "Presented candidate in stage Submitted on OBG-7721 has no movement in >7 days" },
      ],
    },
  };

  document.querySelectorAll("[data-demo-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const role = btn.getAttribute("data-demo-role");
      if (role === "auth") {
        state.demoMode = false;
        showView("auth");
      } else {
        state.demoMode = true;
        if (role === "client") renderClient(structuredClone(DEMO_DATA.client));
        else if (role === "candidate") renderCandidate(structuredClone(DEMO_DATA.candidate));
        else if (role === "recruiter") renderRecruiter(structuredClone(DEMO_DATA.recruiter));
      }
    });
  });

  // Boot: check existing session cookie
  loadMe();
})();
