(() => {
  const script = document.currentScript;
  const root = new URL('.', script.src);
  const local = (file) => new URL(file, root).href;
  const store = 'https://apps.apple.com/app/id6852365218';
  const copy = {
    en: ['Village Marketplace', 'Categories', 'How it works', 'Browse Marketplace', 'App Store', 'Privacy Policy', 'Terms', 'Support', 'Delete Account'],
    ar: ['سوق القرية', 'الأقسام', 'كيف يعمل السوق', 'تصفح السوق', 'متجر التطبيقات', 'سياسة الخصوصية', 'الشروط', 'الدعم', 'حذف الحساب'],
  };
  const mast = document.createElement('header');
  const footer = document.createElement('footer');
  mast.className = 'mast';
  footer.className = 'site-footer';
  document.querySelector('header')?.remove();
  document.querySelector('body > nav')?.remove();
  document.body.prepend(mast);
  document.body.append(footer);
  const link = (url, label, classes = '') => `<a class="${classes}" href="${url}">${label}</a>`;
  const productNames = {
    en: ['Desk chair', 'Espresso machine', 'City bicycle', 'Oak bookshelf'],
    ar: ['كرسي مكتب', 'آلة إسبريسو', 'دراجة مدينة', 'رف كتب خشبي'],
  };
  const credits = [
    ['SafeTinspector', 'https://www.flickr.com/photos/81981117@N00/6269216038', 'BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0/'],
    ['bigiain', 'https://www.flickr.com/photos/17353820@N00/3626850975', 'BY 2.0', 'https://creativecommons.org/licenses/by/2.0/'],
    ['Brosen', 'https://commons.wikimedia.org/w/index.php?curid=332461', 'BY 2.5', 'https://creativecommons.org/licenses/by/2.5/'],
    ['nenadstojkovicart', 'https://www.flickr.com/photos/202846129@N03/54594292162', 'BY 2.0', 'https://creativecommons.org/licenses/by/2.0/'],
  ];
  document.querySelectorAll('.preview').forEach((figure) => {
    const language = figure.closest('[lang]').lang;
    const cards = productNames[language].map((name, i) => `<div><i class="product-photo product-photo-${i}"></i><b>${name}</b></div>`).join('');
    figure.insertAdjacentHTML('beforeend', `<div class="laptop-cards" aria-hidden="true">${cards}${cards}</div><div class="phone-cards" aria-hidden="true">${cards}</div>`);
    figure.querySelector('figcaption').textContent = language === 'ar' ? 'عرض توضيحي · الأغراض غير معروضة للبيع' : 'Illustrative preview · items are not for sale';
  });
  const benefitIcons = [
    'M12 21s7-5 7-11a7 7 0 1 0-14 0c0 6 7 11 7 11z M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    'M4 5h16v11H9l-5 4V5z M8 9h8 M8 12h5',
    'M12 3l8 3v6c0 4-3 7-8 9-5-2-8-5-8-9V6l8-3z M8 12l3 3 5-6',
  ];
  document.querySelectorAll('.benefits li').forEach((item, i) => item.insertAdjacentHTML('afterbegin', `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="${benefitIcons[i % 3]}"/></svg>`));
  const render = (lang, focus = false) => {
    const labels = copy[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('main > [lang]').forEach((section) => { section.hidden = section.lang !== lang; });
    mast.innerHTML = `<a class="brand" href="${local('')}" ><img src="${local('logo.png')}" alt=""><span>${labels[0]}</span></a><nav>${link(local('#categories-' + lang), labels[1])}${link(local('#how-' + lang), labels[2])}</nav><div class="actions"><button type="button" lang="${lang === 'ar' ? 'en' : 'ar'}">${lang === 'ar' ? 'English' : 'العربية'}</button>${link(local('app/'), labels[3], 'button primary')}${link(store, labels[4], 'button')}</div>`;
    mast.insertAdjacentHTML('beforeend', `<details class="mobile-menu"><summary aria-label="${lang === 'ar' ? 'القائمة' : 'Menu'}"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></summary><nav>${link(local('#categories-' + lang), labels[1])}${link(local('#how-' + lang), labels[2])}${link(local('app/'), labels[3])}${link(store, labels[4])}</nav></details>`);
    const menu = mast.querySelector('.mobile-menu');
    menu.addEventListener('click', (event) => { if (event.target.closest('a')) menu.open = false; });
    menu.addEventListener('keydown', (event) => { if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); } });
    const toggle = mast.querySelector('button');
    toggle.addEventListener('click', () => {
      const chosen = lang === 'ar' ? 'en' : 'ar';
      try { localStorage.setItem('vm-site-language', chosen); } catch {}
      render(chosen, true);
    });
    footer.innerHTML = `<nav>${['privacy.html', 'terms.html', 'support.html', 'delete-account.html'].map((page, index) => link(local(page), labels[index + 5])).join('')}</nav>`;
    if (document.querySelector('.preview')) {
      footer.insertAdjacentHTML('beforeend', `<details class="photo-credits"><summary>${lang === 'ar' ? 'مصادر الصور التوضيحية' : 'Illustrative photo credits'}</summary><ul>${credits.map(([author, source, license, licenseUrl], i) => `<li>${productNames[lang][i]} · ${link(source, author)} · ${link(licenseUrl, 'CC ' + license)}</li>`).join('')}</ul><p>${lang === 'ar' ? 'صُغّرت الصور وقُصّت للعرض.' : 'Photos resized and cropped for display.'}</p></details>`);
    }
    if (focus) toggle.focus();
  };
  let lang;
  try { lang = localStorage.getItem('vm-site-language'); } catch {}
  render(lang === 'ar' || lang === 'en' ? lang : navigator.language.startsWith('ar') ? 'ar' : 'en');
})();
