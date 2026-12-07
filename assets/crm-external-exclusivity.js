/* ============================================================================
   בלעדיות ממסמך חיצוני (docs/external-exclusivity.md)
   ----------------------------------------------------------------------------
   שני חלקים: העלאה מכרטיס הנכס (סוכן/ת), ו"בלעדיות ממסמך חיצוני" למנהל/ת
   הפלטפורמה (accExtExcl): המסמכים שהקריאה האוטומטית לא אישרה.

   כל ההחלטות בפונקציה agreement-upload ובמסד (agreement_upload_approve). כאן רק
   הצגה, בחירת הקובץ וההודעות. ההרשאה נבדקת בשרת, לא כאן.

   נטען עם הקבוצה properties; מה שהוא צריך מ-crm.js (sb, esc, edgeCall, showToast,
   hebDate, accSetCount, readAsDataUrl, SUPABASE_URL) נקרא בזמן ריצה.
   ========================================================================== */

const EXT_EXCL_URL = () => SUPABASE_URL + '/functions/v1/agreement-upload';
const EXT_EXCL_MAX_BYTES = 7 * 1024 * 1024;
const EXT_EXCL_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

const EXT_EXCL_ERRORS = {
  bad_mime: 'אפשר להעלות PDF או תמונה (JPG, PNG, WEBP).',
  file_too_large: 'הקובץ גדול מדי. עד 7MB.',
  daily_cap: 'הגעת למכסת ההעלאות היומית (10). אפשר להמשיך מחר.',
  bad_file: 'לא הצלחתי לקרוא את הקובץ.',
  duplicate: 'המסמך הזה כבר הועלה לנכס.',
  property_not_yours: 'אפשר להעלות מסמך רק לנכס שלך.',
  storage_error: 'שמירת הקובץ נכשלה. כדאי לנסות שוב.',
  forbidden: 'אין הרשאה לפעולה הזו.',
};

/* העלאה מכרטיס הנכס: בוחרים קובץ, השרת קורא ומחליט. התשובה אומרת מה קרה ולמה */
function pickExternalExclusivity(property, btn){
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = EXT_EXCL_MIME.join(',');
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!EXT_EXCL_MIME.includes(file.type)) { showToast(EXT_EXCL_ERRORS.bad_mime, 6000); return; }
    if (file.size > EXT_EXCL_MAX_BYTES) { showToast(EXT_EXCL_ERRORS.file_too_large, 6000); return; }
    const original = btn ? btn.textContent : '';
    if (btn){ btn.disabled = true; btn.textContent = 'קורא את המסמך…'; }
    try {
      const { ok, data } = await edgeCall(EXT_EXCL_URL(), {
        action: 'create', property_id: property.id, channel: 'crm',
        mime: file.type, file_name: file.name, file_base64: String(await readAsDataUrl(file)).split(',')[1] || '',
      });
      if (!ok){
        showToast(EXT_EXCL_ERRORS[data.error] || heErr(data.error || 'failed'), 7000);
        return;
      }
      if (data.status === 'auto_approved'){
        showToast('הבלעדיות אושרה ותקפה עד ' + hebDate(data.ends_on), 7000);
        if (typeof loadProperties === 'function' && typeof currentAgent !== 'undefined' && currentAgent) loadProperties(currentAgent.id);
      } else {
        showToast('המסמך התקבל וממתין לאישור ידני' + (data.reasons_text ? ' (' + data.reasons_text + ')' : '') + '. תקבל/י התראה.', 9000);
      }
    } catch (e){
      showToast(heErr(e), 7000);
    } finally {
      if (btn){ btn.disabled = false; btn.textContent = original; }
    }
  });
  input.click();
}

/* ---------------------------------------------------------------------------
   מנהל/ת הפלטפורמה: התור
   --------------------------------------------------------------------------- */
