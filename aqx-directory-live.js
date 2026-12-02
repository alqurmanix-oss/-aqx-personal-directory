(() => {
  "use strict";
  const API = "https://vuszqzgldbsscuxdfhdz.supabase.co/functions/v1/aqx-personal-directory-api";
  const ENGINE_KEY = "sb_publishable_cI7C0sL9M4OLvsa-JGAAFQ_KfqlkI7X";
  const LOGIN = "https://id.alqurmanix.com/login.html";
  const TOKEN_KEY = "aqx_service_session_token";
  const LOCK_KEY = "aqx_personal_directory_active_tab";
  const IDLE_MS = 15 * 60 * 1000;
  const $ = id => document.getElementById(id);
  let serviceToken = "";
  let directoryId = "";
  let account = null;
  let groupRecords = [];
  let crmRecords = [];
  let interactions = [];
  let directoryFiles = [];
  let lastActivity = Date.now();
  let heartbeat = null;
  let sessionPulse = null;
  let tabId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  let channel = null;
  let blocked = false;

  document.documentElement.classList.add("aqx-pending");

  function login() {
    const returnTo = location.origin + location.pathname + location.search;
    location.replace(LOGIN + "?return_to=" + encodeURIComponent(returnTo));
  }
  function showGate(title, message, showLogin = false) {
    document.documentElement.classList.remove("aqx-pending");
    let box = $("aqxDirectoryGate");
    if (!box) {
      box = document.createElement("div");
      box.id = "aqxDirectoryGate";
      box.style.cssText = "position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:22px;background:linear-gradient(135deg,#edf4ff,#f8f4ff);font-family:Tahoma,Arial,sans-serif;direction:rtl";
      document.body.appendChild(box);
    }
    box.innerHTML = '<div style="width:min(520px,100%);padding:26px;border:1px solid #d7def0;border-radius:22px;background:#fff;box-shadow:0 18px 60px #203c6a20;text-align:center"><div style="font-size:28px;color:#3156a6;font-weight:900">AQX</div><h2 style="color:#172d62;margin:12px 0 6px">' + esc(title) + '</h2><p style="color:#65718d;line-height:1.9">' + esc(message) + '</p>' + (showLogin ? '<a href="' + LOGIN + '" style="display:inline-block;margin-top:10px;padding:11px 22px;border-radius:30px;background:#3156b5;color:white;text-decoration:none">الانتقال إلى بوابة AQX</a>' : '') + '</div>';
  }
  function tokenFromUrl() {
    let found = "";
    const sources = [];
    if (location.search) sources.push({ kind: "search", raw: location.search });
    if (location.hash) sources.push({ kind: "hash", raw: location.hash.slice(1) });
    for (const source of sources) {
      const params = new URLSearchParams(source.raw);
      for (const [key, value] of params.entries()) {
        if (/session/i.test(key) && value.length >= 40 && value.length <= 200) {
          found = value;
          params.delete(key);
        }
      }
      if (found) {
        const clean = new URL(location.href);
        if (source.kind === "search") clean.search = params.toString();
        else clean.hash = params.toString() ? "#" + params.toString() : "";
        history.replaceState(null, "", clean.pathname + clean.search + clean.hash);
        break;
      }
    }
    if (found) {
      try { sessionStorage.setItem(TOKEN_KEY, found); } catch {}
      return found;
    }
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
  }
  function releaseTab() {
    try {
      const lock = JSON.parse(localStorage.getItem(LOCK_KEY) || "null");
      if (lock?.id === tabId) localStorage.removeItem(LOCK_KEY);
    } catch {}
    if (heartbeat) clearInterval(heartbeat);
    if (sessionPulse) clearInterval(sessionPulse);
    if (channel) channel.close();
  }
  function duplicateTab() {
    if (blocked) return;
    blocked = true;
    releaseTab();
    showGate("الدليل مفتوح في تبويب آخر", "لمنع تعارض التعديلات، يسمح AQX بفتح دليل الهاتف في تبويب واحد فقط. أغلق التبويب الآخر ثم أعد تحميل هذه الصفحة.");
  }
  function claimTab() {
    let existing = null;
    try { existing = JSON.parse(localStorage.getItem(LOCK_KEY) || "null"); } catch {}
    if (existing?.id && existing.id !== tabId && Date.now() - Number(existing.at || 0) < 20000) {
      duplicateTab();
      return false;
    }
    const write = () => localStorage.setItem(LOCK_KEY, JSON.stringify({ id: tabId, at: Date.now() }));
    try { write(); } catch { throw new Error("تعذر تفعيل حماية التبويبات في المتصفح."); }
    window.addEventListener("storage", event => {
      if (event.key !== LOCK_KEY || !event.newValue) return;
      try {
        const next = JSON.parse(event.newValue);
        if (next?.id && next.id !== tabId && Date.now() - Number(next.at || 0) < 20000) duplicateTab();
      } catch {}
    });
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("aqx-personal-directory-single-tab");
      channel.onmessage = event => {
        if (event.data?.type === "probe" && event.data.id !== tabId) {
          channel.postMessage({ type: "active", id: tabId, at: Date.now() });
        } else if (event.data?.type === "active" && event.data.id !== tabId) {
          duplicateTab();
        }
      };
      channel.postMessage({ type: "probe", id: tabId });
    }
    heartbeat = setInterval(() => {
      if (blocked) return;
      try {
        const lock = JSON.parse(localStorage.getItem(LOCK_KEY) || "null");
        if (lock?.id && lock.id !== tabId && Date.now() - Number(lock.at || 0) < 20000) {
          duplicateTab();
          return;
        }
        write();
      } catch {}
    }, 5000);
    window.addEventListener("pagehide", releaseTab, { once: true });
    return true;
  }
  function touchActivity() { lastActivity = Date.now(); }
  function logoutForIdle() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
    releaseTab();
    login();
  }
  async function api(path, method = "GET", body) {
    if (!serviceToken) throw new Error("جلسة AQX غير متاحة.");
    const response = await fetch(API + "/" + path, {
      method,
      headers: {
        apikey: ENGINE_KEY,
        "Content-Type": "application/json",
        "x-aqx-service-session": serviceToken
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      credentials: "omit"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      if (response.status === 401 || response.status === 403) {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
        releaseTab();
        login();
      }
      throw new Error(data.error || "تعذر إكمال طلب الدليل.");
    }
    return data;
  }
  function safeDate(value) {
    if (!value) return "";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString("ar-EG");
  }
  function mapContact(c) {
    const phone = (c.phones || []).find(p => p.is_primary) || (c.phones || [])[0] || null;
    const link = (c.group_links || []).find(x => x.group?.group_name) || null;
    return {
      id: c.id, row_version: Number(c.row_version || 1),
      name: c.display_name || "", type: c.company_name ? "شركة" : "شخص",
      phone: phone?.phone_number || "", email: c.email || "",
      group: link?.group?.group_name || "غير مصنف", groupId: link?.group_id || "",
      company: c.company_name || "", notes: c.notes || "",
      favorite: c.is_favorite === true, updated: safeDate(c.updated_at),
      phones: c.phones || [], address: c.address || "", website: c.website || "",
      birthday: c.birthday || "", job_title: c.job_title || ""
    };
  }
  async function loadState() {
    const [contactData, groupData, reminderData, activityData, crmData, interactionData, fileData] = await Promise.all([
      api("contacts?directory_id=" + encodeURIComponent(directoryId)),
      api("groups?directory_id=" + encodeURIComponent(directoryId)),
      api("reminders?directory_id=" + encodeURIComponent(directoryId)),
      api("activity?directory_id=" + encodeURIComponent(directoryId) + "&limit=60"),
      api("crm-records?directory_id=" + encodeURIComponent(directoryId)),
      api("interactions?directory_id=" + encodeURIComponent(directoryId)),
      api("files?directory_id=" + encodeURIComponent(directoryId))
    ]);
    groupRecords = groupData.data || [];
    contacts = (contactData.data || []).map(mapContact);
    groups = groupRecords.map(g => g.group_name);
    reminders = (reminderData.data || []).map(r => {
      const contact = contacts.find(c => c.id === r.contact_id);
      return {
        id: r.id, title: r.title, date: r.due_at ? new Date(r.due_at).toLocaleDateString("en-CA") : "",
        person: contact?.name || "بدون جهة محددة", done: r.status === "completed",
        status: r.status, due_at: r.due_at, contact_id: r.contact_id
      };
    });
    activity = (activityData.data || []).map(a => ({ title: a.summary, time: safeDate(a.created_at) }));
    crmRecords = crmData.data || [];
    interactions = interactionData.data || [];
    directoryFiles = fileData.data || [];
    renderAll();
    renderCRM();
    const status = $("aqxLiveStatus");
    if (status) status.textContent = "متصل بقاعدة البيانات · جلسة AQX مفعّلة";
    const profileState = $("aqxProfileState");
    if (profileState) profileState.textContent = "● جلسة AQX مفعّلة";
  }
  function orderedContacts() {
    const out = [...contacts];
    const mode = account?.settings?.sort || "name";
    if (mode === "recent") out.sort((a,b) => String(b.updated || "").localeCompare(String(a.updated || "")));
    else if (mode === "activity") out.sort((a,b) => interactions.filter(x => x.contact_id === b.id).length - interactions.filter(x => x.contact_id === a.id).length);
    else out.sort((a,b) => a.name.localeCompare(b.name, "ar"));
    return out;
  }
  function currentGroupId(name) {
    return (groupRecords.find(g => g.group_name === name) || {}).id || "";
  }
  async function saveContact(event) {
    event.preventDefault();
    const id = $("editId").value || "";
    const old = contacts.find(c => c.id === id);
    const groupName = $("fGroup").value || "";
    const groupId = currentGroupId(groupName);
    const payload = {
      directory_id: directoryId,
      display_name: $("fName").value.trim(),
      company_name: $("fType").value === "شركة" ? $("fCompany").value.trim() : "",
      email: $("fEmail").value.trim(),
      job_title: $("fJobTitle")?.value.trim() || "",
      website: $("fWebsite")?.value.trim() || "",
      address: $("fAddress")?.value.trim() || "",
      birthday: $("fBirthday")?.value || null,
      notes: $("fNotes").value.trim()
    };
    try {
      let row;
      if (id) {
        payload.row_version = old?.row_version || 1;
        row = (await api("contacts?id=" + encodeURIComponent(id), "PATCH", payload)).data;
      } else {
        row = (await api("contacts", "POST", payload)).data;
      }
      const contactId = row.id;
      if (old?.groupId && old.groupId !== groupId) {
        await api("group-members?directory_id=" + directoryId + "&group_id=" + old.groupId + "&contact_id=" + id, "DELETE");
      }
      if (groupId && groupId !== old?.groupId) {
        await api("group-members", "POST", { directory_id: directoryId, group_id: groupId, contact_id: contactId });
      }
      const phone = $("fPhone").value.trim();
      if (!old || phone !== (old.phone || "")) {
        const oldPrimary = old?.phones?.find(p => p.is_primary) || old?.phones?.[0];
        if (oldPrimary) await api("phones?id=" + oldPrimary.id + "&directory_id=" + directoryId, "DELETE");
        if (phone) await api("phones", "POST", { directory_id: directoryId, contact_id: contactId, phone_number: phone, phone_label: "mobile", is_primary: true });
      }
      $("contactModal").classList.remove("show");
      await loadState();
      toast("تم حفظ جهة الاتصال في قاعدة بيانات AQX");
    } catch (error) { toast(error.message || "تعذر حفظ جهة الاتصال"); }
  }
  function editContact(id) {
    const c = contacts.find(x => x.id === String(id));
    if (!c) return;
    $("contactForm").reset();
    $("editId").value = c.id;
    $("modalTitle").textContent = "تعديل جهة الاتصال";
    $("fName").value = c.name;
    $("fType").value = c.type;
    $("fPhone").value = c.phone;
    $("fEmail").value = c.email;
    $("fCompany").value = c.company;
    $("fJobTitle").value = c.job_title || "";
    $("fWebsite").value = c.website || "";
    $("fAddress").value = c.address || "";
    $("fBirthday").value = c.birthday || "";
    $("fNotes").value = c.notes;
    renderAll();
    $("fGroup").value = c.group === "غير مصنف" ? "" : c.group;
    $("contactModal").classList.add("show");
  }
  async function uploadContactFile(contactId) {
    const input = $("contactAttachment");
    const file = input?.files?.[0];
    if (!file) return toast("اختر ملفًا أولًا");
    if (file.size > 25 * 1024 * 1024) return toast("الحد الأقصى لحجم الملف 25 ميجابايت");
    const form = new FormData();
    form.append("directory_id", directoryId);
    form.append("contact_id", contactId);
    form.append("file", file, file.name);
    try {
      const response = await fetch(API + "/files", {
        method: "POST",
        headers: { apikey: ENGINE_KEY, "x-aqx-service-session": serviceToken },
        body: form, cache: "no-store", credentials: "omit"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) throw new Error(result.error || "تعذر رفع الملف");
      input.value = "";
      await loadState();
      viewContact(contactId);
      toast("تم رفع الملف إلى التخزين الخاص");
    } catch (error) { toast(error.message); }
  }
  async function openDirectoryFile(fileId) {
    const tab = window.open("about:blank", "_blank");
    try {
      const result = await api("file-url", "POST", { directory_id: directoryId, id: fileId });
      if (tab) tab.location.href = result.data.url;
      else window.location.href = result.data.url;
    } catch (error) {
      if (tab) tab.close();
      toast(error.message);
    }
  }
  async function deleteDirectoryFile(fileId, contactId) {
    if (!confirm("حذف المرفق نهائيًا؟")) return;
    try {
      await api("files?id=" + encodeURIComponent(fileId) + "&directory_id=" + encodeURIComponent(directoryId), "DELETE");
      await loadState();
      viewContact(contactId);
      toast("تم حذف المرفق");
    } catch (error) { toast(error.message); }
  }
  function viewContact(id) {
    const c = contacts.find(x => x.id === String(id));
    if (!c) return;
    const safeId = JSON.stringify(c.id);
    api("activity", "POST", { directory_id: directoryId, entity_type: "contact", entity_id: c.id, action: "viewed", summary: "عرض جهة اتصال: " + c.name }).then(() => loadState()).catch(() => {});
    $("detailBody").innerHTML =
      '<div class="rowitem"><div class="avatar">' + esc(initials(c.name)) + '</div><div class="grow"><b>' + esc(c.name) + '</b><small>' + esc(c.type) + ' · ' + esc(c.group) + '</small></div></div>' +
      '<div class="featurelist" style="margin-top:12px"><div class="feature">الهاتف <b>' + esc(c.phone || "—") + '</b></div><div class="feature">البريد <b>' + esc(c.email || "—") + '</b></div><div class="feature">جهة العمل <b>' + esc(c.company || "—") + '</b></div><div class="feature">المفضلة <b>' + (c.favorite ? "نعم" : "لا") + '</b></div><div class="feature">آخر تحديث <b>' + esc(c.updated) + '</b></div></div>' +
      '<div class="panel" style="margin-top:12px"><b>ملاحظات</b><p>' + esc(c.notes || "لا توجد ملاحظات") + '</p></div>' +
      '<div class="panel" style="margin-top:12px"><b>المرفقات والملفات الخاصة</b><div class="field"><input id="contactAttachment" type="file" style="width:100%"></div><button class="btn" onclick="uploadContactFile(' + safeId + ')">رفع مرفق</button><div class="rows" style="margin-top:10px">' +
      directoryFiles.filter(f => f.contact_id === c.id).map(f => '<div class="rowitem"><div class="grow"><b>' + esc(f.file_name) + '</b><small>' + esc(f.mime_type) + ' · ' + Math.round(Number(f.size_bytes || 0) / 1024) + ' KB</small></div><button class="btn light small" onclick="openDirectoryFile(' + JSON.stringify(f.id) + ')">فتح</button><button class="btn danger small" onclick="deleteDirectoryFile(' + JSON.stringify(f.id) + ',' + safeId + ')">حذف</button></div>').join("") +
      '</div></div>' +
      '<div class="row"><button class="btn" onclick="editContact(' + safeId + ')">تعديل البيانات</button><button class="btn light" onclick="document.getElementById(&quot;detailModal&quot;).classList.remove(&quot;show&quot;)">إغلاق</button></div>';
    $("detailModal").classList.add("show");
  }
  async function deleteContact(id) {
    const c = contacts.find(x => x.id === String(id));
    if (!c || !confirm("هل تريد حذف جهة الاتصال: " + c.name + "؟")) return;
    try {
      await api("contacts?id=" + encodeURIComponent(c.id) + "&directory_id=" + directoryId, "DELETE");
      await loadState();
      toast("تم حذف جهة الاتصال من قاعدة البيانات");
    } catch (error) { toast(error.message); }
  }
  async function toggleFav(id) {
    const c = contacts.find(x => x.id === String(id));
    if (!c) return;
    try {
      await api("contacts?id=" + encodeURIComponent(c.id), "PATCH", {
        directory_id: directoryId, row_version: c.row_version, is_favorite: !c.favorite
      });
      await loadState();
    } catch (error) { toast(error.message); }
  }
  async function addGroup() {
    const name = prompt("اسم المجموعة الجديدة:");
    if (!name?.trim()) return;
    try {
      await api("groups", "POST", { directory_id: directoryId, group_name: name.trim() });
      await loadState();
      toast("تم إنشاء المجموعة في قاعدة البيانات");
    } catch (error) { toast(error.message); }
  }
  async function renameGroup(oldName) {
    const old = groupRecords.find(g => g.group_name === oldName);
    if (!old) return;
    const name = prompt("الاسم الجديد للمجموعة:", oldName);
    if (!name?.trim() || name.trim() === oldName) return;
    try {
      await api("groups?id=" + old.id, "PATCH", { directory_id: directoryId, group_name: name.trim(), color: old.color });
      await loadState();
      toast("تم تعديل المجموعة");
    } catch (error) { toast(error.message); }
  }
  async function deleteGroup(name) {
    const group = groupRecords.find(g => g.group_name === name);
    if (!group || !confirm("حذف المجموعة؟ ستبقى جهات الاتصال دون تصنيف المجموعة.")) return;
    try {
      await api("groups?id=" + group.id + "&directory_id=" + directoryId, "DELETE");
      await loadState();
      toast("تم حذف المجموعة");
    } catch (error) { toast(error.message); }
  }
  async function addReminder() {
    const title = prompt("عنوان التذكير:");
    if (!title?.trim()) return;
    const date = prompt("التاريخ (YYYY-MM-DD):", new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast("صيغة التاريخ غير صحيحة");
    const person = prompt("اسم جهة الاتصال (اختياري):") || "";
    const contact = contacts.find(c => c.name.toLowerCase() === person.trim().toLowerCase());
    try {
      await api("reminders", "POST", { directory_id: directoryId, title: title.trim(), due_at: new Date(date + "T09:00:00").toISOString(), contact_id: contact?.id || null });
      await loadState();
      toast("تم حفظ التذكير");
    } catch (error) { toast(error.message); }
  }
  async function toggleReminder(id) {
    const r = reminders.find(x => x.id === String(id));
    if (!r) return;
    try {
      await api("reminders?id=" + encodeURIComponent(r.id), "PATCH", { directory_id: directoryId, status: r.done ? "open" : "completed" });
      await loadState();
    } catch (error) { toast(error.message); }
  }
  async function removeReminder(id) {
    const r = reminders.find(x => x.id === String(id));
    if (!r) return;
    try {
      await api("reminders?id=" + encodeURIComponent(r.id) + "&directory_id=" + directoryId, "DELETE");
      await loadState();
    } catch (error) { toast(error.message); }
  }
  function renderCRM() {
    const customers = crmRecords.filter(r => r.record_type === "customer");
    const suppliers = crmRecords.filter(r => r.record_type === "supplier");
    const followups = interactions.filter(i => i.next_follow_up_at && new Date(i.next_follow_up_at) >= new Date());
    if ($("crmCustomers")) $("crmCustomers").textContent = customers.length;
    if ($("crmSuppliers")) $("crmSuppliers").textContent = suppliers.length;
    if ($("crmFollowups")) $("crmFollowups").textContent = followups.length;
    if ($("crmInteractions")) $("crmInteractions").textContent = interactions.length;
    const list = $("crmRecordList");
    if (list) list.innerHTML = crmRecords.map(r =>
      '<div class="rowitem"><div class="avatar">' + esc(initials(r.display_name)) + '</div><div class="grow"><b>' + esc(r.display_name) + '</b><small>' + esc(r.record_type === "customer" ? "عميل" : r.record_type === "supplier" ? "مورد" : "عميل محتمل") + ' · ' + esc(r.company_name || r.email || r.phone || "—") + ' · ' + esc(r.status || "active") + '</small></div><button class="btn light small" onclick="addCrmInteraction(' + JSON.stringify(r.id) + ')">تسجيل تواصل</button><button class="btn light small" onclick="editCrmRecord(' + JSON.stringify(r.id) + ')">تعديل</button><button class="btn danger small" onclick="deleteCrmRecord(' + JSON.stringify(r.id) + ')">حذف</button></div>'
    ).join("") || '<div class="empty">لا توجد سجلات أعمال بعد. أضف عميلًا أو موردًا للبدء.</div>';
    const log = $("crmInteractionList");
    if (log) log.innerHTML = interactions.slice(0, 30).map(i =>
      '<div class="rowitem"><span class="avatar">↗</span><div class="grow"><b>' + esc(i.subject) + '</b><small>' + esc(i.interaction_type) + ' · ' + esc(safeDate(i.occurred_at)) + '</small></div></div>'
    ).join("") || '<div class="empty">لا توجد تفاعلات مسجلة.</div>';
  }
  async function addCrmRecord(type) {
    const name = prompt(type === "supplier" ? "اسم المورد:" : "اسم العميل:");
    if (!name?.trim()) return;
    const company = prompt("الشركة (اختياري):") || "";
    const email = prompt("البريد الإلكتروني (اختياري):") || "";
    const phone = prompt("رقم الهاتف (اختياري):") || "";
    const notes = prompt("ملاحظات (اختياري):") || "";
    try {
      await api("crm-records", "POST", { directory_id: directoryId, record_type: type, display_name: name.trim(), company_name: company, email, phone, notes });
      await loadState();
      toast("تم حفظ سجل الأعمال");
    } catch (error) { toast(error.message); }
  }
  async function editCrmRecord(recordId) {
    const record = crmRecords.find(r => r.id === String(recordId));
    if (!record) return;
    const name = prompt("الاسم:", record.display_name || "");
    if (name === null) return;
    if (!name.trim()) return toast("الاسم مطلوب");
    const company = prompt("الشركة:", record.company_name || "");
    if (company === null) return;
    const email = prompt("البريد الإلكتروني:", record.email || "");
    if (email === null) return;
    const phone = prompt("الهاتف:", record.phone || "");
    if (phone === null) return;
    const status = prompt("الحالة (active / prospect / inactive / blocked):", record.status || "active");
    if (status === null) return;
    const notes = prompt("ملاحظات:", record.notes || "");
    if (notes === null) return;
    try {
      await api("crm-records?id=" + encodeURIComponent(record.id) + "&directory_id=" + encodeURIComponent(directoryId), "PATCH", {
        directory_id: directoryId, display_name: name.trim(), company_name: company.trim(),
        email: email.trim(), phone: phone.trim(), notes, status
      });
      await loadState();
      toast("تم تحديث سجل CRM");
    } catch (error) { toast(error.message); }
  }
  async function deleteCrmRecord(recordId) {
    const record = crmRecords.find(r => r.id === String(recordId));
    if (!record || !confirm("حذف سجل " + record.display_name + "؟")) return;
    try {
      await api("crm-records?id=" + encodeURIComponent(record.id) + "&directory_id=" + encodeURIComponent(directoryId), "DELETE");
      await loadState();
      toast("تم حذف سجل CRM");
    } catch (error) { toast(error.message); }
  }
  async function addCrmInteraction(recordId) {
    const record = crmRecords.find(r => r.id === String(recordId));
    if (!record) return;
    const subject = prompt("عنوان التفاعل أو المتابعة:");
    if (!subject?.trim()) return;
    const notes = prompt("تفاصيل التفاعل (اختياري):") || "";
    try {
      await api("interactions", "POST", { directory_id: directoryId, crm_record_id: record.id, interaction_type: "note", subject: subject.trim(), notes });
      await loadState();
      toast("تم تسجيل التفاعل");
    } catch (error) { toast(error.message); }
  }
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted && ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
      else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some(x => x.trim())) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(x => x.trim())) rows.push(row);
    if (!rows.length) return [];
    const headers = rows.shift().map(x => x.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    return rows.map(values => {
      const item = {};
      headers.forEach((header, i) => item[header] = values[i] || "");
      return {
        display_name: item.display_name || item.name || item.full_name || item.contact || "",
        company_name: item.company_name || item.company || "",
        job_title: item.job_title || item.title || item.position || "",
        email: item.email || item.mail || "",
        website: item.website || item.url || "",
        address: item.address || item.location || "",
        birthday: item.birthday || item.date_of_birth || "",
        notes: item.notes || item.note || "",
        is_favorite: ["true","1","yes"].includes(String(item.is_favorite || item.favorite || "").toLowerCase()),
        phone_number: item.phone_number || item.phone || item.mobile || item.telephone || "",
        group_name: item.group_name || item.group || item.category || ""
      };
    }).filter(x => x.display_name.trim());
  }
  async function previewCSV() {
    const file = $("csvFile")?.files?.[0];
    if (!file) return toast("اختر ملف CSV أولًا");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const rows = parseCSV(text);
    $("csvPreview").innerHTML = '<b style="font-size:10px">تم العثور على ' + rows.length + ' جهة اتصال قابلة للاستيراد</b><pre style="white-space:pre-wrap;background:#f7f7fb;padding:10px;border-radius:10px;font-size:9px;direction:ltr;text-align:left">' + esc(JSON.stringify(rows.slice(0, 5), null, 2)) + '</pre>' +
      (rows.length ? '<button class="btn" type="button" onclick="importCSV()">استيراد إلى الدليل</button>' : '<span class="tag">لا توجد صفوف صالحة</span>');
    window._aqxCsvRows = rows;
  }
  async function importCSV() {
    const rows = window._aqxCsvRows || [];
    if (!rows.length) return toast("عاين ملف CSV صالحًا أولًا");
    try {
      const result = await api("import", "POST", { directory_id: directoryId, rows });
      await loadState();
      toast("تم استيراد " + result.imported + " جهة اتصال إلى قاعدة البيانات");
      $("csvPreview").innerHTML = '<span class="yes">اكتمل الاستيراد: ' + result.imported + ' جهة اتصال.</span>';
      window._aqxCsvRows = [];
    } catch (error) { toast(error.message); }
  }
  function downloadTextFile(name, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function csvCell(value) {
    return '"' + String(value ?? "").replace(/"/g, '""') + '"';
  }
  async function exportCSV() {
    try {
      const result = await api("export?directory_id=" + encodeURIComponent(directoryId));
      const rows = [["name","company","job_title","phone","email","website","address","birthday","group","notes","favorite","created_at","updated_at"]];
      for (const c of (result.data?.contacts || [])) {
        const phones = c.phones || [];
        const primary = phones.find(p => p.is_primary) || phones[0] || {};
        const links = c.group_links || [];
        const groupNames = links.map(link => link.group?.group_name).filter(Boolean).join(" | ");
        rows.push([c.display_name,c.company_name,c.job_title,primary.phone_number,c.email,c.website,c.address,c.birthday,groupNames,c.notes,c.is_favorite,c.created_at,c.updated_at]);
      }
      const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
      downloadTextFile("aqx-directory-contacts-" + new Date().toISOString().slice(0,10) + ".csv", csv, "text/csv;charset=utf-8");
      toast("تم تصدير " + Math.max(0, rows.length - 1) + " جهة اتصال إلى CSV");
    } catch (error) { toast(error.message); }
  }
  async function restoreBackupJSON() {
    const file = $("restoreBackupFile")?.files?.[0];
    if (!file) return toast("اختر ملف النسخة الاحتياطية JSON");
    if (file.size > 25 * 1024 * 1024) return toast("حجم النسخة يتجاوز 25 ميجابايت");
    if (!confirm("سيتم استيراد البيانات من النسخة إلى الدليل الحالي دون حذف البيانات الموجودة. هل تريد المتابعة؟")) return;
    try {
      const backup = JSON.parse(await file.text());
      if (!backup || typeof backup !== "object" || !backup.data) throw new Error("ملف النسخة غير صالح");
      const result = await api("restore", "POST", { directory_id: directoryId, backup });
      await loadState();
      const r = result.restored || {};
      toast("اكتملت الاستعادة: " + (r.contacts || 0) + " جهة اتصال");
      $("restoreBackupFile").value = "";
    } catch (error) { toast(error.message || "تعذرت استعادة النسخة"); }
  }
  async function exportBackupJSON() {
    try {
      const result = await api("export?directory_id=" + encodeURIComponent(directoryId));
      downloadTextFile("aqx-personal-directory-backup-" + new Date().toISOString().slice(0,10) + ".json", JSON.stringify(result, null, 2), "application/json;charset=utf-8");
      toast("تم تنزيل النسخة الاحتياطية الكاملة بصيغة JSON");
    } catch (error) { toast(error.message); }
  }
  async function saveDirectorySettings() {
    const settings = {
      language: $("directoryLanguage")?.value || "ar",
      sort: $("directorySort")?.value || "name",
      view: $("directoryView")?.value || "cards",
      sharing_policy: "never"
    };
    try {
      await api("accounts?id=" + directoryId, "PATCH", { settings });
      account.settings = settings;
      toast("تم حفظ إعدادات الدليل في قاعدة البيانات");
    } catch (error) { toast(error.message); }
  }
  function installOverrides() {
    window.contactCard = c => {
      const id = JSON.stringify(String(c.id));
      return '<div class="contact"><div class="avatar">' + esc(initials(c.name)) + '</div><div class="cinfo"><b>' + esc(c.name) + '</b><small>' + esc(c.phone || c.email || "لا توجد وسيلة اتصال") + '</small><span class="tag">' + esc(c.group || "غير مصنف") + '</span></div><button class="iconbtn ' + (c.favorite ? "on" : "") + '" title="المفضلة" onclick="toggleFav(' + id + ')">★</button><button class="iconbtn" title="التفاصيل" onclick="viewContact(' + id + ')">ⓘ</button><button class="iconbtn" title="تعديل" onclick="editContact(' + id + ')">✎</button><button class="iconbtn" title="حذف" onclick="deleteContact(' + id + ')">🗑</button></div>';
    };
    window.renderContacts = () => {
      const q = ($("contactSearch")?.value || "").toLowerCase();
      const g = $("contactGroupFilter")?.value || "";
      const t = $("contactTypeFilter")?.value || "";
      const arr = contacts.filter(c => (!q || [c.name,c.phone,c.email,c.company].join(" ").toLowerCase().includes(q)) && (!g || c.group === g) && (!t || c.type === t));
      $("contactList").innerHTML = arr.length ? arr.map(window.contactCard).join("") : '<div class="empty">لا توجد نتائج مطابقة.</div>';
    };
    window.renderAll = () => {
      const gf = $("contactGroupFilter");
      if (gf) { const v = gf.value; gf.innerHTML = '<option value="">كل المجموعات</option>' + groups.map(g => '<option value="' + esc(g) + '">' + esc(g) + '</option>').join(""); gf.value = v; }
      const fg = $("fGroup");
      if (fg) { const v = fg.value; fg.innerHTML = '<option value="">بدون مجموعة</option>' + groups.map(g => '<option value="' + esc(g) + '">' + esc(g) + '</option>').join(""); fg.value = v; }
      $("statContacts").textContent = contacts.length;
      $("statFav").textContent = contacts.filter(c => c.favorite).length;
      $("statGroups").textContent = groups.length;
      $("statReminders").textContent = reminders.filter(r => !r.done).length;
      $("homeContacts").innerHTML = orderedContacts().slice(0,4).map(window.contactCard).join("") || '<div class="empty">لا توجد جهات اتصال بعد.</div>';
      $("contactList").innerHTML = orderedContacts().map(window.contactCard).join("") || '<div class="empty">ابدأ بإضافة جهة اتصال إلى دليلك.</div>';
      $("favoriteList").innerHTML = orderedContacts().filter(c => c.favorite).map(window.contactCard).join("") || '<div class="empty">لم تضف جهات للمفضلة بعد.</div>';
      $("homeGroups").innerHTML = groups.slice(0,5).map(g => '<div class="rowitem"><span class="avatar">▦</span><div class="grow"><b>' + esc(g) + '</b><small>' + contacts.filter(c => c.group === g).length + ' جهة اتصال</small></div></div>').join("") || '<div class="empty">لا توجد مجموعات.</div>';
      $("groupList").innerHTML = groupRecords.map(g => '<div class="rowitem"><span class="avatar">▦</span><div class="grow"><b>' + esc(g.group_name) + '</b><small>' + contacts.filter(c => c.groupId === g.id).length + ' جهة اتصال</small></div><button class="btn light small" onclick="renameGroup(' + JSON.stringify(g.group_name) + ')">تعديل</button><button class="btn danger small" onclick="deleteGroup(' + JSON.stringify(g.group_name) + ')">حذف</button></div>').join("") || '<div class="empty">أنشئ أول مجموعة لتنظيم جهات الاتصال.</div>';
      $("homeReminders").innerHTML = reminders.filter(r => !r.done).slice(0,3).map(r => '<div class="rowitem"><span class="avatar">◷</span><div class="grow"><b>' + esc(r.title) + '</b><small>' + esc(r.date) + ' · ' + esc(r.person) + '</small></div></div>').join("") || '<div class="empty">لا توجد تذكيرات مفتوحة.</div>';
      $("reminderList").innerHTML = reminders.map(r => '<div class="rowitem"><input type="checkbox" ' + (r.done ? "checked" : "") + ' onchange="toggleReminder(' + JSON.stringify(r.id) + ')"><div class="grow"><b style="' + (r.done ? "text-decoration:line-through;color:#999" : "") + '">' + esc(r.title) + '</b><small>' + esc(r.date) + ' · ' + esc(r.person) + '</small></div><button class="btn danger small" onclick="removeReminder(' + JSON.stringify(r.id) + ')">حذف</button></div>').join("") || '<div class="empty">لا توجد تذكيرات مسجلة.</div>';
      $("activityList").innerHTML = activity.map(a => '<div class="rowitem"><span class="avatar">◷</span><div class="grow"><b>' + esc(a.title) + '</b><small>' + esc(a.time) + '</small></div></div>').join("") || '<div class="empty">سيظهر هنا سجل عملياتك.</div>';
      renderPlanState();
      renderCRM();
    };
    window.saveContact = saveContact;
    window.editContact = editContact;
    window.viewContact = viewContact;
    window.uploadContactFile = uploadContactFile;
    window.openDirectoryFile = openDirectoryFile;
    window.deleteDirectoryFile = deleteDirectoryFile;
    window.deleteContact = deleteContact;
    window.toggleFav = toggleFav;
    window.addGroup = addGroup;
    window.renameGroup = renameGroup;
    window.deleteGroup = deleteGroup;
    window.addReminder = addReminder;
    window.toggleReminder = toggleReminder;
    window.removeReminder = removeReminder;
    window.renderCRM = renderCRM;
    window.addCrmRecord = addCrmRecord;
    window.editCrmRecord = editCrmRecord;
    window.deleteCrmRecord = deleteCrmRecord;
    window.addCrmInteraction = addCrmInteraction;
    window.previewCSV = previewCSV;
    window.importCSV = importCSV;
    window.exportCSV = exportCSV;
    window.exportBackupJSON = exportBackupJSON;
    window.restoreBackupJSON = restoreBackupJSON;
    window.saveDirectorySettings = saveDirectorySettings;
  }
  async function initialize() {
    try {
      if (!claimTab()) return;
      serviceToken = tokenFromUrl();
      if (!serviceToken) { releaseTab(); login(); return; }
      const session = await api("session");
      if (!session.user_id) throw new Error("تعذر تحديد حساب AQX المرتبط بهذه الجلسة.");
      const accounts = await api("accounts");
      const existing = (accounts.data || []).find(a => a.account_type === "personal") || (accounts.data || [])[0];
      if (existing) {
        account = existing;
        directoryId = existing.id;
      } else {
        const created = await api("accounts", "POST", { account_type: "personal", account_label: "دليلي الشخصي" });
        account = created.data;
        directoryId = created.data.id;
      }
      installOverrides();
      await loadState();
      if ($("directoryLanguage") && account.settings?.language) $("directoryLanguage").value = account.settings.language;
      if ($("directorySort") && account.settings?.sort) $("directorySort").value = account.settings.sort;
      if ($("directoryView") && account.settings?.view) $("directoryView").value = account.settings.view;
      document.documentElement.classList.remove("aqx-pending");
      const live = $("aqxLiveStatus");
      if (live) live.textContent = "متصل بقاعدة AQX · الجلسة فعالة";
      if ($("aqxProfileState")) $("aqxProfileState").textContent = "● جلسة AQX مفعّلة";
      ["pointerdown","keydown","touchstart","scroll","click"].forEach(name => document.addEventListener(name, touchActivity, { passive: true }));
      setInterval(() => {
        if (Date.now() - lastActivity > IDLE_MS) logoutForIdle();
      }, 5000);
      sessionPulse = setInterval(async () => {
        if (Date.now() - lastActivity > IDLE_MS) return logoutForIdle();
        try { await api("session"); } catch { logoutForIdle(); }
      }, 4 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          if (Date.now() - lastActivity > IDLE_MS) logoutForIdle();
          else api("session").catch(() => logoutForIdle());
        }
      });
    } catch (error) {
      console.error("AQX Personal Directory initialization:", error);
      releaseTab();
      if (/SESSION|SERVICE_SESSION|IDENTITY/i.test(error.message || "")) {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
        login();
        return;
      }
      showGate("تعذر تشغيل دليل AQX", error.message || "تعذر الاتصال بقاعدة البيانات ومحرك الدليل.", true);
    }
  }
  initialize();
})();