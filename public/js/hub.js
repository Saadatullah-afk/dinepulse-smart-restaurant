import { esc } from './art.js';
import { getLang, setLang } from './i18n.js';
import { icon } from './icons.js';

export function renderHub() {
  const isBn = getLang() === 'bn';

  return `
    <section class="landing-hero card">
      <div class="landing-hero-copy">
        <span class="badge badge-accent" style="margin-bottom:12px;">
          ${icon('utensils', 14)} ${isBn ? 'স্মার্ট রেস্টুরেন্ট প্ল্যাটফর্ম' : 'DinePulse Smart Restaurant Platform'}
        </span>
        <h1 class="hero-title">
          ${isBn
            ? 'অতিথিদের জন্য সহজ অর্ডারিং, আর রেস্টুরেন্টের জন্য সম্পূর্ণ নিয়ন্ত্রণ।'
            : 'Simple table dining for guests. Separate, complete control for restaurants.'}
        </h1>
        <p class="hero-desc">
          ${isBn
            ? 'ডাইনপালস প্রতিটি রেস্টুরেন্টকে দুটি আলাদা অভিজ্ঞতা দেয় — অতিথিদের জন্য একটি ব্যক্তিগত ডাইনিং পেজ এবং মালিক ও স্টাফদের জন্য আলাদা ম্যানেজমেন্ট পোর্টাল।'
            : 'DinePulse brings two separate experiences together in one platform: a private dining menu for each restaurant table and dedicated login portals for owners, counter, kitchen, and waiters.'}
        </p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-lg" id="hub-add-restaurant">
            ${icon('store', 18)} ${isBn ? 'রেস্টুরেন্ট নিবন্ধন করুন' : 'Register Restaurant'}
          </button>
          <button class="btn btn-secondary btn-lg" id="hub-staff-login">
            ${icon('lock', 18)} ${isBn ? 'মালিক ও স্টাফ লগইন' : 'Owner & Staff Login'}
          </button>
        </div>
      </div>
    </section>

    <section class="landing-two-col" aria-label="Platform Benefits">
      <article class="card benefit-card">
        <div class="benefit-head">
          <span class="step-ico">${icon('utensils', 20)}</span>
          <div>
            <h2 style="margin:0;font-size:1.2rem;">${isBn ? 'কাস্টমার যা পাবেন' : 'What Customers Get'}</h2>
            <small style="color:var(--text-muted);">${isBn ? 'কোনো লগইন বা অ্যাপ ছাড়াই' : 'No login or app download needed'}</small>
          </div>
        </div>
        <ul class="benefit-list">
          <li>${icon('checkCircle', 16)} ${isBn ? 'শুধুমাত্র তাদের নিজস্ব রেস্টুরেন্টের মেনু দেখা ও অর্ডার করা।' : 'Browse only their designated restaurant menu and place customized orders.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'খাবারের প্রস্তুতির লাইভ আপডেট ট্র্যাক করা।' : 'Track order progress live from counter approval to kitchen serving.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'পানি, কাটলারি, টিস্যু, বিল বা যেকোনো প্রয়োজনে ওয়েটার ডাকা।' : 'Call a waiter for water, cutlery, napkins, takeaway boxes, or any custom request.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'অফিশিয়াল বিল চাওয়া, বিল ভাগ করা এবং ডিজিটাল রসিদ নেওয়া।' : 'Request the bill, split it easily, pay, and save or print the receipt.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'খাবারের অপেক্ষায় টেবিল গেমস ও লিডারবোর্ডে অংশ নেওয়া।' : 'Play interactive table games while waiting for food.'}</li>
        </ul>
      </article>

      <article class="card benefit-card">
        <div class="benefit-head">
          <span class="step-ico">${icon('owner', 20)}</span>
          <div>
            <h2 style="margin:0;font-size:1.2rem;">${isBn ? 'মালিক ও স্টাফ যা পাবেন' : 'What Owners & Staff Get'}</h2>
            <small style="color:var(--text-muted);">${isBn ? 'আলাদা রোল-ভিত্তিক নিরাপদ লগইন' : 'Separate role-based secure portals'}</small>
          </div>
        </div>
        <ul class="benefit-list">
          <li>${icon('checkCircle', 16)} ${isBn ? 'প্রতিটি রেস্টুরেন্টের জন্য সম্পূর্ণ আলাদা মেনু, টেবিল ও ডেটা।' : 'Isolated multi-tenant workspace with your own menu, tables, and data.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'মালিক, কাউন্টার, কিচেন ও ওয়েটারের জন্য আলাদা পিন লগইন।' : 'Separate login portals with hashed PINs for Owner, Counter, Kitchen, and Waiter.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'লাইভ অর্ডার অনুমোদন, কিচেন ডিসপ্লে টাইমার ও ওয়েটার কল ডেস্ক।' : 'Real-time order approval, kitchen prep timers, and waiter service queue.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'স্বয়ংক্রিয় ভ্যাট, সার্ভিস চার্জ, ডিসকাউন্ট ও ডিজিটাল বিলিং।' : 'Automatic VAT, service charge, discounts, and digital billing.'}</li>
          <li>${icon('checkCircle', 16)} ${isBn ? 'বিক্রির রিপোর্ট, রিভিউ ও CSV এক্সপোর্ট।' : 'Sales analytics, guest feedback, staff management, and CSV export.'}</li>
        </ul>
      </article>
    </section>

    <footer class="site-footer">
      <span>DinePulse Smart Restaurant Platform</span>
      <div style="display:flex;gap:10px;align-items:center;">
        <button class="btn btn-secondary btn-sm" id="open-legal-btn">${icon('shield', 14)} ${isBn ? 'গোপনীয়তা ও শর্তাবলী' : 'Privacy & Terms'}</button>
        <button class="btn btn-secondary btn-sm" id="footer-lang-btn">${icon('globe', 14)} ${isBn ? 'English' : 'বাংলা'}</button>
      </div>
    </footer>
  `;
}

export function bindHubEvents(main, ctx) {
  const { renderTopbar, renderMain, openRegisterPage, openStaffLogin, openModal, closeModal } = ctx;

  main.querySelector('#hub-add-restaurant')?.addEventListener('click', openRegisterPage);
  main.querySelector('#hub-staff-login')?.addEventListener('click', () => openStaffLogin('owner', null));

  main.querySelector('#footer-lang-btn')?.addEventListener('click', () => {
    setLang(getLang() === 'en' ? 'bn' : 'en');
    renderTopbar();
    renderMain();
  });

  main.querySelector('#open-legal-btn')?.addEventListener('click', () => {
    openModal(`
      <div class="modal-header">
        <h3 style="margin:0;">Privacy Policy &amp; Terms</h3>
        <button class="btn btn-secondary btn-sm" data-modal-close aria-label="Close">${icon('x', 14)}</button>
      </div>
      <div style="display:grid;gap:10px;font-size:0.88rem;color:var(--text-muted);">
        <p style="margin:0;"><strong>Privacy:</strong> Each restaurant operates in an isolated workspace. Guests do not need to create an account or sign in to view a menu or place an order.</p>
        <p style="margin:0;"><strong>Terms:</strong> Menu pricing, VAT, and service charges are managed independently by each registered restaurant.</p>
        <p style="margin:0;"><strong>Billing:</strong> Order cancellations before preparation and billing adjustments are handled directly by the restaurant counter desk.</p>
      </div>
    `);
    document.getElementById('modal-root')?.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
  });
}