async function loadExternalExclusivityAdmin(){
  const listEl = document.getElementById('extExclList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="empty-state">טוען…</div>';
  const { ok, data } = await edgeCall(EXT_EXCL_URL(), { action: 'pending' });
  if (!ok){
    listEl.innerHTML = '<div class="empty-state">שגיאה: ' + esc(EXT_EXCL_ERRORS[data.error] || heErr(data.error || 'failed')) + '</div>';
    return;
  }
  const rows = data.uploads || [];
  accSetCount('accExtExcl', rows.length ? (rows.length === 1 ? 'ממתין אחד' : rows.length + ' ממתינים') : '');
  if (!rows.length){
    listEl.innerHTML = '<div class="empty-state">אין מסמכי בלעדיות שממתינים. 🎯</div>';
    return;
  }
  listEl.innerHTML = '';
  rows.forEach(r => {
    const p = r.property || {};
    const addr = [p.street, p.house_number, p.city].filter(Boolean).join(' ') || p.title || 'נכס';
    const item = document.createElement('div');
    item.className = 'card';
    item.style.cssText = 'padding:12px 14px;margin-bottom:8px';
    item.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <b>${esc(addr)}</b>
        <span class="exp-note" style="margin:0">${esc((r.agent && r.agent.full_name) || '')} · ${esc(hebDate(r.created_at))} · ${r.channel === 'whatsapp' ? 'וואטסאפ' : 'CRM'}</span>
      </div>
      <div class="exp-note" style="margin-top:6px">למה לא אושר אוטומטית: ${esc(r.reasons_text || 'בדיקה ידנית')}</div>
      <div class="exp-note" style="margin-top:4px">מה שנקרא: ${esc(r.doc_from ? hebDate(r.doc_from) : '?')} עד ${esc(r.doc_until ? hebDate(r.doc_until) : '?')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center">
        <label class="exp-note" style="margin:0">מ- <input type="date" data-f="from" value="${esc(r.doc_from || '')}"></label>
        <label class="exp-note" style="margin:0">עד <input type="date" data-f="until" value="${esc(r.doc_until || '')}"></label>
      </div>
      <div class="pm-actions" style="margin-top:10px">
        <button type="button" class="btn btn-ghost" data-act="open">פתיחת המסמך</button>
        <button type="button" class="btn btn-gold" data-act="approve">אישור</button>
        <button type="button" class="btn btn-ghost" data-act="reject">דחייה</button>
      </div>`;
    item.querySelector('[data-act=open]').addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true;
      const res = await edgeCall(EXT_EXCL_URL(), { action: 'file_url', upload_id: r.id });
      b.disabled = false;
      if (res.ok && res.data.url) window.open(res.data.url, '_blank', 'noopener');
      else showToast(heErr(res.data.error || 'failed'), 5000);
    });
    const decide = async (decision, b) => {
      let note = null;
      if (decision === 'reject'){
        note = prompt('סיבת הדחייה (תישלח לסוכן/ת):', 'המסמך לא קריא או לא שלם. אפשר להעלות מסמך מתוקן.');
        if (note === null) return;
      }
      b.disabled = true;
      const res = await edgeCall(EXT_EXCL_URL(), {
        action: 'review', upload_id: r.id, decision, note,
        doc_from: item.querySelector('[data-f=from]').value || undefined,
        doc_until: item.querySelector('[data-f=until]').value || undefined,
      });
      b.disabled = false;
      if (!res.ok){
        showToast(({ conflict_exclusivity: 'יש על הנכס בלעדיות חיה של סוכן/ת אחר/ת. צריך לשחרר אותה קודם.',
          expired_or_missing_end: 'תאריך הסיום חסר או שכבר עבר.', bad_range: 'תאריך ההתחלה אחרי הסיום.',
          address_incomplete: 'בכתובת הנכס חסר רחוב או מספר בית.' })[res.data.error] || heErr(res.data.error || 'failed'), 8000);
        return;
      }
      showToast(decision === 'approve' ? 'הבלעדיות אושרה' : 'המסמך נדחה');
      loadExternalExclusivityAdmin();
    };
    item.querySelector('[data-act=approve]').addEventListener('click', e => decide('approve', e.currentTarget));
    item.querySelector('[data-act=reject]').addEventListener('click', e => decide('reject', e.currentTarget));
    listEl.appendChild(item);
  });
}
