(() => {
  const $ = (id) => document.getElementById(id);
  const cfg = window.GYMCORE_CONFIG || {};
  const ready = Boolean(window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_PUBLISHABLE_KEY);
  const client = ready ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY) : null;
  let mode = "login", currentUser = null, currentProfile = null;

  $("year").textContent = new Date().getFullYear();
  setStatus(ready ? "Connected to Supabase" : "Configuration error", ready);

  function setStatus(text, good) {
    $("connectionStatus").innerHTML = `<i class="${good ? "" : "bad"}"></i>${escapeHtml(text)}`;
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  }
  function message(text, type="info") {
    $("authMessage").textContent = text;
    $("authMessage").className = `message ${type}`;
  }
  function setMode(next) {
    mode = next;
    const registering = mode === "register";
    $("loginTab").classList.toggle("active", !registering);
    $("registerTab").classList.toggle("active", registering);
    $("authTitle").textContent = registering ? "Create account" : "Sign in";
    $("authSubtitle").textContent = registering ? "Start with your member account." : "Access your fitness workspace.";
    $("nameLabel").classList.toggle("hidden", !registering);
    $("phoneLabel").classList.toggle("hidden", !registering);
    $("fullName").required = registering;
    $("submitAuth").innerHTML = registering ? 'Create member account <span>→</span>' : 'Sign in <span>→</span>';
    message("");
  }
  $("loginTab").addEventListener("click", () => setMode("login"));
  $("registerTab").addEventListener("click", () => setMode("register"));

  $("authForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!client) return message("Supabase is not configured. Check config.js.", "error");
    const button = $("submitAuth");
    button.disabled = true; button.textContent = "Please wait…";
    const email = $("email").value.trim();
    const password = $("password").value;
    try {
      if (mode === "register") {
        const { data, error } = await client.auth.signUp({
          email, password,
          options: { data: { full_name: $("fullName").value.trim(), phone: $("phone").value.trim() } }
        });
        if (error) throw error;
        if (data.session) {
          await loadWorkspace(data.user);
        } else {
          message("Account request submitted. Check your email if confirmation is enabled, then sign in. Your profile should be created automatically by the database trigger.", "success");
          setMode("login");
        }
      } else {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await loadWorkspace(data.user);
      }
    } catch (err) {
      message(err.message || "Something went wrong. Please try again.", "error");
    } finally {
      button.disabled = false;
      button.innerHTML = mode === "register" ? 'Create member account <span>→</span>' : 'Sign in <span>→</span>';
    }
  });

  async function loadWorkspace(user) {
    currentUser = user;
    const { data: profile, error } = await client.from("profiles")
      .select("id, gym_id, full_name, phone, username, role, created_at")
      .eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!profile) {
      message("You are signed in, but your profile row was not found. Check the auth.users trigger and database permissions.", "error");
      return;
    }
    currentProfile = profile;
    $("authView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    $("signOutBtn").classList.remove("hidden");
    const name = profile.full_name || user.email.split("@")[0];
    $("welcomeTitle").textContent = `Welcome, ${name}`;
    $("welcomeText").textContent = roleDescription(profile.role);
    $("roleBadge").textContent = String(profile.role || "member").replace("_", " ").toUpperCase();
    $("profileDetails").innerHTML = [
      ["Full name", name], ["Email", user.email], ["Phone", profile.phone || "Not added"],
      ["Username", profile.username || "Not set"], ["Gym ID", profile.gym_id || "Not linked"]
    ].map(([k,v]) => `<div class="detail-row"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join("");
    renderStats(profile);
    renderQuickLinks(profile);
    await loadRoleData(profile);
    await loadOwnerApplication();
  }

  function roleDescription(role) {
    if (role === "super_admin") return "Platform administration and multi-gym oversight.";
    if (role === "gym_owner") return "Manage your gym, memberships and members.";
    return "Your member account and fitness workspace.";
  }
  function renderStats(profile) {
    const items = profile.role === "super_admin"
      ? [["ROLE","Super Admin"],["ACCESS","Platform"],["STATUS","Active"]]
      : profile.role === "gym_owner"
      ? [["ROLE","Gym Owner"],["GYM",profile.gym_id ? "Linked" : "Not linked"],["STATUS","Active"]]
      : [["ROLE","Gym Member"],["GYM",profile.gym_id ? "Linked" : "Not linked"],["STATUS","Active"]];
    $("statsGrid").innerHTML = items.map(([label,value],i) => `<div class="stat-card"><span>${label}</span><strong>${escapeHtml(value)}</strong><small>${["GYMCORE ACCOUNT","WORKSPACE ACCESS","ACCOUNT PROFILE"][i]}</small></div>`).join("");
  }
  function renderQuickLinks(profile) {
    const items = profile.role === "super_admin"
      ? [["Platform overview","Review platform data"],["Gym directory","View registered gyms"],["User profiles","View permitted profiles"]]
      : profile.role === "gym_owner"
      ? [["Members","Manage gym members"],["Memberships","Review active memberships"],["Payments","Review payment records"]]
      : [["My profile","Your account details"],["Membership","Membership information"],["Progress","Fitness journey"]];
    $("quickLinks").innerHTML = items.map(([title,desc]) => `<div class="quick-item"><span class="quick-arrow">↗</span><b>${title}</b><small>${desc}</small></div>`).join("");
  }
  async function loadRoleData(profile) {
    const box = $("dataContent");
    $("dataTitle").textContent = profile.role === "super_admin" ? "Platform overview" : profile.role === "gym_owner" ? "Gym records" : "Membership records";
    box.textContent = "Loading…";
    const queries = profile.role === "super_admin"
      ? [["Registered gyms","gyms"],["Profiles","profiles"]]
      : profile.role === "gym_owner"
      ? [["Members","members"],["Memberships","memberships"],["Payments","payments"]]
      : [["Memberships","memberships"]];
    const results = await Promise.all(queries.map(async ([label,table]) => {
      let q = client.from(table).select("*", { count:"exact", head:true });
      if (profile.role === "gym_owner" && profile.gym_id) q = q.eq("gym_id", profile.gym_id);
      const { count, error } = await q;
      return { label, count, error };
    }));
    box.innerHTML = results.map(r => `<div class="record-row"><span>${escapeHtml(r.label)}</span><b>${r.error ? "Restricted / unavailable" : `${r.count ?? 0} records`}</b></div>`).join("");
  }
  // GYM OWNER APPLICATION
  async function loadOwnerApplication() {
    const panel = $("ownerApplicationPanel");
    const form = $("ownerApplicationForm");
    const msg = $("ownerApplicationMessage");

    if (currentProfile.role !== "gym_member") {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");

    const { data, error } = await client
      .from("gym_owner_applications")
      .select("status")
      .eq("user_id", currentUser.id)
      .maybeSingle();

    if (error) {
      msg.textContent = error.message;
      msg.className = "message error";
      return;
    }

    if (data) {
      form.classList.add("hidden");
      msg.textContent = `Your application status: ${data.status.toUpperCase()}`;
      msg.className = "message success";
    }
  }

  $("ownerApplicationForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const button = $("ownerApplicationForm").querySelector("button");
    const msg = $("ownerApplicationMessage");

    button.disabled = true;
    button.textContent = "Submitting...";

    try {
      const { error } = await client
        .from("gym_owner_applications")
        .insert({
          user_id: currentUser.id,
          gym_name: $("applicationGymName").value.trim(),
          gym_address: $("applicationGymAddress").value.trim(),
          contact_number: $("applicationContact").value.trim(),
          message: $("applicationMessage").value.trim()
        });

      if (error) throw error;

      msg.textContent = "Application submitted successfully!";
      msg.className = "message success";

      $("ownerApplicationForm").reset();
      await loadOwnerApplication();

    } catch (error) {
      msg.textContent = error.message;
      msg.className = "message error";
    } finally {
      button.disabled = false;
      button.textContent = "Submit Application →";
    }
  });
  $("refreshBtn").addEventListener("click", () => currentProfile && loadRoleData(currentProfile));
  $("signOutBtn").addEventListener("click", async () => {
    if (!client) return;
    await client.auth.signOut();
    currentUser = currentProfile = null;
    $("dashboardView").classList.add("hidden");
    $("authView").classList.remove("hidden");
    $("signOutBtn").classList.add("hidden");
    $("password").value = "";
    setMode("login");
  });

  async function init() {
    if (!client) {
      setStatus("Configuration error", false);
      message("Supabase client could not load. Check your internet connection and config.js.", "error");
      return;
    }
    const { data: { session }, error } = await client.auth.getSession();
    if (error) message(error.message, "error");
    if (session?.user) {
      try { await loadWorkspace(session.user); }
      catch (err) { message(err.message, "error"); }
    }
    client.auth.onAuthStateChange((event, sessionNow) => {
      if (event === "SIGNED_OUT") {
        $("dashboardView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        $("signOutBtn").classList.add("hidden");
      }
    });
  }
  init();
})();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) { window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {})); }
