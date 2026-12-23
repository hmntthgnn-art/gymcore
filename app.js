(() => {
  const $ = (id) => document.getElementById(id);
  const cfg = window.GYMCORE_CONFIG || {};

  const ready = Boolean(
    window.supabase &&
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_PUBLISHABLE_KEY
  );

  const client = ready
    ? window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY
      )
    : null;

  let mode = "login";
  let currentUser = null;
  let currentProfile = null;

  let memberManagementInitialized = false;
  let membershipPackagesInitialized = false;

  let allMembers = [];
  let allPackages = [];

  $("year").textContent = new Date().getFullYear();

  setStatus(
    ready ? "Connected to Supabase" : "Configuration error",
    ready
  );

  function setStatus(text, good) {
    $("connectionStatus").innerHTML =
      `<i class="${good ? "" : "bad"}"></i>${escapeHtml(text)}`;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function message(text, type = "info") {
    $("authMessage").textContent = text;
    $("authMessage").className = `message ${type}`;
  }

  // =====================================
  // LOGIN AND REGISTRATION
  // =====================================

  function setMode(next) {
    mode = next;

    const registering = mode === "register";

    $("loginTab").classList.toggle("active", !registering);
    $("registerTab").classList.toggle("active", registering);

    $("authTitle").textContent =
      registering ? "Create account" : "Sign in";

    $("authSubtitle").textContent = registering
      ? "Start with your member account."
      : "Access your fitness workspace.";

    $("nameLabel").classList.toggle("hidden", !registering);
    $("phoneLabel").classList.toggle("hidden", !registering);

    $("fullName").required = registering;

    $("submitAuth").innerHTML = registering
      ? 'Create member account <span>→</span>'
      : 'Sign in <span>→</span>';

    message("");
  }

  $("loginTab").addEventListener("click", () => setMode("login"));
  $("registerTab").addEventListener("click", () => setMode("register"));

  $("authForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!client) {
      return message(
        "Supabase is not configured. Check config.js.",
        "error"
      );
    }

    const button = $("submitAuth");

    button.disabled = true;
    button.textContent = "Please wait…";

    const email = $("email").value.trim();
    const password = $("password").value;

    try {
      if (mode === "register") {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: $("fullName").value.trim(),
              phone: $("phone").value.trim()
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          await loadWorkspace(data.user);
        } else {
          message(
            "Account request submitted. Check your email if confirmation is enabled, then sign in.",
            "success"
          );

          setMode("login");
        }

      } else {
        const { data, error } =
          await client.auth.signInWithPassword({
            email,
            password
          });

        if (error) throw error;

        await loadWorkspace(data.user);
      }

    } catch (err) {
      message(
        err.message || "Something went wrong. Please try again.",
        "error"
      );

    } finally {
      button.disabled = false;

      button.innerHTML = mode === "register"
        ? 'Create member account <span>→</span>'
        : 'Sign in <span>→</span>';
    }
  });

  // =====================================
  // LOAD USER WORKSPACE
  // =====================================

  async function loadWorkspace(user) {
    currentUser = user;

    const { data: profile, error } = await client
      .from("profiles")
      .select("id, gym_id, full_name, phone, username, role, created_at")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!profile) {
      message(
        "Your profile was not found. Check your database trigger.",
        "error"
      );
      return;
    }

    currentProfile = profile;

    $("authView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    $("signOutBtn").classList.remove("hidden");

    const name = profile.full_name || user.email.split("@")[0];

    $("welcomeTitle").textContent = `Welcome, ${name}`;
    $("welcomeText").textContent = roleDescription(profile.role);

    $("roleBadge").textContent =
      String(profile.role || "member")
        .replace("_", " ")
        .toUpperCase();

    $("profileDetails").innerHTML = [
      ["Full name", name],
      ["Email", user.email],
      ["Phone", profile.phone || "Not added"],
      ["Username", profile.username || "Not set"],
      ["Gym ID", profile.gym_id || "Not linked"]
    ].map(([k, v]) =>
      `<div class="detail-row">
        <span>${escapeHtml(k)}</span>
        <b>${escapeHtml(v)}</b>
      </div>`
    ).join("");

    renderStats(profile);
    renderQuickLinks(profile);

    await loadRoleData(profile);
    await initMemberManagement(profile);
    await initMembershipPackages(profile);

    await loadOwnerApplication();
    await loadAdminApplications();
  }

  function roleDescription(role) {
    if (role === "super_admin") {
      return "Platform administration and multi-gym oversight.";
    }

    if (role === "gym_owner") {
      return "Manage your gym, memberships and members.";
    }

    return "Your member account and fitness workspace.";
  }

  // =====================================
  // DASHBOARD STATS
  // =====================================

  function renderStats(profile) {
    const items = profile.role === "super_admin"
      ? [
          ["ROLE", "Super Admin"],
          ["ACCESS", "Platform"],
          ["STATUS", "Active"]
        ]
      : profile.role === "gym_owner"
        ? [
            ["ROLE", "Gym Owner"],
            ["GYM", profile.gym_id ? "Linked" : "Not linked"],
            ["STATUS", "Active"]
          ]
        : [
            ["ROLE", "Gym Member"],
            ["GYM", profile.gym_id ? "Linked" : "Not linked"],
            ["STATUS", "Active"]
          ];

    $("statsGrid").innerHTML = items.map(([label, value], i) =>
      `<div class="stat-card">
        <span>${label}</span>
        <strong>${escapeHtml(value)}</strong>
        <small>${["GYMCORE ACCOUNT", "WORKSPACE ACCESS", "ACCOUNT PROFILE"][i]}</small>
      </div>`
    ).join("");
  }

  // =====================================
  // QUICK LINKS
  // =====================================

  function renderQuickLinks(profile) {
    const items = profile.role === "super_admin"
      ? [
          ["Platform overview", "Review platform data"],
          ["Gym directory", "View registered gyms"],
          ["User profiles", "View permitted profiles"]
        ]
      : profile.role === "gym_owner"
        ? [
            ["Members", "Manage gym members"],
            ["Memberships", "Review active memberships"],
            ["Payments", "Review payment records"]
          ]
        : [
            ["My profile", "Your account details"],
            ["Membership", "Membership information"],
            ["Progress", "Fitness journey"]
          ];

    $("quickLinks").innerHTML = items.map(([title, desc]) =>
      `<div class="quick-item">
        <span class="quick-arrow">↗</span>
        <b>${title}</b>
        <small>${desc}</small>
      </div>`
    ).join("");
  }

  // =====================================
  // LOAD ROLE DATA
  // =====================================

  async function loadRoleData(profile) {
    const box = $("dataContent");

    $("dataTitle").textContent =
      profile.role === "super_admin" ? "Platform overview" :
      profile.role === "gym_owner" ? "Gym records" :
      "Membership records";

    box.textContent = "Loading…";

    const queries = profile.role === "super_admin"
      ? [
          ["Registered gyms", "gyms"],
          ["Profiles", "profiles"]
        ]
      : profile.role === "gym_owner"
        ? [
            ["Members", "members"],
            ["Memberships", "memberships"],
            ["Payments", "payments"]
          ]
        : [
            ["Memberships", "memberships"]
          ];

    const results = await Promise.all(
      queries.map(async ([label, table]) => {
        let q = client.from(table).select("*", {
          count: "exact",
          head: true
        });

        if (profile.role === "gym_owner" && profile.gym_id) {
          q = q.eq("gym_id", profile.gym_id);
        }

        const { count, error } = await q;

        return { label, count, error };
      })
    );

    box.innerHTML = results.map(r =>
      `<div class="record-row">
        <span>${escapeHtml(r.label)}</span>
        <b>${r.error
          ? "Restricted / unavailable"
          : `${r.count ?? 0} records`}
        </b>
      </div>`
    ).join("");
  }

  // =====================================
  // GYM OWNER APPLICATION
  // =====================================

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
      msg.textContent =
        `Your application status: ${String(data.status).toUpperCase()}`;
      msg.className = "message success";
    } else {
      form.classList.remove("hidden");
    }
  }

  $("ownerApplicationForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser || currentProfile?.role !== "gym_member") return;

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

  // =====================================
  // SUPER ADMIN APPLICATION MANAGEMENT
  // =====================================

  async function loadAdminApplications() {
    const panel = $("adminApplicationsPanel");
    const list = $("adminApplicationsList");

    if (currentProfile?.role !== "super_admin") {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");
    list.textContent = "Loading applications…";

    const { data, error } = await client
      .from("gym_owner_applications")
      .select("id, user_id, gym_name, gym_address, contact_number, message, status, created_at, reviewed_at")
      .order("created_at", { ascending: false });

    if (error) {
      list.textContent =
        `Could not load applications: ${error.message}`;
      list.className = "message error";
      return;
    }

    if (!data || data.length === 0) {
      list.textContent =
        "No gym owner applications have been submitted yet.";
      list.className = "empty-state";
      return;
    }

    list.className = "application-list";

    list.innerHTML = data.map(app => {
      const pending = app.status === "pending";

      return `
        <article class="application-card">

          <div class="application-heading">
            <div>
              <span class="eyebrow">APPLICATION</span>
              <h4>${escapeHtml(app.gym_name)}</h4>
            </div>

            <span class="role-badge">
              ${escapeHtml(String(app.status).toUpperCase())}
            </span>
          </div>

          <div class="detail-list">

            <div class="detail-row">
              <span>Applicant user ID</span>
              <b>${escapeHtml(app.user_id)}</b>
            </div>

            <div class="detail-row">
              <span>Gym address</span>
              <b>${escapeHtml(app.gym_address)}</b>
            </div>

            <div class="detail-row">
              <span>Contact number</span>
              <b>${escapeHtml(app.contact_number)}</b>
            </div>

            <div class="detail-row">
              <span>About the gym</span>
              <b>${escapeHtml(app.message || "Not provided")}</b>
            </div>

            <div class="detail-row">
              <span>Submitted</span>
              <b>${escapeHtml(
                app.created_at
                  ? new Date(app.created_at).toLocaleString()
                  : "Unknown"
              )}</b>
            </div>

          </div>

          ${pending ? `
            <div class="application-actions">

              <button
                class="btn btn-primary btn-small"
                type="button"
                data-review-id="${escapeHtml(app.id)}"
                data-decision="approved">
                Approve
              </button>

              <button
                class="btn btn-outline btn-small"
                type="button"
                data-review-id="${escapeHtml(app.id)}"
                data-decision="rejected">
                Reject
              </button>

            </div>
          ` : ""}

        </article>
      `;
    }).join("");
  }

  $("adminApplicationsList").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-review-id]");

    if (!button || currentProfile?.role !== "super_admin") return;

    const applicationId = button.dataset.reviewId;
    const decision = button.dataset.decision;

    const actionName =
      decision === "approved" ? "approve" : "reject";

    if (!window.confirm(
      `Are you sure you want to ${actionName} this gym owner application?`
    )) return;

    button.disabled = true;
    button.textContent = "Please wait…";

    const buttons =
      $("adminApplicationsList").querySelectorAll("button");

    buttons.forEach(b => b.disabled = true);

    try {
      const { data, error } = await client.rpc(
        "review_gym_owner_application",
        {
          application_id: applicationId,
          decision
        }
      );

      if (error) throw error;

      window.alert(data || `Application ${decision} successfully.`);

      await loadAdminApplications();

    } catch (error) {
      window.alert(
        `Could not ${actionName} application: ${error.message}`
      );

      buttons.forEach(b => b.disabled = false);
      button.disabled = false;

      button.textContent =
        decision === "approved" ? "Approve" : "Reject";
    }
  });

  $("refreshApplicationsBtn").addEventListener(
    "click",
    loadAdminApplications
  );

  // =====================================
  // DASHBOARD REFRESH
  // =====================================

  $("refreshBtn").addEventListener("click", async () => {
    if (!currentProfile) return;

    await loadRoleData(currentProfile);
    await loadAdminApplications();
  });

  // =====================================
  // SIGN OUT
  // =====================================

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

  // =====================================
  // MEMBER MANAGEMENT
  // =====================================

  async function initMemberManagement(profile) {
    const panel = $("memberManagementPanel");

    if (profile.role !== "gym_owner") {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");

    if (!profile.gym_id) {
      $("memberMessage").textContent =
        "Your account is not linked to a gym.";

      $("memberMessage").className = "message error";
      return;
    }

    if (!memberManagementInitialized) {
      memberManagementInitialized = true;

      // ADD MEMBER

      $("addMemberForm").addEventListener("submit", async (event) => {
        event.preventDefault();

        const button = $("addMemberBtn");
        const msg = $("memberMessage");

        button.disabled = true;
        button.textContent = "Adding member...";

        try {
          const { error } = await client.from("members").insert({
            gym_id: currentProfile.gym_id,
            full_name: $("memberFullName").value.trim(),
            phone: $("memberPhone").value.trim(),
            email: $("memberEmail").value.trim() || null,
            date_of_birth: $("memberDob").value || null,
            gender: $("memberGender").value || null,
            address: $("memberAddress").value.trim() || null
          });

          if (error) throw error;

          msg.textContent = "Member added successfully!";
          msg.className = "message success";

          $("addMemberForm").reset();

          await loadMembers();

        } catch (error) {
          msg.textContent = error.message;
          msg.className = "message error";

        } finally {
          button.disabled = false;
          button.textContent = "Add Member →";
        }
      });

      $("refreshMembersBtn").addEventListener(
        "click",
        loadMembers
      );

      $("memberSearch").addEventListener(
        "input",
        renderMembers
      );

      // EDIT AND DELETE MEMBERS

      $("membersList").addEventListener("click", async (event) => {
        const editButton =
          event.target.closest("[data-edit-member]");

        const deleteButton =
          event.target.closest("[data-delete-member]");

        // EDIT MEMBER

        if (editButton) {
          const memberId = editButton.dataset.editMember;

          const member = allMembers.find(
            m => m.id === memberId
          );

          if (!member) return;

          const newName = prompt(
            "Member name:",
            member.full_name
          );

          if (newName === null) return;

          const newPhone = prompt(
            "Phone number:",
            member.phone
          );

          if (newPhone === null) return;

          const newEmail = prompt(
            "Email:",
            member.email || ""
          );

          if (newEmail === null) return;

          const newDob = prompt(
            "Date of Birth (YYYY-MM-DD):",
            member.date_of_birth || ""
          );

          if (newDob === null) return;

          const newGender = prompt(
            "Gender (Male/Female/Other):",
            member.gender || ""
          );

          if (newGender === null) return;

          const newAddress = prompt(
            "Address:",
            member.address || ""
          );

          if (newAddress === null) return;

          if (!newName.trim() || !newPhone.trim()) {
            alert("Name and phone number are required.");
            return;
          }

          const { error } = await client.from("members")
            .update({
              full_name: newName.trim(),
              phone: newPhone.trim(),
              email: newEmail.trim() || null,
              date_of_birth: newDob.trim() || null,
              gender: newGender.trim() || null,
              address: newAddress.trim() || null
            })
            .eq("id", memberId)
            .eq("gym_id", currentProfile.gym_id);

          if (error) {
            alert("Could not update member: " + error.message);
          } else {
            alert("Member updated successfully!");
            await loadMembers();
          }

          return;
        }

        // DELETE MEMBER

        if (deleteButton) {
          const memberId = deleteButton.dataset.deleteMember;

          if (!confirm(
            "Are you sure you want to delete this member?"
          )) return;

          deleteButton.disabled = true;

          const { error } = await client.from("members")
            .delete()
            .eq("id", memberId)
            .eq("gym_id", currentProfile.gym_id);

          if (error) {
            alert("Could not delete member: " + error.message);
          } else {
            alert("Member deleted successfully.");
            await loadMembers();
          }
        }
      });
    }

    await loadMembers();
  }

  // =====================================
  // LOAD MEMBERS
  // =====================================

  async function loadMembers() {
    const list = $("membersList");

    list.textContent = "Loading members...";

    const { data, error } = await client.from("members")
      .select("id, full_name, phone, email, date_of_birth, gender, address, created_at")
      .eq("gym_id", currentProfile.gym_id)
      .order("created_at", { ascending: false });

    if (error) {
      list.textContent =
        "Could not load members: " + error.message;
      return;
    }

    allMembers = data || [];

    renderMembers();
  }

  // =====================================
  // DISPLAY AND SEARCH MEMBERS
  // =====================================

  function renderMembers() {
    const list = $("membersList");

    const search =
      $("memberSearch").value.trim().toLowerCase();

    const filtered = allMembers.filter(member =>
      (member.full_name || "").toLowerCase().includes(search) ||
      (member.phone || "").toLowerCase().includes(search)
    );

    if (filtered.length === 0) {
      list.innerHTML =
        '<div class="empty-state">No members found.</div>';
      return;
    }

    list.innerHTML = filtered.map(member => `
      <article class="application-card">

        <div class="application-heading">

          <div>
            <span class="eyebrow">GYM MEMBER</span>
            <h4>${escapeHtml(member.full_name)}</h4>
          </div>

          <div class="application-actions">

            <button
              type="button"
              class="btn btn-primary btn-small"
              data-edit-member="${escapeHtml(member.id)}">
              Edit
            </button>

            <button
              type="button"
              class="btn btn-outline btn-small"
              data-delete-member="${escapeHtml(member.id)}">
              Delete
            </button>

          </div>

        </div>

        <div class="detail-list">

          <div class="detail-row">
            <span>Phone</span>
            <b>${escapeHtml(member.phone)}</b>
          </div>

          <div class="detail-row">
            <span>Email</span>
            <b>${escapeHtml(member.email || "Not provided")}</b>
          </div>

          <div class="detail-row">
            <span>Date of Birth</span>
            <b>${escapeHtml(member.date_of_birth || "Not provided")}</b>
          </div>

          <div class="detail-row">
            <span>Gender</span>
            <b>${escapeHtml(member.gender || "Not provided")}</b>
          </div>

          <div class="detail-row">
            <span>Address</span>
            <b>${escapeHtml(member.address || "Not provided")}</b>
          </div>

        </div>

      </article>
    `).join("");
  }

  // =====================================
  // MEMBERSHIP PACKAGE MANAGEMENT
  // =====================================

  async function initMembershipPackages(profile) {
    const panel = $("membershipPackagesPanel");

    // Only Gym Owners can manage packages

    if (profile.role !== "gym_owner") {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");

    if (!profile.gym_id) {
      $("packageMessage").textContent =
        "Your account is not linked to a gym.";

      $("packageMessage").className = "message error";
      return;
    }

    if (!membershipPackagesInitialized) {
      membershipPackagesInitialized = true;

      // CREATE MEMBERSHIP PACKAGE

      $("addPackageForm").addEventListener(
        "submit",
        async (event) => {
          event.preventDefault();

          const button = $("addPackageBtn");
          const msg = $("packageMessage");

          button.disabled = true;
          button.textContent = "Creating package...";

          try {
            const name = $("packageName").value.trim();

            const duration = Number(
              $("packageDuration").value
            );

            const fee = Number(
              $("packageFee").value
            );

            if (!name || duration <= 0 || fee < 0 ||
                !Number.isFinite(duration) ||
                !Number.isFinite(fee)) {
              throw new Error(
                "Please enter a valid package name, duration and fee."
              );
            }

            const { error } = await client
              .from("membership_packages")
              .insert({
                gym_id: currentProfile.gym_id,
                name: name,
                duration_days: duration,
                fee: fee,
                is_active: true
              });

            if (error) throw error;

            msg.textContent =
              "Membership package created successfully!";

            msg.className = "message success";

            $("addPackageForm").reset();

            await loadPackages();

            await loadRoleData(currentProfile);

          } catch (error) {
            msg.textContent = error.message;
            msg.className = "message error";

          } finally {
            button.disabled = false;
            button.textContent = "Create Package →";
          }
        }
      );

      // REFRESH PACKAGES

      $("refreshPackagesBtn").addEventListener(
        "click",
        loadPackages
      );
    }

    await loadPackages();
  }

  // =====================================
  // LOAD MEMBERSHIP PACKAGES
  // =====================================

  async function loadPackages() {
    const list = $("packagesList");

    list.textContent = "Loading packages...";

    const { data, error } = await client
      .from("membership_packages")
      .select("id, gym_id, name, duration_days, fee, is_active, created_at")
      .eq("gym_id", currentProfile.gym_id)
      .order("created_at", { ascending: false });

    if (error) {
      list.textContent =
        "Could not load packages: " + error.message;

      list.className = "message error";
      return;
    }

    allPackages = data || [];

    renderPackages();
  }

  // =====================================
  // DISPLAY MEMBERSHIP PACKAGES
  // =====================================

  function renderPackages() {
    const list = $("packagesList");

    if (allPackages.length === 0) {
      list.innerHTML =
        '<div class="empty-state">No membership packages created yet.</div>';
      return;
    }

    list.className = "application-list";

    list.innerHTML = allPackages.map(pkg => `
      <article class="application-card">

        <div class="application-heading">

          <div>
            <span class="eyebrow">MEMBERSHIP PACKAGE</span>
            <h4>${escapeHtml(pkg.name)}</h4>
          </div>

          <span class="role-badge">
            ${pkg.is_active ? "ACTIVE" : "INACTIVE"}
          </span>

        </div>

        <div class="detail-list">

          <div class="detail-row">
            <span>Duration</span>
            <b>${escapeHtml(pkg.duration_days)} days</b>
          </div>

          <div class="detail-row">
            <span>Membership Fee</span>
            <b>NPR ${escapeHtml(
              Number(pkg.fee).toLocaleString("en-IN")
            )}</b>
          </div>

        </div>

      </article>
    `).join("");
  }

  // =====================================
  // INITIALIZE APPLICATION
  // =====================================

  async function init() {
    if (!client) {
      setStatus("Configuration error", false);

      message(
        "Supabase client could not load. Check your internet connection and config.js.",
        "error"
      );

      return;
    }

    const {
      data: { session },
      error
    } = await client.auth.getSession();

    if (error) {
      message(error.message, "error");
    }

    if (session?.user) {
      try {
        await loadWorkspace(session.user);
      } catch (err) {
        message(err.message, "error");
      }
    }

    client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        currentUser = currentProfile = null;

        $("dashboardView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        $("signOutBtn").classList.add("hidden");
      }
    });
  }

  init();

})();

// =====================================
// SERVICE WORKER
// =====================================

if (
  "serviceWorker" in navigator &&
  location.protocol.startsWith("http")
) {
  window.addEventListener("load", () =>
    navigator.serviceWorker
      .register("./sw.js")
      .catch(() => {})
  );
}
